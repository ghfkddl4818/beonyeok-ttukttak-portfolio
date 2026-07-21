# Browser QA report

Date: 2026-07-22
Scope: local static preview and the deployed GitHub Pages site.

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

## Workflow and deployment

- The local Pages workflow uses only the reviewed immutable action commits: checkout v7.0.1 `3d3c42e5aac5ba805825da76410c181273ba90b1`, setup-node v7.0.0 `820762786026740c76f36085b0efc47a31fe5020`, configure-pages v6.0.0 `45bfe0192ca1faeb007ade9deae92b16b8254a0d`, upload-pages-artifact v5.0.0 `fc324d3547104276b827a68afc52ff2a11cc49c9`, and deploy-pages v5.0.0 `cd2ce8fcbc39b97be8ca5fce6e763baed58fa128`.
- The deployed verifier's 31 local HTTP fixture contracts pass. They cover the exact HTTPS origin, 41 HTML routes, 40 sitemap URLs, the public-safe 38-work build input, all 468 resulting image URLs, referenced CSS/JS, OG, font/license, robots, same-contract redirects, absolute per-resource and whole-run deadlines, bounded sizes/concurrency, strict content types, fatal UTF-8 decoding before privacy scans, and inspection of the exact random missing-route 404 body.
- A production-mode verifier pass over the actual built files completed 516 bounded requests including the random 404, verified all 515 published responses and 51,006,247 response bytes, and fully decoded or hash-checked the deployed binary set.
- The public-safe catalog is validated locally as the build contract; it is intentionally not exposed as a network JSON endpoint. This preserves the exact public/dist allowlist.
- The public repository is `ghfkddl4818/beonyeok-ttukttak-portfolio`, Pages uses the reviewed custom workflow, and HTTPS enforcement is enabled.
- The first complete deployment run, [GitHub Actions run 29850915888](https://github.com/ghfkddl4818/beonyeok-ttukttak-portfolio/actions/runs/29850915888), succeeded for commit `4969db0e5c1a332307d052d72a13eb2b2d19f9f8`. It started at 2026-07-22 01:58:01 KST and completed at 02:02:20 KST.

## Deployment status

- Origin: `https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/`
- Deployed HTTP verification: 41 HTML pages, 40 sitemap URLs, all 468 catalog image assets, and 515 total published responses passed exact-origin, content-type, size, decode/hash, privacy-marker, redirect, and deadline checks. A randomized missing route returned and passed inspection as a real 404.
- Deployed browser and accessibility verification: the same 28 shared-route and 38 complete-detail scenarios passed against the live origin, for 66/66 total. All four target viewports passed with no horizontal overflow and no serious/critical axe violations, including color contrast.
