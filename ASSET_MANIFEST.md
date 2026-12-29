# Asset Manifest

Publication scope: organic portfolio website only. Paid advertising and boosting are not approved.

| Asset | Public files | Version/source | License/status |
|---|---|---|---|
| Approved customer work pixels | `public/work/**/*.webp` | WebP derivatives for the exact 59 approved catalog IDs | User-supplied work pixels; organic portfolio publication approved for 38 cases on 2026-07-21 and 21 on 2026-12-29; paid use deferred |
| Wanted Sans Variable | `public/fonts/WantedSansVariable.woff2` | Wanted Sans Variable 1.0.3; copyright 2024 The Wanted Sans Project Authors | SIL Open Font License 1.1; full notice at `public/fonts/WantedSans-OFL.txt` |
| Site runtime/build toolchain | `package.json`, `package-lock.json` | Astro 7.1.3 (MIT), Zod 4.4.3 (MIT), Sharp 0.35.3 (Apache-2.0), TypeScript 6.0.3 (Apache-2.0), `@astrojs/check` 0.9.9 (MIT) | Exact versions locked; official package licenses |
| Test/accessibility toolchain | `package.json`, `package-lock.json` | Vitest 4.1.10 (MIT), Playwright 1.61.1 (Apache-2.0), `@axe-core/playwright` 4.12.1 (MPL-2.0) | Development/QA only; exact versions locked |
| GitHub Pages workflow actions | `.github/workflows/deploy.yml` | checkout v7.0.1, setup-node v7.0.0, configure-pages v6.0.0, upload-pages-artifact v5.0.0, deploy-pages v5.0.0 | Official GitHub Actions; immutable SHAs and tag comments recorded in workflow; repository license notices apply |
| Site code and brand layout | repository source | Project-authored | All rights reserved |
| Open Graph preview | `public/og.png` | Project-generated 1200×630 brand preview; no customer pixels | Project-authored; organic site preview only |

Initial home asset budget: 2.5 MiB for the built home CSS, the required exact Wanted Sans WOFF2, and the four featured 480px WebPs. The required WOFF2 is 1,289,292 bytes and therefore already exceeds the former 1.2 MB target by itself; no other publication budget is relaxed.
