import { expect, test } from '@playwright/test';

test('the complete homepage title fits through the cursor blink and after reload', async ({ page }) => {
  const heading = page.getByRole('heading', { level: 1 });
  const checkHeading = async (width: number, motion: 'no-preference' | 'reduce') => {
    await expect(heading).toHaveText('Escape the System');
    const layout = await heading.evaluate((title) => {
      const [first, last] = Array.from(title.children);
      const animations = title.getAnimations({ subtree: true });
      for (const animation of animations) animation.pause();

      const samples = [0, 430, 750, 1400].map((time) => {
        for (const animation of animations) animation.currentTime = time;
        const fits = [first!, last!].every((line) => {
          const range = document.createRange();
          range.selectNodeContents(line);
          const text = range.getBoundingClientRect();
          const bounds = line.getBoundingClientRect();
          return text.width > 0 && text.left >= bounds.left - 1
            && text.right <= Math.min(bounds.right, window.innerWidth) + 1;
        });
        return { time, fits, cursorOpacity: getComputedStyle(last!, '::after').opacity };
      });
      return {
        samples,
        lineCount: title.children.length,
        ordered: first!.getBoundingClientRect().bottom <= last!.getBoundingClientRect().top + 1,
      };
    });
    expect(layout.lineCount).toBe(2);
    expect(layout.ordered).toBe(true);
    expect(layout.samples.filter(({ fits }) => !fits), `clipped title at ${width}px`).toEqual([]);
    expect([...new Set(layout.samples.map(({ cursorOpacity }) => cursorOpacity))].sort())
      .toEqual(motion === 'reduce' ? ['1'] : ['0', '1']);
  };

  for (const width of [320, 360, 375, 390, 430, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await checkHeading(width, 'no-preference');
    await page.reload();
    await checkHeading(width, 'no-preference');
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.reload();
  await checkHeading(320, 'reduce');
});

test('private game controls fit and stay vertically ordered at all supported widths', async ({ page }) => {
  await page.goto('/');
  const card = page.getByRole('region', { name: 'Private Game' });
  await expect(card).toBeVisible();
  for (const width of [320, 360, 375, 390, 430, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await card.evaluate((element) => {
      const modes = element.parentElement!;
      const publicCard = modes.firstElementChild!;
      const heading = element.querySelector('h2')!;
      const description = element.querySelector('p')!;
      const [create, join] = element.querySelectorAll('button');
      const divider = element.querySelector('.console__divider')!;
      const label = element.querySelector('label[for="room-code"]')!;
      // The challenge deck picker appears only when the server offers more than one deck.
      const picker = element.querySelector('.deck-picker');
      const input = element.querySelector<HTMLInputElement>('#room-code')!;
      const rect = (node: Element) => node.getBoundingClientRect();
      const ordered = [heading, description, ...(picker ? [picker] : []), create!, divider, label, input, join!].map(rect);
      const privateBounds = rect(element);
      const publicBounds = rect(publicCard);
      const oneLine = (button: HTMLButtonElement) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        return new Set(Array.from(range.getClientRects(), (part) => Math.round(part.top))).size === 1;
      };
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        cardOverflow: element.scrollWidth - element.clientWidth,
        ordered: ordered.every((part, index) => index === 0 || part.top >= ordered[index - 1]!.bottom),
        stacked: privateBounds.top >= publicBounds.bottom,
        aligned: Math.abs(privateBounds.top - publicBounds.top) < 1,
        cardWidths: [privateBounds.width, publicBounds.width],
        formWidth: input.closest('form')!.clientWidth,
        controlWidths: [create!, input, join!].map((node) => rect(node).width),
        buttonHeights: [create!, join!].map((node) => rect(node).height),
        singleLine: oneLine(create!) && oneLine(join!),
      };
    });
    expect(dimensions.overflow, `page overflow at ${width}px`).toBeLessThanOrEqual(1);
    expect(dimensions.cardOverflow, `card overflow at ${width}px`).toBeLessThanOrEqual(1);
    expect(dimensions.ordered, `control overlap at ${width}px`).toBe(true);
    expect(dimensions.cardWidths[0], `card balance at ${width}px`).toBeCloseTo(dimensions.cardWidths[1]!, 0);
    expect(width < 500 ? dimensions.stacked : dimensions.aligned, `card layout at ${width}px`).toBe(true);
    expect(dimensions.controlWidths[1], `input width at ${width}px`).toBeCloseTo(dimensions.formWidth, 0);
    expect(dimensions.controlWidths[1], `input alignment at ${width}px`).toBeCloseTo(dimensions.controlWidths[0]!, 0);
    expect(dimensions.controlWidths[2], `join alignment at ${width}px`).toBeCloseTo(dimensions.controlWidths[0]!, 0);
    expect(dimensions.buttonHeights[1], `button heights at ${width}px`).toBeCloseTo(dimensions.buttonHeights[0]!, 0);
    expect(dimensions.singleLine, `label wrapping at ${width}px`).toBe(true);
  }
});
