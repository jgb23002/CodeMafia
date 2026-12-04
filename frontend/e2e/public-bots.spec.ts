import { expect, test } from '@playwright/test';

test('a human completes a public match with three labeled bots and reopens its scores', async ({ page }) => {
  test.setTimeout(160_000);
  await page.setViewportSize({ width: 320, height: 860 });
  const expectNoOverflow = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  };
  let voiceSockets = 0;
  page.on('websocket', (socket) => {
    if (socket.url().endsWith('/voice')) voiceSockets++;
  });
  await page.goto('/');
  await page.getByLabel('Your name').fill('Solo coder');
  await page.getByRole('button', { name: 'Find a Match' }).click();
  const seats = page.getByRole('list', { name: 'Matchmaking seats' });
  await expect(seats.getByText('Bot', { exact: true })).toHaveCount(3);
  await expect(seats.getByText('Ready', { exact: true })).toHaveCount(3);
  await expectNoOverflow();
  await page.getByRole('button', { name: 'I’m ready' }).click();
  await expect(page.getByText(/Match starting in/)).toBeVisible();
  await page.getByRole('button', { name: 'Continue to game' }).click();
  await expect(page.getByText('No other human players are available for voice chat.')).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole('button', { name: /Join voice|Voice off/ })).toHaveCount(0);
  await expectNoOverflow();
  await expect(page.getByTestId('winner')).toBeVisible({ timeout: 115_000 });
  await expect(page.getByTestId('result-player')).toHaveCount(4);
  await expect(page.getByText('Bot', { exact: true })).toHaveCount(3);
  await expect(page.getByText(/\d+ points/)).toHaveCount(4);
  await expectNoOverflow();
  const resultPath = new URL(page.url()).pathname;
  expect(voiceSockets).toBe(0);
  await page.getByRole('button', { name: 'Play again' }).click();
  await page.goto('/history');
  const savedResult = page.getByRole('button', { name: /View results for/ });
  await expect(savedResult).toBeVisible();
  await expectNoOverflow();
  await savedResult.click();
  await expect(page).toHaveURL(resultPath);
  await expect(page.getByText('Bot', { exact: true })).toHaveCount(3);
});
