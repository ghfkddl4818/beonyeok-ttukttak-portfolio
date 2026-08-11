# Portfolio Conversion UX Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 인스타그램에서 유입된 모바일 방문자가 정확한 가격과 문의 방법을 이해하고 실제 작업 사례를 확인한 뒤 Instagram DM으로 빠르게 이동할 수 있게 한다.

**Architecture:** Astro의 기존 정적 렌더 구조와 38개 작업 카탈로그를 보존한다. 운영 문구는 홈 데이터와 공통 CTA에 집중하고, 작업 허브는 공개 숫자 대신 별도 시각 안내와 스크린리더 상태를 제공하며, 모바일 전환 UX는 공통 CTA 마크업과 CSS 미디어 쿼리로 구현한다.

**Tech Stack:** Astro 7.1.3, TypeScript 6.0.3, Vanilla JavaScript/CSS, Vitest 4.1.10, Playwright 1.61.1, axe-core, GitHub Pages

## Global Constraints

- 가격은 `20,000px까지 1만 원`, `20,000px 초과 1.5만 원`으로 정확히 표시한다.
- 고객에게 `상품 링크 + 원하는 결과 언어`만 먼저 요청한다.
- 첫 거래는 완성본 확인 후 결제한다.
- 접수 안내는 `현재 접수 중 / 링크 + 결과 언어 / 당일 안내`의 상시 문구이며 날짜·잔여 수량을 사용하지 않는다.
- 공개 화면과 SEO 설명에서 `38개 작업 사례`를 제거하되 카탈로그 38개와 상세 경로 38개는 보존한다.
- 기존 작업 이미지와 `src/data/public-works.json`은 수정하지 않는다.
- 모바일 고정 CTA는 폭 580px 이하에서만 보이고 Instagram 프로필을 새 탭으로 연다.
- 필터의 `aria-pressed`, 키보드 조작, 12개 단위 더보기와 비 JavaScript 기본 콘텐츠를 보존한다.
- 320px, 390px, 430px, 1440px에서 문서 전체 가로 스크롤과 심각한 접근성 오류가 없어야 한다.
- GitHub Pages base path, canonical URL, sitemap, 공개 보안 계약을 변경하지 않는다.

---

## File Map

- `src/data/home-availability.ts`: 유지보수 없는 접수 안내 세 항목의 단일 데이터 소스
- `src/pages/index.astro`: 홈 히어로, 가격 구간, 진행 절차 렌더링
- `src/components/InstagramCta.astro`: 공통 문의 카피, 계정명 복사, 모바일 고정 CTA
- `src/pages/work/index.astro`: 작업 필터와 공개·스크린리더 결과 안내
- `src/components/WorkCard.astro`: 기존 카드 시맨틱 구조 보존, CSS가 사용할 클래스 제공
- `src/styles/global.css`: 코랄 토큰, 가격 강조, 모바일 필터·카드·고정 CTA
- `tests/config.test.ts`: 접수 안내 데이터 계약
- `tests/content-rendering.test.ts`: 확정 카피, 공개 숫자 제거, 정적 렌더 계약
- `tests/e2e/accessibility.spec.ts`: 모바일/데스크톱 전환 UX, 필터, 접근성, 오버플로 계약

---

### Task 1: 가격·문의·접수 안내 카피 통일

**Files:**
- Modify: `tests/config.test.ts:6-17`
- Modify: `tests/content-rendering.test.ts:75-118`
- Modify: `src/data/home-availability.ts:1-9`
- Modify: `src/pages/index.astro:28-79`
- Modify: `src/components/InstagramCta.astro:1-20`

**Interfaces:**
- Consumes: 기존 `homeAvailability` 객체의 `{ariaLabel, items[]}` 구조
- Produces: `ariaLabel: '작업 문의 안내'`와 세 개의 `{value, label, emphasized}` 항목
- Produces: 모든 페이지가 공유하는 확정 Instagram 문의 문구

- [ ] **Step 1: 접수 안내 데이터의 실패 테스트 작성**

`tests/config.test.ts`의 기대값을 다음과 같이 바꾼다.

```ts
expect(homeAvailability.ariaLabel).toBe('작업 문의 안내');
expect(homeAvailability.items).toEqual([
  {value: '현재 접수 중', label: '상세페이지 번역 의뢰', emphasized: false},
  {value: '링크 + 결과 언어', label: 'DM으로 보내주세요', emphasized: true},
  {value: '당일 안내', label: '확인 후 금액·일정 안내', emphasized: false},
]);
```

- [ ] **Step 2: 공개 카피의 실패 테스트 작성**

`tests/content-rendering.test.ts`의 승인 카피 배열을 다음 핵심 문자열로 교체하고 이전 문구를 금지한다.

```ts
for (const copy of [
  '이미 완성된 상세페이지 디자인은 살리고, 한국 판매에 맞는 번역과 카피로 바꿉니다.',
  '20,000px까지',
  '1만 원',
  '20,000px 초과',
  '1.5만 원',
  '당일~익일',
  '첫 거래 · 완성본 확인 후 결제',
  '상품 링크와 원하는 결과 언어를 보내주세요.',
  '페이지 길이를 확인한 뒤 금액과 일정을 안내합니다.',
  '완성본을 확인한 뒤 첫 거래 비용을 결제합니다.',
  '상품 링크와 결과 언어를 DM으로 보내주세요',
]) expect(home).toContain(copy);

for (const removed of [
  '20,000px 이내 9,900~15,000원',
  '이번 주 남은 작업 일정',
  '상품 링크와 원하는 작업 범위를 보내주세요.',
]) expect(home).not.toContain(removed);
```

- [ ] **Step 3: 실패 확인**

Run: `npm test -- tests/config.test.ts tests/content-rendering.test.ts`

Expected: 기존 접수 안내, 가격, 진행 절차 문구 때문에 FAIL.

- [ ] **Step 4: 접수 안내 데이터 구현**

`src/data/home-availability.ts`를 다음 구조로 바꾼다.

```ts
export const homeAvailability = {
  ariaLabel: '작업 문의 안내',
  items: [
    {value: '현재 접수 중', label: '상세페이지 번역 의뢰', emphasized: false},
    {value: '링크 + 결과 언어', label: 'DM으로 보내주세요', emphasized: true},
    {value: '당일 안내', label: '확인 후 금액·일정 안내', emphasized: false},
  ],
} as const;
```

- [ ] **Step 5: 홈 가격과 진행 절차 구현**

`src/pages/index.astro`의 히어로 설명과 서비스 카드, 절차를 다음 의미로 교체한다.

```astro
<p class="hero-lead">이미 완성된 상세페이지 디자인은 살리고, 한국 판매에 맞는 번역과 카피로 바꿉니다.</p>

<li><span>20,000px까지</span><strong class="price-value">1만 원</strong></li>
<li><span>20,000px 초과</span><strong class="price-value">1.5만 원</strong></li>
<li><span>작업 일정</span><strong>당일~익일</strong></li>
<li><span>결제 안내</span><strong>첫 거래 · 완성본 확인 후 결제</strong></li>

<li><strong>01</strong><span>상품 링크와 원하는 결과 언어를 보내주세요.</span></li>
<li><strong>02</strong><span>페이지 길이를 확인한 뒤 금액과 일정을 안내합니다.</span></li>
<li><strong>03</strong><span>완성본을 확인한 뒤 첫 거래 비용을 결제합니다.</span></li>
```

- [ ] **Step 6: 공통 문의 CTA 구현**

`src/components/InstagramCta.astro`의 제목과 설명을 바꾼다.

```astro
<h2 id="instagram-cta-title">상품 링크와 결과 언어를 DM으로 보내주세요</h2>
<p>페이지를 확인한 뒤 금액과 일정을 안내드립니다. 첫 거래는 완성본 확인 후 결제합니다.</p>
```

- [ ] **Step 7: 카피 테스트 통과 확인**

Run: `npm test -- tests/config.test.ts tests/content-rendering.test.ts`

Expected: PASS.

- [ ] **Step 8: 커밋**

```bash
git add src/data/home-availability.ts src/pages/index.astro src/components/InstagramCta.astro tests/config.test.ts tests/content-rendering.test.ts
git commit -m "feat: align portfolio pricing and inquiry copy"
```

---

### Task 2: 작업 사례 숫자 노출 제거와 필터 피드백 분리

**Files:**
- Modify: `tests/content-rendering.test.ts:130-148`
- Modify: `tests/e2e/accessibility.spec.ts:160-204`
- Modify: `src/pages/work/index.astro:8-81`
- Modify: `src/styles/global.css:112`

**Interfaces:**
- Consumes: `[data-filter]`, `[data-work-id]`, 12개 단위 `visibleLimit`
- Produces: 공개 안내 `[data-result-copy]`
- Produces: 스크린리더 전용 상태 `[data-result-count][aria-live="polite"]`

- [ ] **Step 1: 정적 렌더 실패 테스트 작성**

`tests/content-rendering.test.ts`에서 카탈로그 38개 계약은 유지하고 공개 고정 문구 제거를 검증한다.

```ts
expect(hub.match(/data-work-id=/g)).toHaveLength(38);
expect(hub).toContain('작업 사례를 살펴보세요');
expect(hub).not.toContain('38개 작업 사례');
expect(hub).toContain('data-result-copy');
expect(hub).toMatch(/data-result-count[^>]*aria-live="polite"/);
```

- [ ] **Step 2: 필터 브라우저 실패 테스트 작성**

`tests/e2e/accessibility.spec.ts`의 결과 검증을 공개 문구와 보조 상태로 분리한다.

```ts
const resultCopy = page.locator('[data-result-copy]');
const resultCount = page.locator('[data-result-count]');

await expect(resultCopy).toHaveText('작업 사례를 살펴보세요');
await expect(resultCount).toHaveText('전체 조건: 작업 사례 38건');

await localized.click();
await expect(resultCopy).toHaveText('선택한 조건의 작업 사례입니다');
await expect(resultCount).toHaveText('한글 완성본 조건: 작업 사례 10건');
```

BEFORE / AFTER와 전체 필터에도 각각 `28건`, `38건`의 보조 상태를 검증한다.

- [ ] **Step 3: 실패 확인**

Run: `npm test -- tests/content-rendering.test.ts`

Run: `npx playwright test tests/e2e/accessibility.spec.ts --grep "390x844.*work hub"`

Expected: 기존 `38개 작업 사례` 단일 요소 때문에 FAIL.

- [ ] **Step 4: 허브 마크업과 SEO 설명 구현**

`src/pages/work/index.astro`의 description에서 숫자를 제거하고 결과 영역을 분리한다.

```astro
description="중국 상세페이지의 BEFORE / AFTER와 한글 완성본 작업 사례를 제품군별로 살펴보세요."

<p class="result-copy" data-result-copy>작업 사례를 살펴보세요</p>
<p class="visually-hidden" data-result-count aria-live="polite">전체 조건: 작업 사례 38건</p>
```

- [ ] **Step 5: 필터 상태 스크립트 구현**

활성 라벨을 별도 상태로 유지하고 공개 안내와 스크린리더 안내를 각각 갱신한다.

```js
const PAGE_SIZE = 12;
const cards = Array.from(document.querySelectorAll('[data-work-id]'));
const filters = Array.from(document.querySelectorAll('[data-filter]'));
const resultCopy = document.querySelector('[data-result-copy]');
const resultCount = document.querySelector('[data-result-count]');
const loadMore = document.querySelector('[data-load-more]');
let activeType = 'all';
let activeValue = 'all';
let activeLabel = '전체';
let visibleLimit = PAGE_SIZE;

const applyFilter = () => {
  const matches = cards.filter((card) => activeType === 'all' || card.dataset[activeType] === activeValue);
  let shown = 0;
  cards.forEach((card) => {
    const matchesActive = matches.includes(card);
    card.hidden = !matchesActive || shown >= visibleLimit;
    if (matchesActive) shown += 1;
  });
  if (resultCopy) {
    resultCopy.textContent = activeType === 'all'
      ? '작업 사례를 살펴보세요'
      : '선택한 조건의 작업 사례입니다';
  }
  if (resultCount) resultCount.textContent = `${activeLabel} 조건: 작업 사례 ${matches.length}건`;
  if (loadMore) loadMore.hidden = visibleLimit >= matches.length;
};

filters.forEach((filter) => {
  filter.addEventListener('click', () => {
    activeType = filter.dataset.filterType;
    activeValue = filter.dataset.filterValue;
    activeLabel = filter.textContent?.trim() || '선택';
    visibleLimit = PAGE_SIZE;
    filters.forEach((item) => item.setAttribute('aria-pressed', String(item === filter)));
    applyFilter();
  });
});

loadMore?.addEventListener('click', () => {
  visibleLimit += PAGE_SIZE;
  applyFilter();
});

applyFilter();
```

- [ ] **Step 6: 결과 안내 스타일 이름 교체**

`src/styles/global.css`에서 `.result-count`를 `.result-copy`로 바꾸고 기존 간격과 색상을 유지한다.

- [ ] **Step 7: 필터 테스트 통과 확인**

Run: `npm test -- tests/content-rendering.test.ts`

Run: `npx playwright test tests/e2e/accessibility.spec.ts --grep "work hub"`

Expected: 모든 허브 뷰포트와 키보드 필터 동작 PASS.

- [ ] **Step 8: 커밋**

```bash
git add src/pages/work/index.astro src/styles/global.css tests/content-rendering.test.ts tests/e2e/accessibility.spec.ts
git commit -m "feat: simplify public portfolio result messaging"
```

---

### Task 3: 모바일 문의 CTA·필터·카드 밀도 개선

**Files:**
- Modify: `tests/content-rendering.test.ts:150-180`
- Modify: `tests/e2e/accessibility.spec.ts:82-159`
- Modify: `src/components/InstagramCta.astro:1-30`
- Modify: `src/styles/global.css:101-155`

**Interfaces:**
- Consumes: 기존 Instagram URL `https://www.instagram.com/beonyeok.ttukttak/`
- Produces: `.mobile-instagram-cta` 링크 하나를 CTA 컴포넌트가 포함된 모든 경로에 렌더링
- Produces: 580px 이하 고정 CTA와 필터 내부 가로 스크롤

- [ ] **Step 1: 정적 모바일 CTA 실패 테스트 작성**

`tests/content-rendering.test.ts`에 각 주요 경로의 고정 CTA 마크업을 검증한다.

```ts
for (const path of ['index.html', 'work/index.html', ...works.map(({slug}) => `work/${slug}/index.html`)]) {
  const html = pages.get(path)!;
  expect(html.match(/class="mobile-instagram-cta"/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Instagram에서 상품 링크 보내기"');
  expect(html).toContain('상품 링크 보내기');
}
```

같은 테스트 파일의 Instagram 외부 링크 검증은 두 개의 승인된 접근성 이름만 허용한다.

```ts
for (const link of instagramLinks) {
  expect(link).toContain(`href="${instagram}"`);
  expect(link).toContain('target="_blank"');
  expect(link).toContain('rel="noopener noreferrer"');
  expect(['Instagram에서 문의하기', 'Instagram에서 상품 링크 보내기'])
    .toContain(attrs(link)['aria-label']);
}
```

- [ ] **Step 2: 반응형 브라우저 실패 테스트 작성**

`tests/e2e/accessibility.spec.ts`에 다음 헬퍼를 추가하고 공유 경로 테스트에서 호출한다.

```ts
const assertConversionUx = async (page, viewport, route) => {
  const sticky = page.getByRole('link', {name: 'Instagram에서 상품 링크 보내기'});
  if (route.kind === 'not-found') {
    await expect(sticky).toHaveCount(0);
    return;
  }
  await expect(sticky).toHaveAttribute('href', INSTAGRAM_URL);
  await expect(sticky).toHaveAttribute('target', '_blank');
  if (viewport.width <= 580) {
    await expect(sticky).toBeVisible();
    await expect(sticky).toHaveCSS('position', 'fixed');
    expect(await page.locator('body').evaluate((body) => Number.parseFloat(getComputedStyle(body).paddingBottom))).toBeGreaterThan(70);
  } else {
    await expect(sticky).toBeHidden();
  }
};
```

허브의 390px 테스트에는 필터 내부 스크롤과 카드 설명 숨김을 추가한다.

```ts
const filters = page.locator('.filters');
expect(await filters.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
await expect(page.locator('.work-card-body > p').first()).toBeHidden();
await expect(page.locator('.work-card-body .text-link').first()).toHaveCSS('min-height', '44px');
```

- [ ] **Step 3: 실패 확인**

Run: `npm test -- tests/content-rendering.test.ts`

Run: `npx playwright test tests/e2e/accessibility.spec.ts --grep "390x844"`

Expected: 고정 CTA 부재와 기존 필터·카드 스타일 때문에 FAIL.

- [ ] **Step 4: 공통 모바일 CTA 마크업 구현**

`src/components/InstagramCta.astro`의 기존 section 다음에 링크를 한 번 추가한다.

```astro
<a
  class="mobile-instagram-cta"
  href="https://www.instagram.com/beonyeok.ttukttak/"
  target="_blank"
  rel="noopener noreferrer"
  aria-label="Instagram에서 상품 링크 보내기"
>
  <span>상품 링크 보내기</span><span aria-hidden="true">→</span>
</a>
```

- [ ] **Step 5: 기본·모바일 CTA 스타일 구현**

`src/styles/global.css` 기본 영역에 숨김 상태를 추가한다.

```css
.mobile-instagram-cta { display: none; }
```

폭 580px 미디어 쿼리에 다음 동작을 추가한다.

```css
body { padding-bottom: calc(76px + env(safe-area-inset-bottom)); }
.mobile-instagram-cta {
  position: fixed;
  z-index: 20;
  right: 14px;
  bottom: calc(12px + env(safe-area-inset-bottom));
  left: 14px;
  display: flex;
  min-height: 52px;
  align-items: center;
  justify-content: space-between;
  border: 1px solid var(--ink-deep);
  padding: 12px 18px;
  background: var(--ink-deep);
  color: var(--paper);
  text-decoration: none;
  font-weight: 800;
  box-shadow: 0 10px 28px rgb(11 12 14 / 22%);
}
```

- [ ] **Step 6: 모바일 필터와 카드 압축 스타일 구현**

같은 미디어 쿼리에 필터 내부 스크롤과 카드 간소화를 추가한다.

```css
.filters {
  flex-wrap: nowrap;
  overflow-x: auto;
  margin-inline: -14px;
  padding-inline: 14px;
  scrollbar-width: none;
}
.filters::-webkit-scrollbar { display: none; }
.filters button { flex: 0 0 auto; }
.work-card-body > p { display: none; }
.work-card-body .text-link {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
}
```

- [ ] **Step 7: 모바일 UX 테스트 통과 확인**

Run: `npm test -- tests/content-rendering.test.ts`

Run: `npx playwright test tests/e2e/accessibility.spec.ts --grep "320x800|390x844|430x932|1440x900"`

Expected: 고정 CTA 표시 조건, 필터, 카드, 접근성, 문서 오버플로 모두 PASS.

- [ ] **Step 8: 커밋**

```bash
git add src/components/InstagramCta.astro src/styles/global.css tests/content-rendering.test.ts tests/e2e/accessibility.spec.ts
git commit -m "feat: improve mobile portfolio conversion flow"
```

---

### Task 4: 코랄 브랜드 연결과 대비 보존

**Files:**
- Modify: `tests/content-rendering.test.ts:236-245`
- Modify: `src/styles/global.css:8-100`

**Interfaces:**
- Consumes: `.price-value`, `.brand-period`, `.service-note`, `.metric-accent strong`
- Produces: `--coral: #FF5B3F`, `--coral-ink: #B83422` 디자인 토큰

- [ ] **Step 1: CSS 계약 실패 테스트 작성**

`tests/content-rendering.test.ts`에 코랄 토큰과 제한된 사용처를 검증한다.

```ts
const css = await readFile(resolve(repoRoot, 'src/styles/global.css'), 'utf8');
expect(css).toContain('--coral: #FF5B3F;');
expect(css).toContain('--coral-ink: #B83422;');
expect(css).toMatch(/\.price-value\s*\{[^}]*color:\s*var\(--coral-ink\)/s);
expect(css).toMatch(/\.brand-period\s*\{[^}]*color:\s*var\(--coral\)/s);
expect(css).toMatch(/\.service-note\s*\{[^}]*border-top:\s*4px solid var\(--coral\)/s);
expect(css).toMatch(/\.metrics \.metric-accent strong\s*\{[^}]*color:\s*var\(--coral\)/s);
```

- [ ] **Step 2: 실패 확인**

Run: `npm test -- tests/content-rendering.test.ts`

Expected: 코랄 토큰과 선택자 부재로 FAIL.

- [ ] **Step 3: 색상 토큰과 제한된 강조 구현**

`src/styles/global.css`에 다음 토큰과 선택자 변경을 적용한다.

```css
:root {
  --coral: #FF5B3F;
  --coral-ink: #B83422;
}

.brand-period { color: var(--coral); }
.service-note { border-top: 4px solid var(--coral); }
.price-value { color: var(--coral-ink); }
.metrics .metric-accent strong { color: var(--coral); }
```

기존 청록 잉크, 종이색, 버튼 배경과 포커스 윤곽선은 유지한다.

- [ ] **Step 4: 정적·접근성 테스트 통과 확인**

Run: `npm test -- tests/content-rendering.test.ts`

Run: `npx playwright test tests/e2e/accessibility.spec.ts`

Expected: CSS 계약, axe 색상 대비, 모든 뷰포트 PASS.

- [ ] **Step 5: 커밋**

```bash
git add src/styles/global.css tests/content-rendering.test.ts
git commit -m "style: connect portfolio with coral brand accents"
```

---

### Task 5: 전체 검증과 GitHub Pages 배포

**Files:**
- Verify: `dist/**`
- Verify: `.github/workflows/deploy.yml`
- Verify: `reports/browser-qa.md`

**Interfaces:**
- Consumes: Task 1~4의 정적 사이트와 테스트 계약
- Produces: `origin/main`의 배포 가능한 커밋들과 검증된 GitHub Pages 사이트

- [ ] **Step 1: 전체 단위·정적 테스트 실행**

Run: `npm test`

Expected: 모든 Vitest PASS.

- [ ] **Step 2: Astro 타입·템플릿 검사 실행**

Run: `npm run check`

Expected: 오류와 경고 0개.

- [ ] **Step 3: 프로덕션 빌드와 공개 파일 검증**

Run: `npm run build`

Run: `npm run verify:security`

Expected: 41개 HTML 경로, sitemap, 이미지 참조, 공개 보안 검사 PASS.

- [ ] **Step 4: 전체 브라우저 매트릭스 실행**

Run: `npm run test:e2e`

Expected: 320px, 390px, 430px, 1440px의 홈·허브·대표 상세·404와 38개 모바일 상세 계약 PASS.

- [ ] **Step 5: 변경 범위와 커밋 확인**

Run: `git status --short --branch`

Run: `git log --oneline origin/main..HEAD`

Expected: 계획된 소스·테스트·문서만 변경되었고 구현 커밋이 작업별로 존재한다.

- [ ] **Step 6: main 푸시**

Run: `git push origin main`

Expected: `origin/main`이 로컬 HEAD와 일치한다.

- [ ] **Step 7: GitHub Actions 배포 완료 확인**

Run: `gh run list --workflow deploy.yml --limit 1`

Run: `gh run watch --exit-status`

Expected: 최신 Pages 워크플로가 `completed / success`로 종료된다.

- [ ] **Step 8: 실배포 정적 계약 확인**

Run: `npm run verify:deployed -- --origin https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/`

Expected: 실배포 경로와 자산 검증 PASS.

- [ ] **Step 9: 실배포 브라우저 매트릭스 확인**

PowerShell에서 다음 순서로 실행한다.

```powershell
$env:PLAYWRIGHT_BASE_URL='https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/'
npm run test:e2e
Remove-Item Env:PLAYWRIGHT_BASE_URL
```

Expected: 로컬과 동일한 전체 Playwright 매트릭스 PASS.

- [ ] **Step 10: 실제 화면과 문의 링크 최종 확인**

브라우저에서 홈, 작업 사례, `천연 통원목 슬랩 테이블` 상세를 열어 다음을 확인한다.

- 두 가격 구간과 결제 조건이 정확하다.
- 접수 안내에 숫자 재고가 없다.
- 작업 허브에 `38개 작업 사례`가 보이지 않는다.
- 모바일 필터와 고정 CTA가 콘텐츠를 가리지 않는다.
- Instagram 문의 링크가 `@beonyeok.ttukttak`으로 연결된다.

Expected: 실제 사이트가 승인 설계와 일치한다.
