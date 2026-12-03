import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';

/*
 * Challenge phase QA (tracker CM-14-GA-2) in four real browser sessions against
 * the real backend and PostgreSQL:
 *  - every browser sees a teammate's wrong-answer penalty (shared timer, -15 s notice);
 *  - reloading in the MIDDLE of the challenge phase keeps progress, tries and the timer;
 *  - answers ignore capitals and compare numbers by value;
 *  - no server response ever contains answer keys.
 *
 * Runs in Chromium by default. For the cross-browser pass, set PW_BROWSER=firefox or
 * webkit, or PW_CHANNEL=msedge / chrome, and PW_VIEWPORT=360x740 for phone width
 * (see playwright.config.ts and docs/QA_CHECKLIST.md).
 */

const API = 'http://127.0.0.1:18000';

type Viewport = { width: number; height: number } | null;

async function setUpRoom(browser: Browser, viewport: Viewport): Promise<{ contexts: BrowserContext[]; pages: Page[] }> {
  // Manually created contexts don't inherit `use` options, so pass the viewport (PW_VIEWPORT) through.
  const contexts = await Promise.all(
    Array.from({ length: 4 }, () => browser.newContext(viewport ? { viewport } : {})),
  );
  const pages = await Promise.all(contexts.map((context) => context.newPage()));
  const host = pages[0]!;
  await host.goto('/');
  await host.getByLabel('Your name').fill('Host');
  await host.getByRole('button', { name: 'Create Private Room', exact: true }).click();
  const code = (await host.locator('.lobby__code-value').textContent())!.trim();
  for (let i = 1; i < 4; i++) {
    const guest = pages[i]!;
    await guest.goto('/');
    await guest.getByLabel('Your name').fill(`Guest ${i}`);
    await guest.getByLabel('Room code').fill(code);
    await guest.getByRole('button', { name: 'Join Private Room', exact: true }).click();
    await expect(guest.locator('.lobby__code-value')).toHaveText(code);
  }
  await expect(host.getByText('4 of 4 players')).toBeVisible();
  await host.getByRole('button', { name: 'Start game' }).click();
  for (const page of pages) {
    await expect(page.getByRole('heading', { name: 'Your role', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Continue to game' }).click();
    await expect(page).toHaveURL(new RegExp(`/room/${code}/play$`));
  }
  return { contexts, pages };
}

/** Collects every challenge/game/answer response body a page receives from the API. */
function recordApiResponses(page: Page, into: Promise<string>[]) {
  page.on('response', (response) => {
    if (response.url().startsWith(API) && /\/(challenges|answers|game)(\?|$)/.test(response.url())) {
      into.push(response.text().catch(() => ''));
    }
  });
}

async function secondsRemaining(page: Page): Promise<number> {
  return page.evaluate(async (base) => {
    const seat = JSON.parse(sessionStorage.getItem('codemafia.seat')!);
    const response = await fetch(`${base}/api/sessions/${seat.roomCode}/challenges`, {
      headers: { Authorization: `Bearer ${seat.playerToken}` },
      cache: 'no-store',
    });
    return (await response.json()).seconds_remaining as number;
  }, API);
}

const phaseOf = (page: Page) => page.getByTestId('game-phase');
const card = (page: Page, id: string) => page.locator('article', { hasText: id });

async function submit(page: Page, id: string, answer: string) {
  const challenge = card(page, id);
  await challenge.getByRole('textbox').fill(answer);
  await challenge.getByRole('button', { name: 'Submit' }).click();
}

test('challenge phase: shared penalty, mid-round reload, answer rule and no key leaks', async ({ browser, viewport }) => {
  test.setTimeout(120_000);
  const responses: Promise<string>[] = [];
  const { contexts, pages } = await setUpRoom(browser, viewport);
  try {
    for (const page of pages) recordApiResponses(page, responses);
    const [first, second, third, fourth] = pages as [Page, Page, Page, Page];

    // ---- CHALLENGE opens for everyone, with the rules line and both cards ----
    for (const page of pages) {
      await expect(phaseOf(page)).toHaveText('Challenges', { timeout: 15_000 });
      await expect(page.getByText(/Each player gets 3 tries per challenge/)).toBeVisible();
      await expect(card(page, 'CM01')).toBeVisible();
      await expect(card(page, 'CM02')).toBeVisible();
    }

    // ---- A wrong answer cuts the SHARED timer: every browser is told ----
    const before = await secondsRemaining(first);
    await submit(first, 'CM01', '13');
    await expect(card(first, 'CM01').getByText('Not quite — 15 seconds lost.')).toBeVisible();
    for (const page of pages) {
      await expect(page.getByText('−15 s: a wrong answer cost the team time.')).toBeVisible();
    }
    const after = await secondsRemaining(second);
    expect(before - after).toBeGreaterThanOrEqual(14); // 15 s penalty, minus a second of real time at most

    // ---- Reload in the middle of the challenge phase keeps the server's state ----
    await first.reload();
    await expect(phaseOf(first)).toHaveText('Challenges');
    await expect(card(first, 'CM01').getByText('2 of 3 tries left')).toBeVisible();
    expect(await secondsRemaining(first)).toBeLessThanOrEqual(after);

    // ---- Answers ignore capitals and compare numbers by value ----
    await submit(third, 'CM02', 'hello');
    await expect(card(third, 'CM02').getByText('Correct!')).toBeVisible();
    await submit(fourth, 'CM01', ' 12.0 ');

    // Both solved: CHALLENGE closes early, and progress is the same everywhere.
    for (const page of pages) {
      await expect(phaseOf(page)).toHaveText('Discussion', { timeout: 15_000 });
      await expect(page.getByText('2/10 solved · 8 to escape')).toBeVisible();
    }

    // ---- No response the browsers received contained an answer key ----
    const bodies = await Promise.all(responses);
    expect(bodies.length).toBeGreaterThan(8);
    for (const body of bodies) {
      expect(body).not.toContain('answer_key');
      expect(body).not.toMatch(/"accepted"\s*:\s*\[/); // the answer-key shape {"accepted": [...]}
      expect(body).not.toContain('HELLO');
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
