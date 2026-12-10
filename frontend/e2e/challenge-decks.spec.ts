import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/*
 * Gabriella's Data Lab deck in four real browser sessions against the real backend and
 * PostgreSQL (the database is seeded with `python -m backend.app.db seed-deck DATA_LAB`):
 *  - the host chooses the deck for a private room and every player sees it in the lobby;
 *  - the challenge cards show line-numbered code and A–D options;
 *  - a wrong-format number answer is refused without using a try;
 *  - multiple-choice and number answers solve the round and close it early;
 *  - no server response ever contains answer keys.
 */

const API = 'http://127.0.0.1:18000';
const phaseOf = (page: Page) => page.getByTestId('game-phase');
const card = (page: Page, id: string) => page.locator('article', { hasText: id });

test('Data Lab deck: chosen by the host, played by four browsers, answers never leak', async ({ browser, viewport }) => {
  test.setTimeout(120_000);
  const contexts = await Promise.all(
    Array.from({ length: 4 }, () => browser.newContext(viewport ? { viewport } : {})),
  );
  const pages = await Promise.all(contexts.map((context) => context.newPage()));
  const bodies: Promise<string>[] = [];
  for (const page of pages) {
    page.on('response', (response) => {
      if (response.url().startsWith(API)) bodies.push(response.text().catch(() => ''));
    });
  }
  try {
    const [host, ...guests] = pages as [Page, Page, Page, Page];
    await host.goto('/');
    const picker = host.getByRole('group', { name: 'Challenge deck' });
    await expect(picker.getByRole('radio', { name: /Classic/ })).toBeChecked();
    await picker.getByRole('radio', { name: /Data Lab/ }).check();
    await host.getByLabel('Your name').fill('Host');
    await host.getByRole('button', { name: 'Create Private Room', exact: true }).click();
    const code = (await host.locator('.lobby__code-value').textContent())!.trim();
    await expect(host.getByText('Challenge deck: Data Lab')).toBeVisible();

    for (const [index, guest] of guests.entries()) {
      await guest.goto('/');
      await guest.getByLabel('Your name').fill(`Guest ${index + 1}`);
      await guest.getByLabel('Room code').fill(code);
      await guest.getByRole('button', { name: 'Join Private Room', exact: true }).click();
      await expect(guest.getByText('Challenge deck: Data Lab')).toBeVisible();
    }
    await expect(host.getByText('4 of 4 players')).toBeVisible();
    await host.getByRole('button', { name: 'Start game' }).click();
    for (const page of pages) {
      await expect(page.getByRole('heading', { name: 'Your role', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Continue to game' }).click();
      await expect(page).toHaveURL(new RegExp(`/room/${code}/play$`));
    }

    // Every browser gets the same Data Lab cards.
    for (const page of pages) {
      await expect(phaseOf(page)).toHaveText('Challenges', { timeout: 15_000 });
      await expect(card(page, 'DL01').getByText("The 80/20 Split That Isn't")).toBeVisible();
      await expect(card(page, 'DL01').getByLabel('Code, with line numbers')).toBeVisible();
      await expect(card(page, 'DL02').getByRole('radio')).toHaveCount(4);
    }

    const [first, second] = pages as [Page, Page];
    const numberCard = card(first, 'DL01');
    await numberCard.getByRole('textbox').fill('six');
    await numberCard.getByRole('button', { name: 'Submit' }).click();
    await expect(numberCard.getByText(/Enter a number, for example 6 or 6\.5/)).toBeVisible();
    await expect(numberCard.getByText('3 of 3 tries left')).toBeVisible();
    await numberCard.getByRole('textbox').fill('6');
    await numberCard.getByRole('button', { name: 'Submit' }).click();
    await expect(numberCard.getByText('Correct!')).toBeVisible();

    const choiceCard = card(second, 'DL02');
    await choiceCard.getByRole('radio', { name: /SimpleImputer/ }).check();
    await choiceCard.getByRole('button', { name: 'Submit' }).click();

    for (const page of pages) {
      await expect(phaseOf(page)).toHaveText('Discussion', { timeout: 15_000 });
      await expect(page.getByText('2/10 solved · 8 to escape')).toBeVisible();
    }

    const text = (await Promise.all(bodies)).join('\n');
    expect(text).toContain('DL01');
    expect(text).not.toContain('"accepted"');
    expect(text).not.toContain('answer_key');
    expect(text).not.toContain('SimpleImputer(strategy');
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
