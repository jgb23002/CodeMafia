import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { connectedPeers, findMatch, inboundAudio, makeVoicePages } from './voice-fixture';

const frontend = 'http://127.0.0.1:15173';
const api = 'http://127.0.0.1:18000/api/sessions';
const chatButton = (page: Page) => page.getByRole('button', { name: /^Text Chat/ });
const voiceButton = (page: Page) => page.getByRole('button', { name: 'Voice Chat' });
const log = (page: Page) => page.getByRole('log', { name: 'Chat messages' });

async function say(page: Page, message: string) {
  const field = page.getByLabel('Message the room');
  await field.fill(message);
  await field.press('Enter');
}

async function joinVoice(pages: Page[]) {
  await Promise.all(pages.map(async (page) => {
    await voiceButton(page).click();
    await page.getByRole('button', { name: 'Join voice' }).click();
    await expect(page.getByTestId('voice-self-status')).toHaveText('Mic muted');
  }));
  await Promise.all(pages.map(async (page) => {
    await expect.poll(() => connectedPeers(page)).toBe(pages.length - 1);
    await page.getByRole('button', { name: 'Unmute microphone' }).click();
  }));
  await Promise.all(pages.map((page) => expect.poll(async () =>
    (await inboundAudio(page)).audiblePeers).toBe(pages.length - 1)));
}

for (const humanCount of [2, 3]) {
  test(`public waiting room with ${humanCount} humans preserves text and human-only voice alongside bots`, async ({ browser }) => {
    test.setTimeout(55_000);
    const { contexts, pages } = await makeVoicePages(browser, humanCount, { width: 390, height: 844 });
    const [host, guest] = pages as [Page, Page, ...Page[]];
    try {
      await Promise.all(pages.map((page, index) => findMatch(page, `Crew ${index + 1}`)));
      const path = new URL(host.url()).pathname;
      for (const page of pages) {
        await expect(page).toHaveURL(frontend + path);
        await expect(page.getByRole('list', { name: 'Matchmaking seats' }).getByText('Bot', { exact: true })).toHaveCount(4 - humanCount);
      }
      await chatButton(host).click();
      await chatButton(guest).click();
      await say(host, 'Ready for this run?');
      await expect(log(guest).getByText('Ready for this run?')).toBeVisible();
      await joinVoice(pages);
      for (const page of pages) {
        await expect(page.getByRole('list', { name: 'Voice participants' }).getByRole('listitem')).toHaveCount(humanCount);
        expect(await page.evaluate(() => window.observedConnections.length)).toBe(humanCount - 1);
      }
      // Closing a lobby seat releases capture for that player and removes their audio from the others.
      await guest.getByRole('button', { name: 'Leave lobby' }).click();
      await expect(guest).toHaveURL(frontend + '/');
      expect(await guest.evaluate(() => window.observedMicrophones.every((stream) => !stream.active))).toBe(true);
      await expect.poll(() => connectedPeers(host)).toBe(humanCount - 2);
      for (const page of pages.filter((p) => p !== guest)) await page.getByRole('button', { name: /Leave lobby|Cancel matchmaking/ }).click();
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  });
}

async function act(page: Page, action: string, body: object) {
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('codemafia.seat')!));
  const response = await page.request.post(`${api}/${session.roomCode}/${action}`, {
    headers: { Authorization: `Bearer ${session.playerToken}` },
    data: body,
  });
  expect(response.ok()).toBe(true);
}

test('private room keeps the same voice and chat through role reveal, all phases and final results', async ({ browser }) => {
  test.setTimeout(130_000);
  const { contexts, pages } = await makeVoicePages(browser, 4, { width: 375, height: 812 });
  const [host, guest] = pages as [Page, Page, Page, Page];
  try {
    await host.goto('/');
    await host.getByLabel('Your name').fill('Host');
    await host.getByRole('button', { name: 'Create Private Room' }).click();
    const code = (await host.locator('.lobby__code-value').textContent())!.trim();
    await Promise.all(pages.slice(1).map(async (page, index) => {
      await page.goto('/');
      await page.getByLabel('Your name').fill(`Guest ${index + 1}`);
      await page.getByLabel('Room code', { exact: true }).fill(code);
      await page.getByRole('button', { name: 'Join Private Room' }).click();
      await expect(page.locator('.lobby__code-value')).toHaveText(code);
    }));
    await chatButton(host).click();
    await chatButton(guest).click();
    await say(host, 'Before the host starts');
    await expect(log(guest).getByText('Before the host starts')).toBeVisible();
    await guest.getByText('Player controls').click();
    await guest.getByRole('button', { name: 'Block Host' }).click();
    await expect(log(guest).getByText('Before the host starts')).toHaveCount(0);
    await guest.getByRole('button', { name: 'Report Host' }).click();
    await guest.getByRole('button', { name: 'Send report' }).click();
    await expect(guest.getByText('Report saved for moderator review.')).toBeVisible();
    await guest.getByRole('button', { name: 'Unblock Host' }).click();
    await expect(log(guest).getByText('Before the host starts')).toBeVisible();

    await joinVoice([host, guest]);
    await chatButton(host).click();
    await host.getByLabel('Message the room').fill('Ready from the role screen');
    await host.getByRole('button', { name: 'Start game' }).click();
    await Promise.all(pages.map((page) => expect(page.getByRole('heading', { name: 'Your role', exact: true })).toBeVisible()));
    await expect(host.getByLabel('Message the room')).toHaveValue('Ready from the role screen');
    await host.getByLabel('Message the room').press('Enter');
    await expect(guest.getByText('Voice connected', { exact: true })).toBeVisible();
    await Promise.all(pages.map((page) => page.getByRole('button', { name: 'Continue to game' }).click()));

    const phase = host.getByTestId('game-phase');
    await expect(phase).toHaveText('Sabotage');
    const answers = [
      [['CM01', '12'], ['CM02', 'HELLO']],
      [['CM03', '3'], ['CM04', '42']],
      [['CM05', '45'], ['CM06', '264']],
      [['CM07', '16'], ['CM08', '2K7A']],
    ];
    for (const [index, pair] of answers.entries()) {
      const round = index + 1;
      await expect(phase).toHaveText('Challenges', { timeout: 18_000 });
      for (const [challenge_id, answer] of pair) await act(host, 'answers', { challenge_id, answer, round });
      if (round === 4) break;
      await expect(phase).toHaveText('Discussion');
      await Promise.all(pages.map((page) => act(page, 'discussion/ready', { round, ready: true })));
      await expect(phase).toHaveText('Voting');
      await Promise.all(pages.map((page) => act(page, 'votes', { round, abstain: true })));
      await expect(phase).toHaveText('Round results');
    }
    await expect(host.getByTestId('winner')).toBeVisible();
    await expect(guest.getByText('Voice connected', { exact: true })).toBeVisible();
    expect(await connectedPeers(host)).toBe(1);
    expect(await host.evaluate(() => window.observedMicrophones.length)).toBe(1);
    await say(host, 'Good game from final results');
    await chatButton(guest).click();
    await expect(log(guest).getByText('Good game from final results')).toBeVisible();
    await expect(log(guest).getByText('Ready from the role screen')).toBeVisible();
    await expect(guest.getByTestId('chat-system-message').filter({ hasText: 'successfully completed' })).toHaveCount(8);
    await expect(host.getByLabel('Message the room')).toBeVisible();
    expect(await host.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await host.getByRole('button', { name: 'Play again' }).click();
    await expect(host).toHaveURL(frontend + '/');
    expect(await host.evaluate(() => window.observedMicrophones.every((stream) => !stream.active))).toBe(true);
    await host.getByLabel('Your name').fill('Host');
    await host.getByRole('button', { name: 'Create Private Room' }).click();
    const newCode = (await host.locator('.lobby__code-value').textContent())!.trim();
    expect(newCode).not.toBe(code);
    await chatButton(host).click();
    await expect(log(host).getByText('No messages yet.', { exact: false })).toBeVisible();
    await expect(log(host).getByText('Good game from final results')).toHaveCount(0);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
