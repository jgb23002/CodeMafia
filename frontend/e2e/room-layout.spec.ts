import { expect, test } from '@playwright/test';

const room = 'LAYUT2';
const hostName = 'Jiya';
const longName = 'AlexandriaLongName';
const code = 'for value in [2, 4]:\n    ' + 'long_python_identifier_'.repeat(6) + '= value';
const players = [
  { player_id: 'host', display_name: hostName, is_host: true, is_active: true, connected: true, is_bot: false },
  { player_id: 'bot', display_name: 'CipherGhost', is_host: false, is_active: true, connected: true, is_bot: true },
  { player_id: 'peer', display_name: longName, is_host: false, is_active: true, connected: false, is_bot: false },
  { player_id: 'out', display_name: 'bhakti', is_host: false, is_active: false, connected: true, is_bot: false },
];

test('gameplay and communication fit across viewport widths and zoom levels', async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(({ room, hostName }) => {
    sessionStorage.setItem('codemafia.seat', JSON.stringify({
      roomCode: room, playerId: 'host', playerToken: 'layout-test', playerName: hostName,
    }));
  }, { room, hostName });
  await page.route(`**/api/sessions/${room}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname.split('/').pop();
    const round = { room_code: room, phase: 'CHALLENGE', round: 1, solved_count: 0, escape_target: 8, seconds_remaining: 999 };
    const deadline = new Date(Date.now() + 999_000).toISOString();
    const bodies = {
      game: {
        ...round, phase_deadline: deadline, final_round: 5, state_version: 1, players,
        me: { ...players[0], role: 'CIVILIAN' },
        role_ability: { remaining: 1, options: { EXTEND_TIME: 'AVAILABLE' }, eligible_target_ids: [], last_use: null },
        effects: { time_reduced: false, clue_hidden_until: null },
      },
      challenges: {
        ...round, deadline, total_challenges: 10, winner: null,
        challenges: [
          { challenge_id: 'CM01', type: 'CODING', prompt: code, attempts_left: 3, status: 'OPEN' },
          { challenge_id: 'CM02', type: 'ESCAPE', prompt: 'Recover the pass.', attempts_left: 3, status: 'OPEN' },
        ],
      },
      chat: { can_send: true, voice_enabled: true, players, messages: [] },
    };
    if (!path || !Object.hasOwn(bodies, path)) return route.fallback();
    await route.fulfill({ json: bodies[path as keyof typeof bodies] });
  });

  await page.goto(`/room/${room}/play`);
  await expect(page.getByTestId('game-phase')).toHaveText('Challenges');
  await expect(page.getByText('Uses remaining 1/1')).toBeVisible();
  const snippet = page.locator('.challenge-snippet');
  expect(await snippet.textContent()).toBe(code);

  const chat = page.getByRole('button', { name: 'Text Chat', exact: true });
  const voice = page.getByRole('button', { name: 'Voice Chat', exact: true });
  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1536, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    for (const zoom of [1, 1.25, 1.5]) {
      await page.evaluate(async (value) => {
        document.documentElement.style.zoom = String(value);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, zoom);
      await test.step(`${width}px at ${zoom * 100}% CSS zoom`, async () => {
        const measureOnce = () => page.evaluate(() => {
          const bounds = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
          const room = bounds('.room-layout__content');
          const comms = bounds('.comms');
          const first = bounds('.challenge-card:first-child');
          const second = bounds('.challenge-card:nth-child(2)');
          const answer = bounds('.challenge-card__input');
          const submit = bounds('.challenge-card__form .button');
          const snippet = document.querySelector('.challenge-snippet')!;
          const root = document.documentElement;
          return {
            gap: Math.max(comms.left - room.right, room.top - comms.bottom),
            gameWidth: room.width,
            cardsBeside: Math.abs(first.top - second.top) < 1,
            cardsFit: first.right <= room.right + 1 && second.right <= room.right + 1,
            answerFits: answer.width >= 135 && (submit.left >= answer.right || submit.top >= answer.bottom),
            noPageOverflow: root.scrollWidth <= root.clientWidth + 1,
            codeScroll: snippet.scrollWidth > snippet.clientWidth && getComputedStyle(snippet).whiteSpace === 'pre',
            activePhase: getComputedStyle(document.querySelector('[aria-current="step"] .phase-track__name')!).whiteSpace,
            horizontalNames: Array.from(document.querySelectorAll('.roster .slot__name'))
              .every((label) => getComputedStyle(label).whiteSpace === 'nowrap' && label.clientWidth > 0),
            abilitiesBeforeCards: bounds('.role-abilities').bottom <= first.top,
          };
        });
        // Headless resize and zoom can apply a frame late; compare only layouts stable across frames.
        const measures = async () => {
          let previous = await measureOnce();
          for (let attempt = 0; attempt < 20; attempt += 1) {
            await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            const next = await measureOnce();
            if (JSON.stringify(next) === JSON.stringify(previous)) return next;
            previous = next;
          }
          return previous;
        };
        const closed = await measures();
        await chat.click();
        await expect(page.getByRole('textbox', { name: 'Message the room' })).toBeFocused();
        const textOpen = await measures();
        expect(textOpen).toEqual({ ...closed, gap: expect.any(Number) });
        expect(textOpen).toMatchObject({
          cardsFit: true, answerFits: true, noPageOverflow: true, codeScroll: true, horizontalNames: true,
          activePhase: 'nowrap', abilitiesBeforeCards: true,
        });
        expect(textOpen.gap).toBeGreaterThanOrEqual(0);
        if ((width === 320 || width === 1024) && zoom === 1) expect(textOpen.cardsBeside).toBe(false);
        if (width >= 1280 && zoom === 1) expect(textOpen.cardsBeside).toBe(true);
        await voice.click();
        await expect(page.getByRole('button', { name: 'Join voice' })).toBeVisible();
        await expect(page.getByRole('textbox', { name: 'Message the room' })).toBeHidden();
        expect(await measures()).toEqual({ ...textOpen, gap: expect.any(Number) });
        expect((await measures()).gap).toBeGreaterThanOrEqual(0);
        if (width === 320 && zoom === 1) {
          const more = page.locator(`summary[aria-label="More options for ${longName}"]`);
          await more.focus();
          await page.keyboard.press('Enter');
          await expect(page.getByRole('button', { name: `Report ${longName}` })).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(more).toBeFocused();
          await expect(page.getByRole('button', { name: `Report ${longName}` })).toBeHidden();
          await page.keyboard.press('Escape');
        } else {
          await page.getByRole('button', { name: 'Close voice' }).click();
        }
        await expect(voice).toBeFocused();
      });
    }
  }

  await expect(page.getByTestId('roster-player').filter({ hasText: hostName })).toContainText('Host');
  await expect(page.getByTestId('roster-player').filter({ hasText: 'CipherGhost' })).toContainText('Bot');
  await expect(page.getByTestId('roster-player').filter({ hasText: 'bhakti' })).toContainText('Out');
  await expect(page.getByTestId('roster-player').filter({ hasText: longName })).toContainText('Reconnecting');
  await expect(page.getByTestId('roster-player').getByTitle(longName)).toHaveText(longName);
});
