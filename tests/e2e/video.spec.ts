import {test, expect} from '@playwright/test';

for (const width of [390, 1440]) {
  test(`video portfolio, excerpts and translation tab at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 844});
    await page.goto('./');
    await expect(page.locator('.project:visible')).toHaveCount(16);
    await expect(page.locator('.project .excerpt')).toHaveCount(3);
    await expect(page.locator('video')).not.toHaveAttribute('src');
    await page.locator('[data-group="documentary"]').click();
    await expect(page.locator('.project:visible')).toHaveCount(6);
    await page.goto('./#play-tang');
    await expect(page.locator('#viewer .excerpt')).toHaveText('발췌본');
    await expect(page.locator('video')).toHaveAttribute('src', 'media/tang.mp4');
    await page.keyboard.press('Escape');
    await page.locator('[data-nav="detail"]').click();
    await page.locator('.mast [data-contact]').click();
    await expect(page.locator('#contact a[href*="open.kakao.com"]:visible')).toHaveAttribute('href', 'https://open.kakao.com/o/suADshri');
    await expect(page.locator('#contact [data-offer]')).not.toContainText('무료로 테스트 편집');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-work-id]:visible')).toHaveCount(12);
    await page.locator('[data-load-more]').click();
    await expect(page.locator('[data-work-id]:visible')).toHaveCount(24);
    await page.locator('[data-nav="video"]').click();
    await page.locator('.mast [data-contact]').click();
    await expect(page.locator('#contact a[href*="open.kakao.com"]:visible')).toHaveAttribute('href', 'https://open.kakao.com/o/s4ocAs3i');
    await expect(page.locator('#contact [data-offer]')).toContainText('무료로 테스트 편집');
    await page.keyboard.press('Escape');
    await expect(page.locator('.project:visible')).toHaveCount(16);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
