// @ts-nocheck -- this contract test inspects Astro's emitted static HTML.
import {createHash} from 'node:crypto';
import {readFile, readdir, rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

import {beforeAll, describe, expect, it} from 'vitest';

import {homeAvailability} from '../src/data/home-availability';
import works from '../src/data/public-works.json';

const repoRoot = resolve(import.meta.dirname, '..');
const distRoot = resolve(repoRoot, 'dist');
const base = '/beonyeok-ttukttak-portfolio/';
const instagram = 'https://www.instagram.com/beonyeok.ttukttak/';

let pages = new Map<string, string>();
let sitemap = '';

const collectHtml = async (root: string, relative = '') => {
  for (const entry of await readdir(resolve(root, relative), {withFileTypes: true})) {
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await collectHtml(root, child);
    else if (entry.name.endsWith('.html')) pages.set(child.replaceAll('\\', '/'), await readFile(resolve(root, child), 'utf8'));
  }
};

const attrs = (tag: string) => Object.fromEntries(
  [...tag.matchAll(/([:\w-]+)=(?:"([^"]*)"|'([^']*)')/g)].map((match) => [match[1], match[2] ?? match[3]]),
);

const escapeHtmlText = (value: string) => value.replace(/[&<>'"]/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  "'": '&#39;',
  '"': '&quot;',
})[character]!);

const sha256 = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex').toUpperCase();

const approvedCoralDeclarations = new Map([
  ['.brand-period|color', {token: '--coral', value: 'var(--coral)'}],
  ['.service-note|border-top', {token: '--coral', value: '4px solid var(--coral)'}],
  ['.price-value|color', {token: '--coral-ink', value: 'var(--coral-ink)'}],
  ['.metrics .metric-accent strong|color', {token: '--coral', value: 'var(--coral)'}],
]);

const normalizeCoralValue = (value: string) => value
  .replace(/\s+/g, ' ')
  .replace(/var\(\s*(--coral(?:-ink)?)\s*\)/g, 'var($1)');

const coralScopeViolations = (css: string): string[] => {
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const approvedCounts = new Map([...approvedCoralDeclarations.keys()].map((key) => [key, 0]));
  const violations = rules.flatMap(([, rawSelector, body]) => {
    const selector = rawSelector.trim().replace(/\s+/g, ' ');
    return body.split(';').flatMap((rawDeclaration) => {
      const [property, ...valueParts] = rawDeclaration.split(':');
      const value = valueParts.join(':').trim();
      if (!property || !value) return [];

      const declarationViolations: string[] = [];
      const normalizedProperty = property.trim().toLowerCase();
      const normalizedValue = normalizeCoralValue(value);
      const approved = approvedCoralDeclarations.get(`${selector}|${normalizedProperty}`);
      for (const token of value.matchAll(/var\(\s*(--coral(?:-ink)?)\s*\)/g)) {
        if (approved?.token === token[1] && approved.value === normalizedValue) {
          const key = `${selector}|${normalizedProperty}`;
          approvedCounts.set(key, approvedCounts.get(key)! + 1);
        } else if ([...approvedCoralDeclarations.keys()].some((key) => key.startsWith(`${selector}|`))) {
          declarationViolations.push(`${selector} must not consume ${token[1]} from ${normalizedProperty}`);
        } else {
          declarationViolations.push(`${selector} must not consume ${token[1]}`);
        }
      }
      for (const rawColor of value.matchAll(/#(?:FF5B3F|B83422)/gi)) {
        const expectedProperty = rawColor[0].toUpperCase() === '#FF5B3F' ? '--coral' : '--coral-ink';
        if (selector !== ':root' || normalizedProperty !== expectedProperty || value.toUpperCase() !== rawColor[0].toUpperCase()) {
          declarationViolations.push(`${selector} must not use raw ${rawColor[0].toUpperCase()}`);
        }
      }
      return declarationViolations;
    });
  });
  for (const [key, count] of approvedCounts) {
    if (count !== 1) {
      const [selector, property] = key.split('|');
      const {token} = approvedCoralDeclarations.get(key)!;
      violations.push(`${selector} ${property} must declare ${token} exactly once`);
    }
  }
  return violations;
};

beforeAll(async () => {
  await rm(distRoot, {recursive: true, force: true});
  const build = spawnSync(process.execPath, [resolve(repoRoot, 'node_modules/astro/bin/astro.mjs'), 'build'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  expect(build.status, `${build.stdout}\n${build.stderr}`).toBe(0);
  await collectHtml(distRoot);
  sitemap = await readFile(resolve(distRoot, 'sitemap.xml'), 'utf8');
});

describe('static route and semantic contract', () => {
  it('emits home, hub, 59 exact details and one 404', () => {
    const expected = new Set([
      'index.html',
      'translation/index.html',
      'work/index.html',
      '404.html',
      ...works.map(({slug}) => `work/${slug}/index.html`),
    ]);
    expect(pages.size).toBe(63);
    expect(new Set(pages.keys())).toEqual(expected);
    expect(works.filter(({mode}) => mode === 'before-after')).toHaveLength(28);
    expect(works.filter(({mode}) => mode === 'localized-only')).toHaveLength(31);
  });

  it('uses one h1 and the shared landmark/skip-link structure on every page', () => {
    for (const [path, html] of pages) {
      expect(html.match(/<h1(?:\s|>)/g), path).toHaveLength(1);
      for (const landmark of ['header', 'nav', 'main', 'footer']) {
        expect(html, `${path}: ${landmark}`).toMatch(new RegExp(`<${landmark}(?:\\s|>)`));
      }
      expect(html, path).toContain('href="#main-content"');
      expect(html, path).toContain('id="main-content"');
    }
  });

  it('renders approved public-facing service copy and rejects unsupported claims', () => {
    const home = pages.get('translation/index.html')!;
    for (const copy of [
      '중국 상세페이지, 한국에서 바로 쓸 수 있게.',
      '작업 사례 보기',
      '카카오톡으로 문의',
      '인스타그램 작업 사례',
      '스마트스토어·쿠팡 셀러용 상세페이지',
      '타오바오·1688 상세페이지를 번역해 드립니다.',
      '상품 링크와 번역할 언어, 수량을 보내주세요',
      '단건 첫 거래는 완성본 확인 후 결제합니다.',
      '월 5건과 20건은 선결제 후 작업을 시작합니다.',
    ]) expect(home).toContain(copy);
    const all = [...pages.values()].join('\n');
    for (const forbidden of ['번역할 상품 링크', '최저가', '매출 상승', '전환율', '고객 수', '누적 주문']) {
      expect(all).not.toContain(forbidden);
    }
    const availabilityStart = `<section class="metrics-band" aria-label="${homeAvailability.ariaLabel}">`;
    const availabilityStartIndex = home.indexOf(availabilityStart);
    expect(availabilityStartIndex).toBeGreaterThan(-1);
    const availabilityEndIndex = home.indexOf('</section>', availabilityStartIndex);
    expect(availabilityEndIndex).toBeGreaterThan(availabilityStartIndex);
    const availability = home.slice(availabilityStartIndex, availabilityEndIndex + '</section>'.length);
    const emphasizedItems = homeAvailability.items.filter(({emphasized}) => emphasized);
    expect(availability.match(/class="metric-accent"/g) ?? []).toHaveLength(emphasizedItems.length);
    let itemCursor = -1;
    for (const item of homeAvailability.items) {
      const classAttribute = item.emphasized ? ' class="metric-accent"' : '';
      const expectedCell = `<div${classAttribute}><strong>${escapeHtmlText(item.value)}</strong><span>${escapeHtmlText(item.label)}</span></div>`;
      const nextItem = availability.indexOf(expectedCell);
      expect(nextItem, item.value).toBeGreaterThan(itemCursor);
      itemCursor = nextItem;
    }
    for (const removed of [
      '20,000px까지',
      '20,000px 초과',
      '20,000px 이내 9,900~15,000원',
      '이번 주 순차 작업 일정',
      '상품 링크와 원하는 작업 범위를 보내주세요',
      '정리 후 작업 여부',
      '원본·번역 연결 가능',
      '최근 완성본 여부',
    ]) expect(home).not.toContain(removed);
  });
});

describe('translation rates', () => {
  for (const path of ['index.html', 'translation/index.html']) {
    it(`shows translation directions and the inquiry note on ${path}`, () => {
      const content = pages.get(path)!.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      for (const direction of ['중국어 → 한국어', '중국어 → 일본어', '일본어 → 한국어', '한국어 → 일본어']) {
        expect(content).toContain(direction);
      }
      expect(content).toContain('한·중·일·영 외 언어는 개별 문의해 주세요.');
    });

    it(`shows each monthly prepayment and the fixed single price on ${path}`, () => {
      const html = pages.get(path)!;
      const panel = html.match(/<aside class="service-note"[^>]*>([\s\S]*?)<\/aside>/)?.[1] ?? '';
      const rows = [...panel.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(([, row]) =>
        row.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
      expect(rows).toEqual([
        '월 20건 선결제 100,000원 건당 5,000원',
        '월 5건 선결제 50,000원 건당 10,000원',
        '단건 15,000원 고정',
      ]);
    });
  }
});

describe('navigation, ordering and progressive interaction', () => {
  it('renders featured cards in exact order and the hub in descending order', () => {
    const featuredIds = ['case-2026-0324-01', 'case-2026-0713', 'case-2026-0507-01', 'case-2026-0621-04'];
    const home = pages.get('translation/index.html')!;
    const homeIds = [...home.matchAll(/data-work-id="([^"]+)"/g)].map((match) => match[1]);
    expect(homeIds).toEqual(featuredIds);
    const hub = pages.get('work/index.html')!;
    const hubIds = [...hub.matchAll(/data-work-id="([^"]+)"/g)].map((match) => match[1]);
    expect(hubIds).toEqual([...works].sort((a, b) => b.order - a.order).map(({id}) => id));
    expect(hub).not.toMatch(/<article[^>]*\shidden(?:\s|>)/);
  });

  it('server-renders all 59 cards and enhances with native filters and 12-card batches', () => {
    const hub = pages.get('work/index.html')!;
    expect(hub.match(/data-work-id=/g)).toHaveLength(59);
    for (const page of [hub, pages.get('translation/index.html')!, pages.get('index.html')!]) {
      expect(page).toContain('총 번역 <b>100+</b>건');
      expect(page).toContain('공개 사례 59건');
    }
    expect(hub).toContain('<p class="result-copy" data-result-copy>작업 사례를 살펴보세요</p>');
    expect(hub).not.toContain('작업 사례를 살펴보세요.');
    expect(hub).not.toContain('선택한 조건의 작업 사례입니다.');
    expect(hub).not.toContain('59개 작업 사례');
    expect(hub).toContain('data-result-copy');
    const resultCountTag = hub.match(/<[^>]*data-result-count[^>]*>/)?.[0];
    expect(resultCountTag).toMatch(/class="[^"]*\bvisually-hidden\b[^"]*"/);
    expect(resultCountTag).toMatch(/aria-live="polite"/);
    const seoDescription = hub.match(/<meta name="description" content="([^"]+)">/)?.[1];
    expect(seoDescription).toBe('중국 상세페이지의 BEFORE / AFTER와 한글 완성본 작업 사례를 제품군별로 살펴보세요.');
    expect(seoDescription).not.toMatch(/\d+\s*개/);
    expect(seoDescription).not.toContain('59개 작업 사례');
    const buttonLabels = [...hub.matchAll(/<button[^>]*data-filter[^>]*>([^<]+)<\/button>/g)].map((match) => match[1].trim());
    expect(buttonLabels).toEqual([
      '전체', 'BEFORE / AFTER', '한글 완성본',
      '산업·공구', '가구·인테리어', '주방·가전', '운동·헬스', '아웃도어', '모빌리티', '뷰티·리빙',
    ]);
    expect(hub.match(/aria-pressed=/g)?.length).toBeGreaterThanOrEqual(10);
    expect(hub).toContain('aria-live="polite"');
    expect(hub).toContain('data-load-more');
    expect(hub).toMatch(/PAGE_SIZE\s*=\s*12/);
    expect(hub).toMatch(/visibleLimit\s*\+=\s*PAGE_SIZE/);
    expect(hub).toMatch(/visibleLimit\s*=\s*PAGE_SIZE/);
    expect(hub).toMatch(/card\.hidden\s*=/);
    expect(hub).not.toMatch(/addEventListener\(["']keydown["']/);
  });

  it('uses base-aware internal URLs exactly once and leaves Instagram external', () => {
    for (const [path, html] of pages) {
      const localUrls = [...html.matchAll(/(?:href|src)="(\/[^"#]*)"/g)].map((match) => match[1]);
      for (const url of localUrls) {
        expect(url, `${path}: ${url}`).toMatch(/^\/beonyeok-ttukttak-portfolio\//);
        expect(url.match(/beonyeok-ttukttak-portfolio/g), `${path}: ${url}`).toHaveLength(1);
      }
    }
    const all = [...pages.values()].join('\n');
    const instagramLinks = [...all.matchAll(/<a[^>]+href="https:\/\/www\.instagram\.com\/[^"?]+\/"[^>]*>/g)].map((match) => match[0]);
    expect(instagramLinks.length).toBeGreaterThan(0);
    for (const link of instagramLinks) {
      expect(link).toContain(`href="${instagram}"`);
      expect(link).toContain('target="_blank"');
      expect(link).toContain('rel="noopener noreferrer"');
      expect(attrs(link)['aria-label']).toBe('인스타그램 작업 사례');
    }
  });

  it('renders one mobile Kakao conversion CTA on every CTA-bearing route', () => {
    for (const path of ['index.html', 'translation/index.html', 'work/index.html', ...works.map(({slug}) => `work/${slug}/index.html`)]) {
      const html = pages.get(path)!;
      expect(html.match(/class="mobile-instagram-cta"/g), path).toHaveLength(1);
      const kakaoLinks = [...html.matchAll(/href="(https:\/\/open\.kakao\.com\/[^"]+)"/g)].map(([, url]) => url);
      expect(new Set(kakaoLinks), path).toEqual(new Set(['https://open.kakao.com/o/s4ocAs3i']));
      expect(html, path).toContain('aria-label="카카오톡으로 문의"');
    }
    expect(pages.get('404.html')).not.toContain('mobile-instagram-cta');
  });

  it('provides a click-only, keyboard-accessible handle copy control with status feedback', () => {
    const all = [...pages.values()].join('\n');
    expect(all).toContain('@beonyeok.ttukttak');
    expect(all).toMatch(/<button[^>]*data-copy-handle[^>]*>/);
    expect(all).toMatch(/data-copy-status[^>]*aria-live="polite"/);
    const listener = all.indexOf("addEventListener('click'");
    const clipboard = all.indexOf('clipboard.writeText');
    expect(listener).toBeGreaterThan(-1);
    expect(clipboard).toBeGreaterThan(listener);
    expect(all).toContain('복사했습니다');
    expect(all).toContain('복사하지 못했습니다');
  });
});

describe('work imagery and relationship rendering', () => {
  it('renders ordered comparison/completion groups and exact relationship labels', () => {
    for (const work of works) {
      const html = pages.get(`work/${work.slug}/index.html`)!;
      if (work.mode === 'before-after') {
        let cursor = -1;
        for (const group of work.comparisonGroups) {
          const next = html.indexOf(`data-group-id="${group.groupId}"`);
          expect(next, work.slug).toBeGreaterThan(cursor);
          cursor = next;
          expect(html).toContain({direct: '직접 대응', partial: '부분 대응', composite: '합성 대응'}[group.relationship]);
          expect(html.slice(next)).toMatch(/BEFORE[\s\S]*AFTER/);
        }
      } else {
        for (const group of work.completionGroups) {
          expect(html).toContain(`data-group-id="${group.groupId}"`);
        }
        expect(html).toContain('한글 완성본');
      }
    }
    const all = [...pages.values()].join('\n').toLowerCase();
    expect(pages.get('index.html')).toContain('<video controls');
    expect(pages.get('index.html')).toContain('preload="none"');
    expect(all.match(/<video\b/g)).toHaveLength(1);
    for (const forbidden of ['crossfade', 'split-wipe', 'autoplay']) expect(all).not.toContain(forbidden);
  });

  it('uses only actual ascending sources, the largest intrinsic source, and safe largest-image links', () => {
    for (const work of works) {
      const html = pages.get(`work/${work.slug}/index.html`)!;
      const images = work.mode === 'before-after'
        ? work.comparisonGroups.flatMap((group) => [...group.before, ...group.after])
        : work.completionGroups.map((group) => group.after);
      for (const image of images) {
        const sorted = [...image.sources].sort((a, b) => a.width - b.width);
        const largest = sorted.at(-1)!;
        const expectedSrc = `${base}${largest.src}`;
        const imgTag = [...html.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]).find((tag) => attrs(tag).alt === image.alt);
        expect(imgTag, `${work.slug}: ${image.assetId}`).toBeDefined();
        const parsed = attrs(imgTag!);
        expect(parsed.src).toBe(expectedSrc);
        expect(Number(parsed.width)).toBe(largest.width);
        expect(Number(parsed.height)).toBe(largest.height);
        expect(parsed.srcset).toBe(sorted.map(({src, width}) => `${base}${src} ${width}w`).join(', '));
        expect(Number(parsed.width)).not.toBeGreaterThan(largest.width);
        const imageLink = [...html.matchAll(/<a\b[^>]*>/g)]
          .map((match) => match[0])
          .find((tag) => {
            const parsedLink = attrs(tag);
            return parsedLink.href === expectedSrc && parsedLink.class?.split(/\s+/).includes('image-link');
          });
        expect(imageLink, `${work.slug}: ${image.assetId} enlarged-image link`).toBeDefined();
        expect(attrs(imageLink!)['aria-label']).toBe(`${image.alt} 이미지 크게 보기`);
      }
      expect(html).not.toContain('aria-label="이미지 크게 보기"');
    }
  });

  it('keeps Korean headings and service-note values together with an overflow fallback', async () => {
    const css = await readFile(resolve(repoRoot, 'src/styles/global.css'), 'utf8');
    const rule = css.match(/h1,\s*h2,\s*h3,\s*\.service-note li strong\s*\{([^}]*)\}/)?.[1];
    expect(rule).toBeDefined();
    expect(rule).toMatch(/word-break:\s*keep-all\s*;/);
    expect(rule).toMatch(/overflow-wrap:\s*anywhere\s*;/);
  });

  it('uses coral only for the intended brand accents and price emphasis', async () => {
    const css = await readFile(resolve(repoRoot, 'src/styles/global.css'), 'utf8');
    expect(css).toContain('--coral: #FF5B3F;');
    expect(css).toContain('--coral-ink: #B83422;');
    expect(css).toMatch(/\.price-value\s*\{[^}]*color:\s*var\(--coral-ink\)/s);
    expect(css).toMatch(/\.brand-period\s*\{[^}]*color:\s*var\(--coral\)/s);
    expect(css).toMatch(/\.service-note\s*\{[^}]*border-top:\s*4px solid var\(--coral\)/s);
    expect(css).toMatch(/\.metrics \.metric-accent strong\s*\{[^}]*color:\s*var\(--coral\)/s);
    expect(coralScopeViolations(css)).toEqual([]);
  });

  it('rejects coral leaks outside the approved declarations', () => {
    const violations = coralScopeViolations(`
      :root { --coral: #FF5B3F; --coral-ink: #B83422; }
      .brand-period { color: var(--coral); color: var(--coral); }
      .service-note { border-top: 4px solid var(--coral); color: var(--coral); }
      .price-value { color: var(--coral-ink); background: var(--coral-ink); }
      .metrics .metric-accent strong { color: var(--coral); }
      body { color: var(--coral); }
      .eyebrow { color: var( --coral ); }
      .mobile-instagram-cta { background: var(--coral-ink); }
      .filters { border-color: #FF5B3F; }
      .metrics-band { background: #B83422; }
    `);
    expect(violations).toEqual([
      '.service-note must not consume --coral from color',
      '.price-value must not consume --coral-ink from background',
      'body must not consume --coral',
      '.eyebrow must not consume --coral',
      '.mobile-instagram-cta must not consume --coral-ink',
      '.filters must not use raw #FF5B3F',
      '.metrics-band must not use raw #B83422',
      '.brand-period color must declare --coral exactly once',
    ]);
  });

  it('accepts whitespace-only formatting differences in approved coral declarations', () => {
    expect(coralScopeViolations(`
      :root { --coral: #FF5B3F; --coral-ink: #B83422; }
      .brand-period { color: var( --coral ); }
      .service-note { border-top: 4px   solid var( --coral ); }
      .price-value { color: var( --coral-ink ); }
      .metrics .metric-accent strong { color: var( --coral ); }
    `)).toEqual([]);
  });

  it('keeps the home hierarchy compact and the profile accent restrained', async () => {
    const css = await readFile(resolve(repoRoot, 'src/styles/global.css'), 'utf8');
    expect(css).toContain('--profile-accent: #5968A8;');
    expect(css).toContain('--profile-accent-strong: #394778;');
    expect(css).toMatch(/h1\s*\{[^}]*font-size:\s*clamp\(2\.25rem,\s*5vw,\s*4\.25rem\)/s);
    expect(css).toMatch(/\.metrics strong\s*\{[^}]*font-size:\s*clamp\(1\.625rem,\s*3vw,\s*2rem\)/s);
    expect(css).toMatch(/@media \(max-width:\s*580px\)[\s\S]*?h1\s*\{[^}]*font-size:\s*clamp\(2\.125rem,\s*10vw,\s*2\.375rem\)/s);
    expect(css).toMatch(/@media \(max-width:\s*580px\)[\s\S]*?\.metrics strong\s*\{[^}]*font-size:\s*clamp\(1\.25rem,\s*6vw,\s*1\.5rem\)/s);
  });
});

describe('SEO, 404 and public support contracts', () => {
  it('uses the same Detailer identity in the header and footer', () => {
    const html = pages.get('index.html')!;
    expect(html.match(/aria-label="디테일러 영상 포트폴리오 홈"/g)).toHaveLength(2);
    expect(html.match(/>DETAILER<\/a>/g)).toHaveLength(2);
    expect(html).toContain('© 2026 DETAILER');
  });

  it('emits deterministic canonical/OG/Twitter metadata with the accepted og:image', () => {
    const expectedTitles = new Map([
      ['index.html', 'DETAILER | 디테일러 영상 편집 · 상세페이지 포트폴리오'],
      ['translation/index.html', '번역뚝딱 | 중국 상세페이지 번역'],
      ['work/index.html', '작업 사례 | 번역뚝딱'],
      ['404.html', '페이지를 찾을 수 없습니다 | 번역뚝딱'],
      ...works.map(({slug, title}) => [`work/${slug}/index.html`, `${title} | 번역뚝딱`]),
    ]);
    for (const [path, html] of pages) {
      expect(html).toContain(`<title>${expectedTitles.get(path)}</title>`);
      expect(html).toMatch(/<meta name="description" content="[^"]+">/);
      expect(html).toMatch(/<link rel="canonical" href="https:\/\/ghfkddl4818\.github\.io\/beonyeok-ttukttak-portfolio\/[^"]*">/);
      for (const property of ['og:title', 'og:description', 'og:url']) expect(html).toContain(`property="${property}"`);
      expect(html).toContain('name="twitter:card" content="summary_large_image"');
      if (path === 'index.html') expect(html).toContain('property="og:image" content="https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/media/share.webp"');
      else expect(html.match(/<meta property="og:image" content="https:\/\/ghfkddl4818\.github\.io\/beonyeok-ttukttak-portfolio\/og\.png">/g), path).toHaveLength(1);
    }
    expect(pages.get('404.html')).toContain('name="robots" content="noindex"');
  });

  it('renders base-aware 404 recovery links', () => {
    const notFound = pages.get('404.html')!;
    expect(notFound).toContain(`<a href="${base}">홈으로</a>`);
    expect(notFound).toContain(`<a href="${base}work/">작업 사례 보기</a>`);
  });

  it('emits the exact 62-entry sitemap at sitemap.xml without a trailing slash endpoint', () => {
    const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(locations).toHaveLength(62);
    expect(locations).toEqual([
      'https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/',
      'https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/translation/',
      'https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/work/',
      ...works.map(({slug}) => `https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/work/${slug}/`),
    ]);
    expect(sitemap).not.toContain('404');
  });

  it('has exact support bytes and no unreferenced public files', async () => {
    const expected = {
      'public/fonts/WantedSansVariable.woff2': '4259E7E9A172E634C2CB419D793B84148990316341E910443E5D10965B2C8F16',
      'public/fonts/WantedSans-OFL.txt': 'ED7F0782830714D3C05EF2076A98694EE5D53D931FF5C1779FD1A6C7587F0A88',
      'public/robots.txt': '0A84873938B8FEB1AEFAEAB446B95DF07507C3E22A7B153DD3E7CE08226ACCF4',
      'public/og.png': 'BA2F6A84E568A8EC95DEFEB8F9CCFD5D2B4C823DC6604EACB3B999FCD3EF029E',
    };
    for (const [path, digest] of Object.entries(expected)) {
      expect(sha256(await readFile(resolve(repoRoot, path))), path).toBe(digest);
    }
    const license = await readFile(resolve(repoRoot, 'public/fonts/WantedSans-OFL.txt'), 'utf8');
    expect(license.startsWith('Copyright 2024 The Wanted Sans Project Authors')).toBe(true);
    expect(license).toContain('SIL OPEN FONT LICENSE Version 1.1');
    const verify = spawnSync(process.execPath, [resolve(repoRoot, 'scripts/verify-public-content.mjs')], {cwd: repoRoot, encoding: 'utf8'});
    expect(verify.status, `${verify.stdout}\n${verify.stderr}`).toBe(0);
  }, 30_000);
});
