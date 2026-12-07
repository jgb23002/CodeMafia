import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';

/*
 * Peer-feedback features in four real browsers (one phone-sized) against the real
 * backend and PostgreSQL: chat, solve notifications, Skip Vote and Leave Game.
 * Real audio and Skip Discussion are covered in online.spec.ts.
 */

async function room(browser: Browser, names: string[], phoneIndex = -1) {
  const contexts = await Promise.all(names.map((_, i) =>
    browser.newContext(i === phoneIndex ? { viewport: { width: 320, height: 640 }, hasTouch: true } : {})));
  for (const context of contexts) context.setDefaultTimeout(15_000);
  const pages = await Promise.all(contexts.map((context) => context.newPage()));
  let code = '';
  for (const [i, page] of pages.entries()) {
    await page.goto('/');
    await page.getByLabel('Your name').fill(names[i]!);
    if (i === 0) {
      await page.getByRole('button', { name: 'Create Private Room', exact: true }).click();
      code = (await page.locator('.lobby__code-value').textContent())!.trim();
    } else {
      await page.getByLabel('Room code').fill(code);
      await page.getByRole('button', { name: 'Join Private Room', exact: true }).click();
      await expect(page.locator('.lobby__code-value')).toHaveText(code);
    }
  }
  await pages[0]!.getByRole('button', { name: 'Start game' }).click();
  for (const page of pages) await page.getByRole('button', { name: 'Continue to game' }).click();
  return { contexts, pages, code };
}

const phase = (page: Page) => page.getByTestId('game-phase');
const openChat = (page: Page) => page.getByRole('button', { name: /^Text Chat/ }).click();
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function say(page: Page, text: string) {
  await page.getByLabel('Message the room').fill(text);
  await page.getByLabel('Message the room').press('Enter');
}

test('chat, solve notifications, skipped votes and confirmed departure across four browsers', async ({ browser }) => {
  test.setTimeout(150_000);
  const names = ['Ana', 'Ben', 'Cleo', 'Dev'];
  const [game, other] = await Promise.all([room(browser, names, 3), room(browser, ['Other 1', 'Other 2', 'Other 3', 'Other 4'])]);
  const [ana, ben, cleo, phone] = game.pages as [Page, Page, Page, Page];
  try {
    // ---- Chat reaches this room only, without a refresh ----
    for (const page of [...game.pages, other.pages[0]!]) await openChat(page);
    await say(ana, 'Hello <b>team</b>');
    await say(phone, 'Hi from my phone');
    for (const page of game.pages) {
      await expect(page.getByTestId('chat-message')).toHaveCount(2, { timeout: 5000 });
      await expect(page.getByText('Hello <b>team</b>', { exact: true })).toBeVisible();
      await expect(page.locator('.chat__message time').first()).toHaveText(/\d{1,2}:\d{2}/);
    }
    expect(await overflow(phone)).toBeLessThanOrEqual(1);
    const panel = (await phone.locator('#comms-chat').boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(320);
    expect(panel.y).toBeGreaterThanOrEqual(0);
    await phone.setViewportSize({ width: 568, height: 320 });
    await expect.poll(async () => {
      const input = await phone.getByLabel('Message the room').boundingBox();
      return Boolean(input && input.y >= 0 && input.y + input.height <= 320);
    }).toBe(true);
    expect(await overflow(phone)).toBeLessThanOrEqual(1);
    await phone.setViewportSize({ width: 320, height: 640 });
    await expect(other.pages[0]!.getByTestId('chat-message')).toHaveCount(0);
    const crossRoom = await other.pages[0]!.evaluate(async (code) => {
      const seat = JSON.parse(sessionStorage.getItem('codemafia.seat')!);
      const response = await fetch(`http://127.0.0.1:18000/api/sessions/${code}/chat`, {
        headers: { Authorization: `Bearer ${seat.playerToken}` },
      });
      return response.status;
    }, game.code);
    expect(crossRoom).toBe(403);

    // ---- Collapse it: the next message shows as unread ----
    await ben.keyboard.press('Escape');
    await phone.getByRole('button', { name: 'Close chat' }).click();
    await say(ana, 'Anyone solved one?');
    await expect(ben.getByRole('button', { name: 'Text Chat 1 new' })).toBeVisible();

    // ---- Two players race for the same challenge: one solve, one notification each ----
    for (const page of game.pages) await expect(phase(page)).toHaveText('Challenges', { timeout: 15_000 });
    const submit = async (page: Page, id: string, answer: string) => {
      const card = page.locator('article', { hasText: id });
      await card.getByRole('textbox').fill(answer);
      await card.getByRole('button', { name: 'Submit' }).click();
    };
    await Promise.all([submit(ben, 'CM01', '12'), submit(cleo, 'CM01', '12')]);
    const texts = await Promise.all(game.pages.map(async (page) => {
      await expect(page.getByTestId('toast')).toHaveCount(1);
      await expect(page.getByText('1/10 solved · 8 to escape')).toBeVisible();
      return page.getByTestId('toast').locator('p').allTextContents();
    }));
    expect(new Set(texts.map((t) => t.join('|'))).size).toBe(1);
    expect(texts[0]!.join('\n')).toMatch(/^Challenge Solved!\n(Ben|Cleo) successfully solved Challenge CM01\.\nObjective complete · Repair the entry terminal\n\+10 points earned by \1\.$/);
    expect(await overflow(phone)).toBeLessThanOrEqual(1);
    await ana.getByRole('button', { name: 'Dismiss notification' }).click();
    await expect(ana.getByTestId('toast')).toHaveCount(0);
    for (const page of game.pages) await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 6000 });

    // ---- The open chat leaves every game control reachable, on a laptop and on a phone ----
    await openChat(phone);
    for (const page of [ana, phone]) {
      const field = page.locator('article', { hasText: 'CM02' }).getByRole('textbox');
      await field.evaluate((node) => node.scrollIntoView({ block: 'start' }));
      await field.click();
      await expect(page.locator('#comms-chat')).toBeVisible();
    }
    await phone.getByRole('button', { name: 'Close chat' }).click();

    // ---- A refresh is not a departure: same seat, chat history, no repeated notification ----
    await cleo.reload();
    await expect(phase(cleo)).toHaveText('Challenges');
    await openChat(cleo);
    await expect(cleo.getByTestId('chat-message')).toHaveCount(3);
    await expect(cleo.getByTestId('toast')).toHaveCount(0);
    await cleo.keyboard.press('Escape');

    // ---- Voting: everyone skips, so it closes early without a vote against anyone ----
    await submit(ana, 'CM02', 'HELLO');
    for (const page of game.pages) await expect(phase(page)).toHaveText('Voting', { timeout: 20_000 });
    await expect(ana.getByTestId('chat-message')).toHaveCount(3);
    await ana.keyboard.press('Escape');
    for (const page of game.pages) {
      await page.getByRole('button', { name: 'Skip Vote' }).click();
      await page.getByRole('button', { name: 'Confirm skip' }).click();
      if (page !== phone) await expect(page.getByText(/Vote skipped/)).toBeVisible();
    }
    for (const page of game.pages) {
      await expect(phase(page)).toHaveText('Round results', { timeout: 5000 });
      await expect(page.getByText(/0 vote\(s\) cast · 4 skipped/)).toBeVisible();
    }
    await expect(ana.getByText('Round 2 of 5')).toBeVisible({ timeout: 10_000 });

    // ---- Leave Game: keyboard-only cancel, then a confirmed departure that can be undone ----
    const leave = phone.getByRole('button', { name: 'Leave game', exact: true });
    await leave.focus();
    await phone.keyboard.press('Enter');
    const dialog = phone.getByRole('dialog', { name: 'Leave Game?' });
    await expect(dialog.getByRole('button', { name: 'Stay in Game' })).toBeFocused();
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    await phone.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(leave).toBeFocused();
    await expect(phone).toHaveURL(new RegExp(`/room/${game.code}/play$`));
    await leave.click();
    await dialog.getByRole('button', { name: 'Leave Game' }).dblclick();
    await expect(phone).toHaveURL('http://127.0.0.1:15173/');
    await expect(phone.getByLabel('Your name')).toHaveValue('Dev');
    await phone.getByRole('button', { name: 'Rejoin as Dev' }).click();
    await phone.getByRole('button', { name: 'Continue to game' }).click();
    await openChat(phone);
    await expect(phone.getByTestId('chat-message')).toHaveCount(3);
  } finally {
    await Promise.all([...game.contexts, ...other.contexts].map((context) => context.close()));
  }
});
