import {test, expect} from '@playwright/test';

for (const width of [390, 1440]) {
  test(`video portfolio, excerpts and translation tab at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 844});
    await page.goto('./');
    await expect(page.locator('.project:visible')).toHaveCount(22);
    await expect(page.locator('.project .excerpt')).toHaveCount(4);
    await expect(page.locator('video')).not.toHaveAttribute('src');
    await page.locator('[data-group="documentary"]').click();
    await expect(page.locator('.project:visible')).toHaveCount(8);
    await page.goto('./#play-bell');
    await page.locator('#viewer .companion').click();
    await expect(page.locator('#viewer.portrait video')).toHaveAttribute('src','media/arch.mp4');
    await expect(page.locator('#credit')).toContainText('#SABOROSS');
    await page.locator('#viewer .companion').click();
    await expect(page.locator('#viewer video')).toHaveAttribute('src','media/bell.mp4');
    await page.keyboard.press('Escape');
    await page.goto('./#play-push');
    await expect(page.locator('#credit')).toContainText('CC BY-SA 3.0');
    await expect(page.locator('#viewer .companion')).toBeHidden();
    await page.keyboard.press('Escape');
    await page.goto('./#play-bind');
    await expect(page.locator('#viewer.portrait video')).toHaveAttribute('src','media/bind.mp4');
    await page.keyboard.press('Escape');
    await page.goto('./#play-b17');
    await expect(page.locator('#viewer a:visible')).toHaveAttribute('href', 'https://youtu.be/pTV-TeVUqjA');
    await page.keyboard.press('Escape');
    await page.goto('./#play-slice');
    await expect(page.locator('#viewer.portrait video')).toHaveAttribute('src', 'media/slice.mp4');
    await expect(page.locator('#viewer a[href*="youtu.be"]')).toBeHidden();
    await page.keyboard.press('Escape');
    await page.goto('./#play-tang');
    await expect(page.locator('#viewer .excerpt')).toHaveText('발췌본');
    await expect(page.locator('video')).toHaveAttribute('src', 'media/tang.mp4');
    await page.keyboard.press('Escape');
    await page.locator('[data-nav="detail"]').click();
    await expect(page).toHaveURL(/#detail$/);
    await expect(page.locator('#details-pane .service-note')).toBeVisible();
    await expect(page.locator('#details-pane .process')).toContainText('단건 첫 거래는 완성본 확인 후 결제합니다.');
    await expect(page.locator('#details-pane a[href$="/translation/"]')).toHaveCount(0);
    await expect(page.locator('.translation-links .button-primary')).toHaveAttribute('href', 'https://open.kakao.com/o/s4ocAs3i');
    await expect(page.locator('#details-pane .translation-stats')).toContainText('공개 사례 59건');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.locator('.mast [data-contact]').click();
    await expect(page.locator('#contact a[href*="open.kakao.com"]:visible')).toHaveAttribute('href', 'https://open.kakao.com/o/s4ocAs3i');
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
    await expect(page.locator('.project:visible')).toHaveCount(22);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('process samples follow the selected genre and preserve portfolio navigation',async ({page})=>{
  await page.goto('./#gaming');
  const panel = page.locator('.cf-process');
  await expect(panel.locator('video')).toHaveCount(0);
  for (const key of ['gaming','shorts','commercial','documentary','animation','film']) {
    await page.locator('[data-group="'+key+'"]').click();
    await page.locator('.cf-process > summary').click();
    await expect(panel.locator('video')).toHaveAttribute('src','media/process-'+key+'.mp4');
    await expect(panel.locator('.chapters button').first()).toBeVisible();
    if (key==='shorts') await expect(panel.locator('.source-note')).toContainText('#SABOROSS');
    await panel.locator('.results button').first().click();
    await expect(page.locator('#viewer')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveAttribute('open','');
    await expect(page).toHaveURL(new RegExp('#'+key+'$'));
    await page.locator('.cf-process > summary').click();
    await expect(panel.locator('video')).toHaveCount(0);
  }
  await page.locator('[data-group=video]').click();
  await page.locator('.cf-process > summary').click();
  await panel.locator('[data-study=animation]').click();
  await expect(panel.locator('video')).toHaveAttribute('src','media/process-animation.mp4');
});
