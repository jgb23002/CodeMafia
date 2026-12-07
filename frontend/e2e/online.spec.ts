import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

declare global {
  interface Window {
    observedConnections: RTCPeerConnection[];
    observedMicrophones: MediaStream[];
  }
}

async function findMatch(page: Page, name: string) {
  await page.goto('/');
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Find a Match' }).click();
  await expect(page.getByRole('heading', { name: 'Public matchmaking' })).toBeVisible();
}

const phase = (page: Page) => page.getByTestId('game-phase');

test('public lobby replaces a canceled seat and four browsers keep real audio across phases', async ({ browser, viewport }) => {
  test.setTimeout(100_000);
  const contexts = await Promise.all(Array.from({ length: 4 }, () => browser.newContext({
    permissions: ['microphone'],
    baseURL: 'http://127.0.0.1:15173',
    viewport,
  })));
  try {
    const [alice, bob, cara, dan] = await Promise.all(contexts.map(async (context) => {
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
    })) as [Page, Page, Page, Page];
    const pages = [alice, bob, cara, dan];
    await dan.goto('/');
    await dan.getByLabel('Your name').fill('Private host');
    await dan.getByRole('button', { name: 'Create Private Room' }).click();
    await expect(dan.locator('.lobby__code-value')).toBeVisible();
    const privatePath = new URL(dan.url()).pathname;

    await findMatch(alice, 'Alice');
    expect(new URL(alice.url()).pathname).not.toBe(privatePath);
    await expect(alice.getByText('Waiting for more players — 1/4.')).toBeVisible();
    await findMatch(bob, 'Bob');
    await findMatch(cara, 'Cara');
    await findMatch(dan, 'Dan');
    const publicPath = new URL(alice.url()).pathname;
    for (const page of pages) await expect(page).toHaveURL(new RegExp(publicPath + '$'));
    const ready = 'I’m ready';
    await Promise.all(pages.map((page) => page.getByRole('button', { name: ready }).click()));
    await expect(alice.getByText(/Match starting in/)).toBeVisible();
    await dan.getByRole('button', { name: 'Leave lobby' }).click();
    await expect(alice.getByText('Waiting for more players — 3/4.')).toBeVisible();
    await findMatch(dan, 'Dan returned');
    await expect(dan).toHaveURL(new RegExp(publicPath + '$'));
    await Promise.all(pages.map((page) => page.getByRole('button', { name: ready }).click()));
    await Promise.all(pages.map(async (page) => {
      await expect(page.getByRole('heading', { name: 'Your role', exact: true })).toBeVisible({ timeout: 14_000 });
      await page.getByRole('button', { name: 'Continue to game' }).click();
      await expect(phase(page)).toHaveText('Challenges', { timeout: 15_000 });
      await page.getByRole('button', { name: 'Voice off' }).click();
    }));
    await alice.getByRole('button', { name: 'Test microphone' }).click();
    await expect(alice.getByText(/Microphone is available/)).toBeVisible();
    expect(await alice.evaluate(() => window.observedMicrophones.length === 1
      && !window.observedMicrophones[0]?.active && window.observedConnections.length === 0)).toBe(true);

    // Both answers come from the documented development seed.
    for (const [id, answer] of [['CM01', '12'], ['CM02', 'HELLO']]) {
      const card = alice.locator('article', { hasText: id });
      await card.getByRole('textbox').fill(answer!);
      await card.getByRole('button', { name: 'Submit' }).click();
    }
    await Promise.all(pages.map((page) => expect(phase(page)).toHaveText('Discussion')));
    if (viewport) {
      expect(await alice.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width + 1);
    }
    expect(await alice.evaluate((path) => new Promise<number>((resolve, reject) => {
      const seat = JSON.parse(sessionStorage.getItem('codemafia.seat')!);
      const wrongRoom = new WebSocket(`ws://127.0.0.1:18000/api/sessions/${path.split('/').at(-1)}/voice`);
      wrongRoom.onopen = () => wrongRoom.send(JSON.stringify({ type: 'auth', token: seat.playerToken }));
      wrongRoom.onmessage = () => reject(new Error('Another room admitted this seat to signaling.'));
      wrongRoom.onclose = (event) => resolve(event.code);
    }), privatePath)).toBe(1008);
    await bob.evaluate(() => {
      const original = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getUserMedia = (...args) => {
        navigator.mediaDevices.getUserMedia = original;
        return Promise.reject(new DOMException('Denied', 'NotAllowedError'));
      };
    });
    await bob.getByRole('button', { name: 'Join voice' }).click();
    await expect(bob.getByRole('alert')).toHaveText(/permission was denied/);

    await Promise.all(pages.map(async (page) => {
      await page.getByRole('button', { name: /Join voice|Reconnect voice/ }).click();
      await expect(page.getByText('Voice connected', { exact: true })).toBeVisible();
      await expect(page.getByTestId('voice-self-status')).toHaveText('Mic muted');
    }));
    const connected = (page: Page) => page.evaluate(() =>
      window.observedConnections.filter((pc) => pc.connectionState === 'connected').length);
    await Promise.all(pages.map((page) => expect.poll(() => connected(page)).toBe(3)));

    await Promise.all(pages.map((page) => page.getByRole('button', { name: 'Unmute microphone' }).click()));
    const inboundAudio = (page: Page) => page.evaluate(async () => {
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
    await Promise.all(pages.map((page) => expect.poll(async () => (await inboundAudio(page)).audiblePeers).toBe(3)));
    const aliceAudio = bob.getByRole('listitem').filter({ has: bob.getByText('Alice', { exact: true }) });
    if (process.env.PW_NATIVE_MIC !== 'true') {
      await expect(alice.getByTestId('voice-self-status')).toHaveText('Speaking');
      await expect(aliceAudio.getByText('Speaking', { exact: true })).toBeVisible();
    }

    // A failed route renegotiates in place: new ICE credentials, same connection, audio still flowing.
    const iceUsers = (page: Page) => page.evaluate(() => window.observedConnections
      .map((pc) => /a=ice-ufrag:(\S+)/.exec(pc.currentRemoteDescription?.sdp ?? '')?.[1]));
    const usersBefore = await Promise.all(pages.map(iceUsers));
    await Promise.all(pages.map((page) => page.evaluate(() => {
      for (const pc of window.observedConnections) {
        Object.defineProperty(pc, 'connectionState', { value: 'failed', configurable: true });
        pc.dispatchEvent(new Event('connectionstatechange'));
        delete (pc as { connectionState?: string }).connectionState;
      }
    })));
    for (const [i, page] of pages.entries()) {
      await expect.poll(async () => (await iceUsers(page)).every((user, j) => user && user !== usersBefore[i]![j])).toBe(true);
      await expect.poll(() => connected(page)).toBe(3);
      const energy = (await inboundAudio(page)).energy;
      await expect.poll(async () => (await inboundAudio(page)).energy).toBeGreaterThan(energy);
    }
    await Promise.all(pages.map((page) => page.getByRole('button', { name: 'Mute microphone' }).click()));
    await expect(aliceAudio.getByText('Mic muted', { exact: true })).toBeVisible();
    await expect.poll(() => alice.evaluate(() =>
      window.observedMicrophones.every((stream) => stream.getAudioTracks().every((track) =>
        track.readyState === 'ended' || !track.enabled)))).toBe(true);
    await expect.poll(async () => {
      const before = (await inboundAudio(bob)).energy;
      await new Promise((resolve) => setTimeout(resolve, 350));
      return (await inboundAudio(bob)).energy - before;
    }).toBeLessThan(0.001);
    if (process.env.PW_NATIVE_MIC !== 'true') {
      await alice.getByText('Microphone settings', { exact: true }).click();
      await alice.getByLabel('Microphone input').selectOption('backup-mic');
      await expect(alice.getByLabel('Microphone input')).toHaveValue('backup-mic');
      await expect.poll(() => connected(alice)).toBe(3);
      await expect(alice.getByTestId('voice-self-status')).toHaveText('Mic muted');
      expect(await alice.evaluate(() => {
        const tracks = window.observedMicrophones.flatMap((stream) => stream.getAudioTracks());
        const live = tracks.filter((track) => track.readyState === 'live');
        return live.length === 1 && live[0]?.getSettings().deviceId === 'backup-mic' && !live[0]?.enabled;
      })).toBe(true);
    }
    await aliceAudio.getByRole('button', { name: 'Mute Alice' }).click();
    await expect(aliceAudio.getByTestId('voice-playback')).toHaveJSProperty('muted', true);
    await bob.getByRole('button', { name: 'Deafen', exact: true }).click();
    for (const audio of await bob.getByTestId('voice-playback').all()) {
      await expect(audio).toHaveJSProperty('muted', true);
    }
    await bob.getByRole('button', { name: 'Undeafen' }).click();

    await cara.reload();
    // A reload keeps the seat, but the microphone is never reopened without asking.
    await cara.getByRole('button', { name: 'Voice off' }).click();
    await cara.getByRole('button', { name: 'Join voice' }).click();
    await expect.poll(() => connected(cara)).toBe(3);
    await cara.getByRole('button', { name: 'Report Alice' }).click();
    await cara.getByRole('button', { name: 'Send report' }).click();
    await expect(cara.getByText('Report saved for moderator review.')).toBeVisible();

    // Three of four players cannot end the discussion; the fourth can, well before the timer.
    for (const page of [alice, bob, cara]) await page.getByRole('button', { name: 'Skip Discussion' }).click();
    for (const page of pages) await expect(page.getByTestId('ready-count')).toHaveText('3 of 4 ready to vote');
    await expect(phase(dan)).toHaveText('Discussion');
    for (const page of pages) {
      expect(await page.locator('#comms-voice').evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(1);
    }
    const secondsLeft = await dan.getByTestId('game-timer').textContent();
    expect(Number(secondsLeft!.split(':')[1])).toBeGreaterThan(2);
    await dan.getByRole('button', { name: 'Skip Discussion' }).click();
    for (const page of pages) await expect(phase(page)).toHaveText('Voting', { timeout: 3000 });

    // The same audio connections carry on into voting.
    for (const page of pages) {
      await expect(page.getByText('Voice connected', { exact: true })).toBeVisible();
      expect(await connected(page)).toBe(3);
    }
    await expect(bob.getByRole('heading', { name: 'Suspicion Voting' })).toBeVisible();
    await expect(bob.getByText(/Elimination voting begins in Round 3/)).toBeVisible();
    await bob.getByRole('radio', { name: 'Alice' }).check();
    await bob.getByRole('button', { name: 'Cast vote' }).click();
    await bob.getByRole('button', { name: 'Confirm vote' }).click();
    await expect(bob.getByText(/vote locked in/i)).toBeVisible();
    const released = (page: Page) => expect.poll(() => page.evaluate(() =>
      window.observedConnections.every((pc) => pc.connectionState === 'closed')
      && window.observedMicrophones.every((stream) =>
        stream.getTracks().every((track) => track.readyState === 'ended')))).toBe(true);

    // Leaving the game only counts once confirmed, and then releases the microphone.
    await dan.getByRole('button', { name: 'Leave game', exact: true }).click();
    await dan.keyboard.press('Escape');
    expect(await connected(dan)).toBe(3);
    await dan.getByRole('button', { name: 'Leave game', exact: true }).click();
    await dan.getByRole('dialog').getByRole('button', { name: 'Leave Game' }).click();
    await expect(dan).toHaveURL('http://127.0.0.1:15173/');
    await released(dan);
    await expect(alice.getByTestId('voice-playback')).toHaveCount(2);
    await expect(alice.getByText('Voice connected', { exact: true })).toBeVisible();

    // Leaving only the voice channel keeps the player in the game.
    for (const page of [alice, bob, cara]) {
      await page.getByRole('button', { name: 'Leave voice' }).click();
      await expect(page.getByTestId('voice-playback')).toHaveCount(0);
      await released(page);
      await expect(page.getByTestId('game-phase')).toBeVisible();
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
