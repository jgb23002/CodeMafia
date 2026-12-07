import { expect, test } from '@playwright/test';

test('a new player can skip or reopen the tutorial, practice offline, and keep a verified avatar', async ({ browser, page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const sessionRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/sessions')) sessionRequests.push(request.method());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip tutorial' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Skip tutorial' })).toHaveCount(0);
  await page.getByRole('link', { name: 'How to Play' }).click();
  await expect(page.getByRole('heading', { name: 'Find a crew' })).toBeVisible();
  await page.getByLabel('Practice difficulty').selectOption('advanced');
  await page.getByRole('button', { name: 'Start practice' }).click();
  await page.getByRole('radio', { name: '8', exact: true }).check();
  await page.getByRole('button', { name: 'Check output' }).click();
  await expect(page.getByText('Try tracing each operation in order.')).toBeVisible();
  await page.getByRole('radio', { name: '9', exact: true }).check();
  await page.getByRole('button', { name: 'Check output' }).click();
  await page.getByRole('button', { name: 'Ready to Vote' }).click();
  await page.getByRole('button', { name: 'Abstain' }).click();
  await expect(page.getByText(/Practice complete/)).toBeVisible();
  for (let step = 0; step < 4; step++) await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Finish tutorial' }).click();
  await expect(page.getByRole('heading', { name: 'Tutorial complete' })).toBeFocused();
  await page.getByRole('link', { name: 'Back to lobby options' }).click();
  await expect(page.getByText('Tutorial complete')).toBeVisible();
  await page.getByRole('link', { name: 'How to Play' }).click();
  await page.getByRole('link', { name: 'Skip tutorial' }).click();
  await expect(page.getByText('Tutorial complete')).toBeVisible();
  expect(sessionRequests).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('codemafia.recentSeats'))).toBeNull();

  await page.getByLabel('Your name').fill('Harper');
  await page.getByText('Pulse', { exact: true }).locator('..').click();
  await expect(page.getByRole('radio', { name: 'Pulse' })).toBeChecked();
  await page.getByRole('button', { name: 'Create Private Room' }).click();
  const code = page.locator('.lobby__code-value');
  await expect(code).toHaveText(/^[A-Z0-9]{6}$/);
  const roomCode = await code.innerText();
  const guestContext = await browser.newContext({ baseURL: 'http://127.0.0.1:15173', viewport: { width: 430, height: 932 } });
  try {
    const guest = await guestContext.newPage();
    await guest.goto('/');
    await guest.getByLabel('Your name').fill('Quinn');
    await guest.getByLabel('Room code').fill(roomCode);
    await guest.getByRole('button', { name: 'Join Private Room' }).click();
    const host = guest.getByRole('listitem').filter({ has: guest.getByText('Harper', { exact: true }) });
    await expect(host.locator('[data-avatar="pulse"]')).toBeVisible();
  } finally {
    await guestContext.close();
  }
  await page.goto('/');
  await page.reload();
  await expect(page.getByLabel('Your name')).toHaveValue('Harper');
  await expect(page.getByRole('radio', { name: 'Pulse' })).toBeChecked();
});
