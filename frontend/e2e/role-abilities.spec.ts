import { expect, test } from '@playwright/test';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import type { Role } from '../src/api/types';

const API = 'http://127.0.0.1:18000/api/sessions';
type Seat = { player_id: string; player_token: string; room_code: string };

async function withRoom(browser: Browser, request: APIRequestContext, run: (crew: Record<Role, Page>) => Promise<void>) {
  const names = ['Ada', 'Bo', 'Cleo', 'Dev'];
  const contexts = await Promise.all([320, 375, 768, 1440].map((width) => browser.newContext({ viewport: { width, height: 820 } })));
  try {
    const pages = await Promise.all(contexts.map((context) => context.newPage()));
    const create = await request.post(API, { data: { display_name: names[0] } });
    expect(create.status()).toBe(201);
    const host: Seat = await create.json();
    const url = `${API}/${host.room_code}`;
    const seats = [host, ...await Promise.all(names.slice(1).map(async (name): Promise<Seat> => {
      const reply = await request.post(`${url}/join`, { data: { display_name: name } });
      expect(reply.status()).toBe(201);
      return reply.json();
    }))];
    await Promise.all(pages.map(async (page, i) => {
      await page.goto('/');
      await page.evaluate((seat) => sessionStorage.setItem('codemafia.seat', JSON.stringify(seat)), {
        roomCode: host.room_code, playerId: seats[i]!.player_id, playerToken: seats[i]!.player_token, playerName: names[i],
      });
    }));
    const start = await request.post(`${url}/start`, { headers: { Authorization: `Bearer ${host.player_token}` }, data: {} });
    expect(start.ok()).toBe(true);
    await Promise.all(pages.map((page) => page.goto(`/room/${host.room_code}/play`)));
    const crew = {} as Record<Role, Page>;
    for (const page of pages) {
      const snapshot = await game(page);
      crew[snapshot.me.role as Role] = page;
    }
    expect(Object.keys(crew)).toHaveLength(4);
    await run(crew);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
}

async function requestFrom(page: Page, path: string, json?: object) {
  return page.evaluate(async ({ base, path, json }) => {
    const seat = JSON.parse(sessionStorage.getItem('codemafia.seat')!);
    const response = await fetch(`${base}/${seat.roomCode}/${path}`, {
      method: json ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${seat.playerToken}`, 'Content-Type': 'application/json' },
      body: json && JSON.stringify(json),
    });
    return { status: response.status, body: await response.json() };
  }, { base: API, path, json });
}

async function game(page: Page) {
  const response = await requestFrom(page, 'game');
  expect(response.status).toBe(200);
  return response.body;
}

async function panel(page: Page) {
  const details = page.locator('.role-abilities');
  const summary = details.locator(':scope > summary');
  await expect(summary).toBeVisible();
  if (await details.getAttribute('open') === null) await summary.click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  return details;
}

async function activate(page: Page, label: string) {
  const details = await panel(page);
  await details.getByRole('button', { name: label, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Activate ability' }).click();
  await expect(dialog).toHaveCount(0);
}

const phase = (page: Page) => page.getByTestId('game-phase');

test('offline practice supports all four roles without using a live seat', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 });
  let roomRequests = 0;
  page.on('request', (request) => { if (request.url().includes('/api/sessions')) roomRequests += 1; });
  for (const [role, action, notice] of [
    ['MAFIA', 'Hide clue', 'Sample escape clue hidden for 30 seconds.'],
    ['HACKER', 'Recover Hidden Clue', /Clue restored. The sample clue reads/],
    ['CIVILIAN', 'Extend Challenge Time +15s', '15 seconds added to the sample timer, from 20 to 35.'],
    ['DETECTIVE', 'Investigate Player', /Signal Bot is the Mafia/],
  ] as const) {
    await page.goto('/how-to-play');
    await page.getByLabel('Practice role').selectOption(role);
    await page.getByRole('button', { name: 'Start practice' }).click();
    if (role === 'DETECTIVE') {
      await page.getByRole('radio', { name: '13', exact: true }).check();
      await page.getByRole('button', { name: 'Check output' }).click();
    }
    const button = page.getByRole('button', { name: action, exact: true });
    await button.click();
    await expect(button).toBeDisabled();
    await expect(page.getByText(notice)).toBeVisible();
  }
  expect(roomRequests).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('codemafia.recentSeats'))).toBeNull();
});

test('a hidden clue returns after a private Hacker override, with a neutral announcement', async ({ browser, request }) => {
  test.setTimeout(70_000);
  await withRoom(browser, request, async ({ MAFIA, HACKER, CIVILIAN }) => {
    await expect(phase(MAFIA)).toHaveText('Sabotage');
    await activate(MAFIA, 'Hide the escape clue');
    await expect(MAFIA.getByText('Sabotages remaining 2/3')).toBeVisible();
    await expect(phase(HACKER)).toHaveText('Challenges', { timeout: 15000 });
    const escape = CIVILIAN.locator('article', { hasText: 'CM02' });
    await expect(escape.getByText(/clue is hidden by a sabotage/)).toBeVisible();
    await activate(HACKER, 'Recover Hidden Clue');
    await expect(HACKER.getByText('Uses remaining 0/1')).toBeVisible();
    await expect(escape.getByText(/clue is hidden by a sabotage/)).toHaveCount(0);
    const recoveryNotice = 'System recovery complete. The hidden clue has been restored.';
    await expect(CIVILIAN.getByTestId('toast').getByText(recoveryNotice)).toHaveCount(1);
    await expect(CIVILIAN.getByTestId('chat-system-message').filter({ hasText: recoveryNotice })).toHaveCount(1);
    const snapshot = await game(CIVILIAN);
    expect(snapshot.system_events).toEqual([{ round: 1, action: 'RECOVER_CLUE' }]);
    expect(snapshot.role_ability.last_use).toBeNull();
    expect(snapshot.players.every((player: object) => !('role' in player))).toBe(true);
    await HACKER.reload();
    const details = await panel(HACKER);
    await expect(details.getByText('Uses remaining 0/1')).toBeVisible();
    await expect(details.getByRole('button', { name: 'Restore Sabotaged Time' })).toBeDisabled();
    await expect(HACKER.getByTestId('toast').getByText(recoveryNotice)).toHaveCount(0);
  });
});

test('timers synchronize and Round 3 investigation stays private across reload and voting', async ({ browser, request }) => {
  test.setTimeout(125_000);
  await withRoom(browser, request, async (crew) => {
    const { MAFIA, HACKER, CIVILIAN, DETECTIVE } = crew;
    await expect(phase(MAFIA)).toHaveText('Sabotage');
    await activate(MAFIA, 'Cut 30s from the timer');
    await expect(phase(HACKER)).toHaveText('Challenges', { timeout: 15_000 });
    const before = await game(CIVILIAN);
    await activate(HACKER, 'Restore Sabotaged Time');
    await expect(HACKER.getByText('Uses remaining 0/1')).toBeVisible();
    await expect.poll(async () => Date.parse((await game(CIVILIAN)).phase_deadline) - Date.parse(before.phase_deadline)).toBe(30_000);
    await activate(CIVILIAN, 'Extend Challenge Time +15s');
    await expect(CIVILIAN.getByText('Uses remaining 0/1')).toBeVisible();
    const updated = await Promise.all(Object.values(crew).map(game));
    expect(new Set(updated.map((snapshot) => Date.parse(snapshot.phase_deadline) - Date.parse(before.phase_deadline)))).toEqual(new Set([45_000]));
    expect(updated.every((snapshot) => !snapshot.effects.time_reduced)).toBe(true);
    expect(updated[0].system_events).toEqual([
      { round: 1, action: 'RESTORE_TIME' }, { round: 1, action: 'EXTEND_TIME' },
    ]);
    const detectivePanel = await panel(DETECTIVE);
    const answers = [[['CM01', '12'], ['CM02', 'HELLO']], [['CM03', '3'], ['CM04', '42']], [['CM05', '45'], ['CM06', '264']]];
    for (const [index, pair] of answers.entries()) {
      const round = index + 1;
      await expect(DETECTIVE.getByText(`Round ${round} of 5`)).toBeVisible({ timeout: 18_000 });
      await expect(phase(DETECTIVE)).toHaveText('Challenges', { timeout: 18_000 });
      for (const [challenge_id, answer] of pair) {
        const response = await requestFrom(DETECTIVE, 'answers', { challenge_id, answer, round });
        expect(response.status).toBe(200);
        expect(response.body.correct).toBe(true);
      }
      await expect(phase(DETECTIVE)).toHaveText('Discussion');
      if (round < 3) {
        await expect(detectivePanel.getByRole('button', { name: 'Investigate Player' })).toBeDisabled();
        await expect(detectivePanel.getByText('Unlocks in Round 3.')).toBeVisible();
      } else {
        const mafia = (await game(MAFIA)).me;
        await detectivePanel.getByRole('radio', { name: mafia.display_name }).check();
        await activate(DETECTIVE, 'Investigate Player');
        await expect(DETECTIVE.getByText(`${mafia.display_name} is the Mafia.`)).toBeVisible();
        await expect(DETECTIVE.getByText('Confidential intelligence')).toBeVisible();
        for (const viewer of [MAFIA, HACKER, CIVILIAN]) {
          const other = await game(viewer);
          expect(other.role_ability?.last_use?.investigation ?? null).toBeNull();
          expect(other.system_events.map((event: { action: string }) => event.action)).not.toContain('INVESTIGATE');
          await expect(viewer.getByText('Confidential intelligence')).toHaveCount(0);
        }
        const duplicate = await requestFrom(DETECTIVE, 'role-abilities', {
          round, action: 'INVESTIGATE', request_id: '62f345a8-1066-4496-8425-fbd8837f18ff', target_player_id: mafia.player_id,
        });
        expect(duplicate.body.error.code).toBe('ABILITY_USED');
        await DETECTIVE.reload();
        await expect((await panel(DETECTIVE)).getByText(`${mafia.display_name} is the Mafia.`)).toBeVisible();
      }
      for (const player of Object.values(crew)) {
        expect((await requestFrom(player, 'discussion/ready', { round, ready: true })).status).toBe(200);
      }
      await expect(phase(DETECTIVE)).toHaveText('Voting');
      expect((await game(DETECTIVE)).voting.has_voted).toBe(false);
      for (const player of Object.values(crew)) {
        expect((await requestFrom(player, 'votes', { round, abstain: true })).status).toBe(200);
      }
      const outcome = (await game(DETECTIVE)).last_round;
      expect(outcome.abstentions).toBe(4);
      expect(outcome.eliminated_player_id).toBeNull();
    }
  });
});
