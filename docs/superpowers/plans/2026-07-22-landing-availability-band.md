# Landing Availability Band Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the home-only `38 / 28 / 10` portfolio counter band with the approved `접수 중 / 2자리 / 당일 안내` operating-status band and publish it to GitHub Pages.

**Architecture:** Keep the existing Astro home-page section and responsive three-column/one-column layout. Change only home markup, one focused highlight style, and the static-render contract; preserve catalog counts and every work route.

**Tech Stack:** Astro 7.1.3, TypeScript 6.0.3, Vitest 4.1.10, Playwright 1.61.1, GitHub Actions Pages deployment.

## Global Constraints

- Home copy is exactly `접수 중` / `이번 주 신규 의뢰`, `2자리` / `이번 주 남은 작업 일정`, and `당일 안내` / `상품 링크 확인 후`.
- The section accessibility name is exactly `이번 주 작업 접수 현황`.
- Only `2자리` receives the purple highlight `#C9BEFF`.
- Preserve the desktop three-column and mobile one-column layout.
- Do not change `src/data/public-works.json`, work-hub counts, work routes, public images, pricing, turnaround, payment copy, or Instagram CTA.
- Preserve one `h1`, shared landmarks, keyboard focus, accessibility, and 320px no-horizontal-overflow behavior.

---

### Task 1: Replace the home metrics band with operating status

**Files:**
- Modify: `tests/content-rendering.test.ts:69-90`
- Modify: `src/pages/index.astro:49-55`
- Modify: `src/styles/global.css:77-82`

**Interfaces:**
- Consumes: the existing `.metrics-band`, `.metrics`, and mobile `.metrics` rules.
- Produces: static home HTML containing the six approved strings, `aria-label="이번 주 작업 접수 현황"`, and `.metric-accent` on the `2자리` cell.

- [ ] **Step 1: Replace the three old home-counter assertions with the new failing contract**

```ts
for (const copy of [
  '접수 중', '이번 주 신규 의뢰',
  '2자리', '이번 주 남은 작업 일정',
  '당일 안내', '상품 링크 확인 후',
]) expect(home).toContain(copy);
expect(home).toContain('aria-label="이번 주 작업 접수 현황"');
for (const removed of ['정리된 작업 사례', '원본·번역 연결 가능', '한글 완성본 사례']) {
  expect(home).not.toContain(removed);
}
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `npm test -- --run tests/content-rendering.test.ts`

Expected: FAIL because `접수 중` and the new accessibility name are absent from the current home HTML.

- [ ] **Step 3: Replace the home markup**

```astro
<section class="metrics-band">
  <div class="shell metrics" aria-label="이번 주 작업 접수 현황">
    <div><strong>접수 중</strong><span>이번 주 신규 의뢰</span></div>
    <div class="metric-accent"><strong>2자리</strong><span>이번 주 남은 작업 일정</span></div>
    <div><strong>당일 안내</strong><span>상품 링크 확인 후</span></div>
  </div>
</section>
```

- [ ] **Step 4: Add the focused highlight and Korean wrapping rule**

```css
.metrics strong {
  font-size: clamp(2rem, 6vw, 3.8rem);
  line-height: 1;
  letter-spacing: -0.04em;
  word-break: keep-all;
}
.metrics .metric-accent strong { color: #C9BEFF; }
```

- [ ] **Step 5: Run focused and full source verification**

Run:

```powershell
npm test -- --run tests/content-rendering.test.ts
npm test
npm run check
npm run build
npm run verify:security
```

Expected: all commands exit 0; Vitest reports all files/tests passed; Astro reports 0 errors; production build and security checks pass.

- [ ] **Step 6: Commit the implementation**

```powershell
git add -- tests/content-rendering.test.ts src/pages/index.astro src/styles/global.css
git commit -m "feat: replace portfolio counters with availability status"
```

### Task 2: Verify responsive output and publish

**Files:**
- Verify only: `dist/index.html`
- Verify only: `.github/workflows/deploy.yml`
- Verify only: live GitHub Pages output

**Interfaces:**
- Consumes: Task 1's committed home HTML and styles.
- Produces: a successful `main` Pages deployment with the new status band visible on desktop and mobile.

- [ ] **Step 1: Run browser QA against the production build**

Run: `npm run test:e2e`

Expected: all Playwright accessibility, keyboard, route, image, and horizontal-overflow tests pass at desktop and mobile viewports.

- [ ] **Step 2: Verify the generated page contains only the new home status copy**

Run:

```powershell
$html = Get-Content -Raw -Encoding utf8 -LiteralPath dist/index.html
foreach ($copy in @('접수 중','이번 주 신규 의뢰','2자리','이번 주 남은 작업 일정','당일 안내','상품 링크 확인 후','이번 주 작업 접수 현황')) {
  if (-not $html.Contains($copy)) { throw "Missing generated copy: $copy" }
}
foreach ($old in @('정리된 작업 사례','원본·번역 연결 가능','한글 완성본 사례')) {
  if ($html.Contains($old)) { throw "Stale generated copy: $old" }
}
```

Expected: exit 0 with no missing or stale copy.

- [ ] **Step 3: Push `main` and wait for the Pages workflow**

Run: `git push origin main`

Expected: push succeeds and the `Deploy portfolio to GitHub Pages` workflow completes successfully for the implementation commit.

- [ ] **Step 4: Verify the deployed site**

Run: `npm run verify:deployed`

Then inspect `https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/` at desktop and mobile sizes.

Expected: deployed verifier exits 0; the live home shows `접수 중`, highlighted `2자리`, and `당일 안내`; the old 38/28/10 labels are absent; no horizontal overflow or accessibility regression appears.
