import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { makeVoicePages, findMatch, connectedPeers, inboundAudio } from './voice-fixture';

const phase = (page: Page) => page.getByTestId('game-phase');

test('public lobby replaces a canceled seat and four browsers keep real audio across phases', async ({ browser, viewport }) => {
  test.setTimeout(100_000);
  const { contexts, pages: observed } = await makeVoicePages(browser, 4, viewport);
  try {
    const [alice, bob, cara, dan] = observed as [Page, Page, Page, Page];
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
    await Promise.all(pages.map((page) => page.getByRole('button', { name: 'Voice Chat' }).click()));
    await alice.getByRole('button', { name: 'Test microphone' }).click();
    await expect(alice.getByText(/Microphone is available/)).toBeVisible();
    expect(await alice.evaluate(() => window.observedMicrophones.length === 1
      && !window.observedMicrophones[0]?.active && window.observedConnections.length === 0)).toBe(true);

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
    await Promise.all(pages.map((page) => expect.poll(() => connectedPeers(page)).toBe(3)));

    await Promise.all(pages.map((page) => page.getByRole('button', { name: 'Unmute microphone' }).click()));
    await Promise.all(pages.map((page) => expect.poll(async () => (await inboundAudio(page)).audiblePeers).toBe(3)));
    // Starting the game and revealing a role must preserve the lobby transport.
    await Promise.all(pages.map((page) => page.getByRole('button', { name: ready }).click()));
    await Promise.all(pages.map(async (page) => {
      await expect(page.getByRole('heading', { name: 'Your role', exact: true })).toBeVisible({ timeout: 14_000 });
      await expect(page.getByText('Voice connected', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => window.observedMicrophones.filter((stream) => stream.active).length)).toBe(1);
      await page.getByRole('button', { name: 'Continue to game' }).click();
      await expect(phase(page)).toHaveText('Challenges', { timeout: 15_000 });
      expect(await connectedPeers(page)).toBe(3);
    }));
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
      await expect.poll(() => connectedPeers(page)).toBe(3);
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
      await expect.poll(() => connectedPeers(alice)).toBe(3);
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
    await cara.getByRole('button', { name: 'Voice Chat' }).click();
    await cara.getByRole('button', { name: 'Join voice' }).click();
    await expect.poll(() => connectedPeers(cara)).toBe(3);
    await cara.locator('summary[aria-label="More options for Alice"]').click();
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
      expect(await connectedPeers(page)).toBe(3);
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
    expect(await connectedPeers(dan)).toBe(3);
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
