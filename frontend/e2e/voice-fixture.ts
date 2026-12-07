import { expect } from '@playwright/test';
import type { Browser, Page, ViewportSize } from '@playwright/test';

declare global {
  interface Window {
    observedConnections: RTCPeerConnection[];
    observedMicrophones: MediaStream[];
  }
}

export async function findMatch(page: Page, name: string) {
  await page.goto('/');
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Find a Match' }).click();
  await expect(page.getByRole('heading', { name: 'Public matchmaking' })).toBeVisible();
}

export async function makeVoicePages(browser: Browser, count: number, viewport?: ViewportSize | null) {
  const contexts = await Promise.all(Array.from({ length: count }, () => browser.newContext({
    permissions: ['microphone'],
    baseURL: 'http://127.0.0.1:15173',
    viewport,
  })));
  const pages = await Promise.all(contexts.map(async (context) => {
    await context.addInitScript(({ nativeMic }) => {
      window.observedConnections = [];
      window.observedMicrophones = [];
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(config?: RTCConfiguration) {
          super(config);
          window.observedConnections.push(this);
        }
      };
      const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      if (!nativeMic) {
        navigator.mediaDevices.enumerateDevices = async () => [
          { deviceId: 'main-mic', kind: 'audioinput', label: 'Main microphone', groupId: 'test', toJSON: () => ({}) },
          { deviceId: 'backup-mic', kind: 'audioinput', label: 'Backup microphone', groupId: 'test', toJSON: () => ({}) },
        ];
      }
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        if (!constraints?.audio || constraints.video !== false) throw new Error('Expected audio only');
        if (nativeMic) {
          const stream = await capture(constraints);
          window.observedMicrophones.push(stream);
          return stream;
        }
        // Supply a browser-generated microphone waveform. ICE, DTLS, RTP and playback remain real.
        const tone = new AudioContext({ sinkId: { type: 'none' } } as AudioContextOptions);
        const source = tone.createOscillator();
        const volume = tone.createGain();
        const destination = tone.createMediaStreamDestination();
        volume.gain.value = 0.08;
        source.connect(volume).connect(destination);
        source.start();
        await tone.resume();
        const { stream } = destination;
        const requested = typeof constraints.audio === 'object' && typeof constraints.audio.deviceId === 'object'
          ? constraints.audio.deviceId.exact : undefined;
        Object.defineProperty(stream.getAudioTracks()[0], 'getSettings', {
          value: () => ({ deviceId: requested ?? 'main-mic' }),
        });
        const timer = setInterval(() => {
          if (stream.active) return;
          clearInterval(timer);
          source.stop();
          void tone.close();
        }, 250);
        window.observedMicrophones.push(stream);
        return stream;
      };
    }, { nativeMic: process.env.PW_NATIVE_MIC === 'true' });
    return context.newPage();
  }));
  return { contexts, pages };
}

export const connectedPeers = (page: Page) => page.evaluate(() =>
      window.observedConnections.filter((pc) => pc.connectionState === 'connected').length);

export const inboundAudio = (page: Page) => page.evaluate(async () => {
  let audiblePeers = 0;
  let energy = 0;
  for (const connection of window.observedConnections) {
    for (const stat of (await connection.getStats()).values()) {
      if (stat.type === 'inbound-rtp' && stat.kind === 'audio' && stat.bytesReceived > 0
          && stat.totalAudioEnergy > 0.001) {
        audiblePeers += 1;
        energy += stat.totalAudioEnergy;
      }
    }
  }
  return { audiblePeers, energy };
});
