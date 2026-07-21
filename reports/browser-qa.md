# Browser QA report

Date: 2026-07-22
Scope: local static preview; deployed rerun remains pending for Task 7.

## Accepted Open Graph preview

- Decision: accepted the built-in image generation result after human visual inspection.
- Required prompt content: a 1200×630 brand preview containing exactly `번역뚝딱.` and `중국 상세페이지, 한국에서 바로 쓸 수 있게.`, using the brand palette and no customer pixels.
- Human visual acceptance: both Korean strings were correct, the brand palette was consistent, and no customer work pixels were present.
- Public file: `public/og.png`
- SHA-256: `BA2F6A84E568A8EC95DEFEB8F9CCFD5D2B4C823DC6604EACB3B999FCD3EF029E`
- File facts: PNG, 1200×630, 803,359 bytes, RGB 3-channel, no alpha.
- Decode/metadata verification: complete 2,268,000-byte raw pixel decode passed; ICC, EXIF, XMP, and IPTC were absent.
- HTML contract: every one of the 41 built HTML pages emits exactly one absolute `og:image` URL ending in `/beonyeok-ttukttak-portfolio/og.png`.

## Local browser matrix

Runtime: Node.js 22.19.0, npm 10.9.3, Playwright 1.61.1, Chromium 149.0.7827.55.

| Matrix | Coverage | Result |
|---|---|---|
| Shared routes | Home, work hub, four featured details, and 404 at 360×800, 390×844, 430×932, and 1440×900 | 28/28 passed |
| Complete details | All 38 detail routes at 390×844 | 38/38 passed |
| Total | One deterministic worker with reduced-motion emulation | 66/66 passed |

The 28 shared-route runs each checked zero serious/critical axe violations (including zero color-contrast violations), exact landmarks and one `h1`, first-Tab skip-link visibility, 3px focus indication, skip-link focus transfer to `main`, horizontal overflow, reduced motion, no autoplay, exact CTA URL/name/count, and exact work-image alt sequences. The four work-hub runs additionally checked native Enter/Space filter activation, one `aria-pressed` filter, exact result counts, 12-card batching, and no visible mode mismatch.

The 38 complete-detail runs checked the public catalog's exact category and mode, group IDs and order, relationship labels, BEFORE→AFTER order, exact alt sequence, and no horizontal overflow after `document.fonts.ready`.

## Deployment status

Deployed browser QA is intentionally pending until Task 7 publishes the final commit. The same test file accepts `PLAYWRIGHT_BASE_URL`, normalizes it to the exact `/beonyeok-ttukttak-portfolio/` pathname, and reruns this matrix without starting a local server.
