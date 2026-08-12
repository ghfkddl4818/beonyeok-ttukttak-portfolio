# Home Visual Balance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce oversized home-page typography, tighten the mobile first screen, and connect the site to the Instagram profile through a restrained blue-purple accent without changing approved copy or portfolio content.

**Architecture:** Keep the existing Astro markup and data flow intact. Implement the refresh through scoped design tokens and responsive rules in `src/styles/global.css`, with regression contracts in Vitest and viewport verification in the existing Playwright suite.

**Tech Stack:** Astro 7, CSS custom properties, Vitest 4, Playwright 1.61, Axe.

## Global Constraints

- Preserve all copy, pricing, payment conditions, portfolio data, filters, and detail-page structure.
- Keep warm white as the broad surface; never use saturated blue-purple as a large background.
- Keep coral restricted to the four declarations already enforced by `coralScopeViolations`.
- Home `h1`: 60–68px maximum desktop and 34–38px mobile.
- `.metrics strong`: 26–32px desktop and 20–24px mobile.
- Verify 320×800, 390×844, 430×932, and 1440×900 without overflow or CTA obstruction.

---

### Task 1: Lock the hierarchy in regression tests

**Files:**
- Modify: `tests/content-rendering.test.ts`

**Interfaces:**
- Consumes: `src/styles/global.css` as UTF-8 text.
- Produces: static contracts for profile accent tokens and responsive type bounds.

- [ ] **Step 1: Write the failing CSS-contract test**

```ts
it('keeps the home hierarchy compact and the profile accent restrained', async () => {
  const css = await readFile(new URL('../src/styles/global.css', import.meta.url), 'utf8');
  expect(css).toContain('--profile-accent: #5968A8;');
  expect(css).toContain('--profile-accent-strong: #394778;');
  expect(css).toMatch(/h1\s*\{[^}]*font-size:\s*clamp\(2\.25rem,\s*5vw,\s*4\.25rem\)/s);
  expect(css).toMatch(/\.metrics strong\s*\{[^}]*font-size:\s*clamp\(1\.625rem,\s*3vw,\s*2rem\)/s);
  expect(css).toMatch(/@media \(max-width:\s*580px\)[\s\S]*?h1\s*\{[^}]*font-size:\s*clamp\(2\.125rem,\s*10vw,\s*2\.375rem\)/s);
  expect(css).toMatch(/@media \(max-width:\s*580px\)[\s\S]*?\.metrics strong\s*\{[^}]*font-size:\s*clamp\(1\.25rem,\s*6vw,\s*1\.5rem\)/s);
});
```

- [ ] **Step 2: Run the focused test and confirm RED**

Run: `npm test -- tests/content-rendering.test.ts`

Expected: FAIL because the new tokens and compact clamps do not exist.

- [ ] **Step 3: Commit the failing contract**

```bash
git add tests/content-rendering.test.ts
git commit -m "test: define compact home visual hierarchy"
```

### Task 2: Implement palette and compact hierarchy

**Files:**
- Modify: `src/styles/global.css`

**Interfaces:**
- Consumes: existing `.hero`, `.service-note`, `.metrics`, buttons, links, filters, and mobile CTA classes.
- Produces: `--profile-accent`, `--profile-accent-strong`, and responsive sizing rules.

- [ ] **Step 1: Add the profile-linked tokens**

```css
--profile-accent: #5968A8;
--profile-accent-strong: #394778;
```

Use the strong token for text links, eyebrows, primary buttons, selected filters, focus outlines, and the fixed Instagram CTA. Use the lighter token for decorative borders. Preserve warm surfaces and all existing coral declarations exactly.

- [ ] **Step 2: Reduce desktop hierarchy and spacing**

```css
h1 { margin: 14px 0 18px; font-size: clamp(2.25rem, 5vw, 4.25rem); line-height: 1.14; }
.hero { gap: clamp(28px, 5vw, 64px); }
.hero.section-space { padding-block: clamp(44px, 7vw, 76px); }
.hero-actions { margin-top: 24px; }
.metrics strong { font-size: clamp(1.625rem, 3vw, 2rem); line-height: 1.12; }
.metrics span { font-size: 0.95rem; }
.metrics div { padding-block: 24px; }
```

- [ ] **Step 3: Add the mobile hierarchy override**

Inside `@media (max-width: 580px)` add:

```css
.hero.section-space { padding-block: 38px 42px; }
h1 { margin: 12px 0 16px; font-size: clamp(2.125rem, 10vw, 2.375rem); line-height: 1.14; }
.hero-lead { font-size: 1rem; line-height: 1.6; }
.hero-actions { gap: 10px; margin-top: 22px; }
.hero .button { min-height: 46px; }
.service-note { padding: 20px 18px; }
.metrics { padding-block: 8px; }
.metrics div, .metrics div:last-child { padding: 14px 2px; }
.metrics strong { font-size: clamp(1.25rem, 6vw, 1.5rem); line-height: 1.18; }
.metrics span { font-size: 0.9rem; }
```

- [ ] **Step 4: Run the focused test and confirm GREEN**

Run: `npm test -- tests/content-rendering.test.ts`

Expected: all tests PASS, including the exact coral-scope tests.

- [ ] **Step 5: Build and commit**

Run: `npm run build`

Expected: verification and Astro build PASS.

```bash
git add src/styles/global.css
git commit -m "feat: rebalance home typography and profile accents"
```

### Task 3: Verify responsive behavior and accessibility

**Files:**
- Modify only if needed: `tests/e2e/accessibility.spec.ts`
- Generated artifacts: `output/playwright/`

**Interfaces:**
- Consumes: production `dist` from Task 2.
- Produces: viewport and Axe evidence.

- [ ] **Step 1: Run the browser suite**

Run: `npm run test:e2e -- tests/e2e/accessibility.spec.ts`

Expected: all checks PASS with zero Axe color-contrast violations.

- [ ] **Step 2: Inspect the four target viewports**

Capture home screenshots at 320×800, 390×844, 430×932, and 1440×900 under `output/playwright/`. Confirm:

```text
document.scrollWidth <= document.clientWidth
the full h1 is visible and unclipped
the fixed mobile Instagram CTA does not overlap actionable content
390×844 shows header, headline, lead, primary action, and meaningful pricing content
the work section begins materially sooner than before
```

- [ ] **Step 3: Run final verification**

```bash
npm test
npm run check
npm run build
git diff --check
git status --short
```

Expected: tests, type checks, and build PASS; `git diff --check` is empty; only intentional screenshots may remain untracked.

- [ ] **Step 4: Commit a test-only adjustment only if required**

```bash
git add tests/e2e/accessibility.spec.ts
git commit -m "test: cover compact home responsive hierarchy"
```
