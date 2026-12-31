// @ts-nocheck -- browser assertions consume the strict generated JSON contract at runtime.
import AxeBuilder from '@axe-core/playwright';
import {expect, test} from '@playwright/test';

import works from '../../src/data/public-works.json' with {type: 'json'};

const INSTAGRAM_URL = 'https://www.instagram.com/beonyeok.ttukttak/';

const VIEWPORTS = [
  {name: '320x800', width: 320, height: 800},
  {name: '390x844', width: 390, height: 844},
  {name: '430x932', width: 430, height: 932},
  {name: '1440x900', width: 1440, height: 900},
];

const FEATURED_IDS = [
  'case-2026-0324-01',
  'case-2026-0713',
  'case-2026-0507-01',
  'case-2026-0621-04',
];

const featuredWorks = FEATURED_IDS.map((id) => works.find((work) => work.id === id));
if (featuredWorks.some((work) => !work)) throw new Error('Featured browser fixture is missing');

const sharedRoutes = [
  {kind: 'home', label: 'translation home', path: 'translation/', ctaCount: 2},
  {kind: 'hub', label: 'work hub', path: 'work/', ctaCount: 1},
  ...featuredWorks.map((work) => ({
    kind: 'detail',
    label: `featured ${work.slug}`,
    path: `work/${work.slug}/`,
    ctaCount: 1,
    work,
  })),
  {kind: 'not-found', label: '404', path: '404.html', ctaCount: 0},
];

const previewFor = (work) => work.mode === 'before-after'
  ? work.comparisonGroups[0].after[0]
  : work.completionGroups[0].after;

const detailImagesFor = (work) => work.mode === 'before-after'
  ? work.comparisonGroups.flatMap((group) => [...group.before, ...group.after])
  : work.completionGroups.map((group) => group.after);

const expectedAltSequence = (route) => {
  if (route.kind === 'home') return featuredWorks.map((work) => previewFor(work).alt);
  if (route.kind === 'hub') {
    return [...works]
      .sort((a, b) => b.order - a.order)
      .map((work) => previewFor(work).alt);
  }
  if (route.kind === 'detail') return detailImagesFor(route.work).map((image) => image.alt);
  return [];
};

const waitForStableLayout = async (page) => {
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
};

const assertNoOverflow = async (page) => {
  await expect.poll(
    () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    {message: 'document must not overflow the viewport horizontally'},
  ).toBe(true);
};

const assertLandmarksAndSkipLink = async (page) => {
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('body > header.site-header')).toHaveCount(1);
  await expect(page.locator('header.site-header nav[aria-label="주요 메뉴"]')).toHaveCount(1);
  await expect(page.locator('body > main#main-content')).toHaveCount(1);
  await expect(page.locator('body > footer.site-footer')).toHaveCount(1);
  await expect(page.getByRole('banner')).toHaveCount(1);
  await expect(page.getByRole('navigation', {name: '주요 메뉴'})).toHaveCount(1);
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('contentinfo')).toHaveCount(1);

  const skip = page.getByRole('link', {name: '본문으로 바로가기'});
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  const focusStyle = await skip.evaluate((element) => {
    const style = getComputedStyle(element);
    return {style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth)};
  });
  expect(focusStyle.style).not.toBe('none');
  expect(focusStyle.width).toBeGreaterThanOrEqual(3);
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main-content')).toBeFocused();
};

const assertMotionAndMediaContract = async (page) => {
  const state = await page.evaluate(() => {
    const positiveDuration = (value) => value.split(',').some((part) => {
      const duration = part.trim();
      if (duration.endsWith('ms')) return Number.parseFloat(duration) > 0;
      if (duration.endsWith('s')) return Number.parseFloat(duration) > 0;
      return false;
    });
    const animated = [...document.querySelectorAll('*')].filter((element) => {
      const style = getComputedStyle(element);
      return positiveDuration(style.animationDuration) || positiveDuration(style.transitionDuration);
    }).length;
    const autoplay = [...document.querySelectorAll('audio, video')]
      .filter((element) => element.autoplay || element.hasAttribute('autoplay')).length;
    return {
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      animated,
      autoplay,
    };
  });
  expect(state).toEqual({reduced: true, animated: 0, autoplay: 0});
};

const assertAxe = async (page) => {
  const results = await new AxeBuilder({page}).analyze();
  const seriousOrCritical = results.violations.filter(({impact}) => impact === 'serious' || impact === 'critical');
  const contrast = results.violations.filter(({id}) => id === 'color-contrast');
  expect(seriousOrCritical, JSON.stringify(seriousOrCritical, null, 2)).toEqual([]);
  expect(contrast, JSON.stringify(contrast, null, 2)).toEqual([]);
};

const assertCtas = async (page, expectedCount) => {
  const ctas = page.getByRole('link', {name: '인스타그램 작업 사례', exact: true});
  await expect(ctas).toHaveCount(expectedCount);
  for (let index = 0; index < expectedCount; index += 1) {
    const cta = ctas.nth(index);
    await expect(cta).toHaveAttribute('href', INSTAGRAM_URL);
    await expect(cta).toHaveAttribute('target', '_blank');
    await expect(cta).toHaveAttribute('rel', 'noopener noreferrer');
  }
};

const assertConversionUx = async (page, viewport, route) => {
  const sticky = page.locator('.mobile-instagram-cta');
  if (route.kind === 'not-found') {
    await expect(sticky).toHaveCount(0);
    return;
  }
  await expect(sticky).toHaveAttribute('href', 'https://open.kakao.com/o/s4ocAs3i');
  await expect(sticky).toHaveAttribute('target', '_blank');
  await expect(sticky).toHaveAttribute('rel', 'noopener noreferrer');
  if (viewport.width <= 580) {
    await expect(sticky).toBeVisible();
    await expect(sticky).toHaveCSS('position', 'fixed');
    expect(await page.locator('body').evaluate((body) => Number.parseFloat(getComputedStyle(body).paddingBottom))).toBeGreaterThan(70);
  } else {
    await expect(sticky).toBeHidden();
  }
};

const assertExactImageAlts = async (page, expected) => {
  const images = page.locator('img.work-image');
  await expect(images).toHaveCount(expected.length);
  expect(await images.evaluateAll((elements) => elements.map((image) => image.getAttribute('alt')))).toEqual(expected);
  await expect(page.locator('img.work-image[alt=""]')).toHaveCount(0);
};

const cardState = (page) => page.locator('[data-work-id]').evaluateAll((cards) => cards.map((card) => ({
  hidden: card.hidden,
  mode: card.dataset.mode,
  category: card.dataset.category,
})));

const assertVisibleCards = async (page, {count, mode, category}) => {
  const states = await cardState(page);
  const visible = states.filter(({hidden}) => !hidden);
  expect(visible).toHaveLength(count);
  if (mode) expect(visible.every((card) => card.mode === mode)).toBe(true);
  if (category) expect(visible.every((card) => card.category === category)).toBe(true);
};

const assertVisuallyHiddenResultCount = async (resultCount) => {
  const state = await resultCount.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      hasVisuallyHiddenClass: element.classList.contains('visually-hidden'),
      position: style.position,
      width: style.width,
      height: style.height,
      overflow: style.overflow,
      clip: style.clip,
    };
  });
  expect(state).toEqual({
    hasVisuallyHiddenClass: true,
    position: 'absolute',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    clip: 'rect(0px, 0px, 0px, 0px)',
  });
};

const assertFilterInteraction = async (page) => {
  const activeFilter = page.locator('[data-filter][aria-pressed="true"]');
  const resultCopy = page.locator('[data-result-copy]');
  const resultCount = page.locator('[data-result-count]');
  const loadMore = page.getByRole('button', {name: '더보기', exact: true});
  await expect(page.locator('[data-work-id]')).toHaveCount(59);
  await expect(resultCopy).toHaveText('작업 사례를 살펴보세요');
  await expect(resultCount).toHaveText('전체 조건: 작업 사례 59건');
  await assertVisuallyHiddenResultCount(resultCount);
  await assertVisibleCards(page, {count: 12});
  await expect(loadMore).toBeVisible();

  const localized = page.getByRole('button', {name: '한글 완성본', exact: true});
  await localized.focus();
  await page.keyboard.press('Enter');
  await expect(localized).toHaveAttribute('aria-pressed', 'true');
  await expect(activeFilter).toHaveCount(1);
  await expect(resultCopy).toHaveText('선택한 조건의 작업 사례입니다');
  await expect(resultCount).toHaveText('한글 완성본 조건: 작업 사례 31건');
  await assertVisuallyHiddenResultCount(resultCount);
  await assertVisibleCards(page, {count: 12, mode: 'localized-only'});
  await loadMore.click();
  await assertVisibleCards(page, {count: 24, mode: 'localized-only'});
  await loadMore.click();
  await assertVisibleCards(page, {count: 31, mode: 'localized-only'});
  await expect(loadMore).toBeHidden();

  const beforeAfter = page.getByRole('button', {name: 'BEFORE / AFTER', exact: true});
  await beforeAfter.focus();
  await page.keyboard.press('Space');
  await expect(beforeAfter).toHaveAttribute('aria-pressed', 'true');
  await expect(activeFilter).toHaveCount(1);
  await expect(resultCopy).toHaveText('선택한 조건의 작업 사례입니다');
  await expect(resultCount).toHaveText('BEFORE / AFTER 조건: 작업 사례 28건');
  await assertVisuallyHiddenResultCount(resultCount);
  await assertVisibleCards(page, {count: 12, mode: 'before-after'});
  await expect(loadMore).toBeVisible();

  await loadMore.focus();
  await page.keyboard.press('Enter');
  await assertVisibleCards(page, {count: 24, mode: 'before-after'});
  await expect(loadMore).toBeVisible();
  await page.keyboard.press('Space');
  await assertVisibleCards(page, {count: 28, mode: 'before-after'});
  await expect(loadMore).toBeHidden();

  const industrial = page.locator(
    '[data-filter][data-filter-type="category"][data-filter-value="산업·공구"]',
  );
  await expect(industrial).toHaveCount(1);
  await industrial.focus();
  await page.keyboard.press('Enter');
  await expect(industrial).toHaveAttribute('aria-pressed', 'true');
  await expect(activeFilter).toHaveCount(1);
  await expect(resultCopy).toHaveText('선택한 조건의 작업 사례입니다');
  await expect(resultCount).toHaveText('산업·공구 조건: 작업 사례 5건');
  await assertVisuallyHiddenResultCount(resultCount);
  await assertVisibleCards(page, {count: 5, category: '산업·공구'});
  await expect(loadMore).toBeHidden();

  const all = page.getByRole('button', {name: '전체', exact: true});
  await all.focus();
  await page.keyboard.press('Enter');
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(activeFilter).toHaveCount(1);
  await expect(resultCopy).toHaveText('작업 사례를 살펴보세요');
  await expect(resultCount).toHaveText('전체 조건: 작업 사례 59건');
  await assertVisuallyHiddenResultCount(resultCount);
  await assertVisibleCards(page, {count: 12});
  await expect(loadMore).toBeVisible();
};

test.beforeEach(async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
});

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} shared route matrix`, () => {
    test.use({viewport: {width: viewport.width, height: viewport.height}});

    for (const route of sharedRoutes) {
      test(`${route.label} passes accessibility, layout and interaction contracts`, async ({page}) => {
        await page.goto(route.path);
        await waitForStableLayout(page);
        await assertAxe(page);
        await assertLandmarksAndSkipLink(page);
        await assertNoOverflow(page);
        await assertMotionAndMediaContract(page);
        await assertCtas(page, route.ctaCount);
        await assertConversionUx(page, viewport, route);
        await assertExactImageAlts(page, expectedAltSequence(route));
        if (route.kind === 'hub') {
          await assertFilterInteraction(page);
          if (viewport.width === 390) {
            const filters = page.locator('.filters');
            expect(await filters.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
            await expect(page.locator('.work-card-body > p').first()).toBeHidden();
            await expect(page.locator('.work-card-body .text-link').first()).toHaveCSS('min-height', '44px');
          }
        }
      });
    }
  });
}

test.describe('390px complete detail contract', () => {
  test.use({viewport: {width: 390, height: 844}});

  for (const work of works) {
    test(`${work.id} preserves exact public topology`, async ({page}) => {
      await page.goto(`work/${work.slug}/`);
      await waitForStableLayout(page);
      await assertNoOverflow(page);
      await expect(page.locator('.detail-header .eyebrow')).toHaveText(work.category);
      await expect(page.locator('.detail-header .mode-badge')).toHaveText(
        work.mode === 'before-after' ? 'BEFORE / AFTER' : '한글 완성본',
      );

      const groups = work.mode === 'before-after' ? work.comparisonGroups : work.completionGroups;
      expect(await page.locator('[data-group-id]').evaluateAll((elements) => elements.map((element) => element.dataset.groupId)))
        .toEqual(groups.map(({groupId}) => groupId));

      if (work.mode === 'before-after') {
        const relationshipLabel = {direct: '직접 대응', partial: '부분 대응', composite: '합성 대응'};
        expect(await page.locator('.comparison-group').evaluateAll((elements) => elements.map((group) => ({
          heading: group.querySelector('.group-heading h2')?.textContent?.trim(),
          relationship: group.querySelector('.group-heading span')?.textContent?.trim(),
          roles: [...group.querySelectorAll('.image-block h3')].map((heading) => heading.textContent?.trim()),
        })))).toEqual(work.comparisonGroups.map((group, index) => ({
          heading: `비교 구간 ${index + 1}`,
          relationship: relationshipLabel[group.relationship],
          roles: ['BEFORE', 'AFTER'],
        })));
      } else {
        expect(await page.locator('.comparison-group .group-heading h2').allTextContents())
          .toEqual(work.completionGroups.map((_group, index) => `한글 완성본 ${index + 1}`));
        await expect(page.locator('.comparison-group .image-block h3')).toHaveCount(0);
      }

      await assertExactImageAlts(page, detailImagesFor(work).map((image) => image.alt));
    });
  }
});
