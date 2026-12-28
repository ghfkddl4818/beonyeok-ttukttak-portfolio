// @ts-nocheck -- HTTP fixtures exercise the runtime verifier without Node types in Astro's tsconfig.
import {readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';

import {describe, expect, it} from 'vitest';

import works from '../src/data/public-works.json' with {type: 'json'};
import {PRIVATE_MARKERS} from '../scripts/verify-public-security.mjs';
import {
  collectCssReferences,
  collectHtmlReferences,
  normalizeOrigin,
  parseCli,
  verifyDeployed,
} from '../scripts/verify-deployed.mjs';

const ORIGIN = 'https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/';
const INSTAGRAM = 'https://www.instagram.com/beonyeok.ttukttak/';
const textEncoder = new TextEncoder();

const detailUrls = works.map(({slug}) => `${ORIGIN}work/${slug}/`);
const sitemapUrls = [ORIGIN, `${ORIGIN}translation/`, `${ORIGIN}work/`, ...detailUrls];
const sourceUrls = [...new Set(works.flatMap((work) => {
  const images = work.mode === 'before-after'
    ? work.comparisonGroups.flatMap((group) => [...group.before, ...group.after])
    : work.completionGroups.map((group) => group.after);
  return images.flatMap((image) => image.sources.map(({src}) => new URL(src, ORIGIN).href));
}))];

const htmlFor = (canonical, extra = '') => `<!doctype html>
<html lang="ko"><head>
<meta charset="UTF-8">
<title>번역뚝딱</title>
<meta name="description" content="중국 상세페이지 번역 포트폴리오">
<link rel="canonical" href="${canonical}">
<meta property="og:title" content="번역뚝딱">
<meta property="og:description" content="중국 상세페이지 번역 포트폴리오">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${ORIGIN}${canonical===ORIGIN?'media/share.webp':'og.png'}">
</head><body><main><h1>번역뚝딱.</h1>${extra}</main></body></html>`;

const bytesOf = (body) => body instanceof Uint8Array ? body : textEncoder.encode(String(body));

const fixtureResponse = (url, record) => {
  const bytes = bytesOf(record.body ?? '');
  const headers = new Headers(record.headers ?? {});
  if (record.contentType) headers.set('content-type', record.contentType);
  if (record.location) headers.set('location', record.location);
  if (record.contentLength !== undefined) headers.set('content-length', String(record.contentLength));
  const body = record.bodyHang
    ? new ReadableStream({
      cancel() {
        record.bodyCanceled = true;
      },
    })
    : record.slowDripChunks
      ? (() => {
        const chunks = Array.from({length: record.slowDripChunks}, (_value, index) => {
          const start = Math.floor(bytes.length * index / record.slowDripChunks);
          const end = Math.floor(bytes.length * (index + 1) / record.slowDripChunks);
          return bytes.slice(start, end);
        });
        let cursor = 0;
        let canceled = false;
        return new ReadableStream({
          async pull(controller) {
            await new Promise((resolve) => setTimeout(resolve, record.chunkDelayMs));
            if (canceled) return;
            controller.enqueue(chunks[cursor]);
            cursor += 1;
            if (cursor === chunks.length) controller.close();
          },
          cancel() {
            canceled = true;
            record.bodyCanceled = true;
          },
        });
      })()
    : new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
  return {
    status: record.status ?? 200,
    headers,
    url,
    redirected: false,
    body,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
};

const createFixture = () => {
  const records = new Map();
  const requests = [];
  const put = (url, body, contentType, extra = {}) => records.set(url, {body, contentType, ...extra});

  put(ORIGIN, htmlFor(ORIGIN, `<link rel="stylesheet" href="${ORIGIN}_astro/site.abcdefgh.css"><script src="${ORIGIN}_astro/site.abcdefgh.js"></script><a href="${INSTAGRAM}">Instagram</a><a href="https://open.kakao.com/o/suADshri">번역 문의</a><a href="https://open.kakao.com/o/s4ocAs3i">영상 문의</a>`), 'text/html; charset=utf-8');
  put(`${ORIGIN}translation/`, htmlFor(`${ORIGIN}translation/`), 'text/html; charset=utf-8');
  put(`${ORIGIN}work/`, htmlFor(`${ORIGIN}work/`), 'text/html; charset=utf-8');
  for (const url of detailUrls) put(url, htmlFor(url), 'text/html; charset=utf-8');
  put(`${ORIGIN}404.html`, htmlFor(`${ORIGIN}404.html`, '<meta name="robots" content="noindex">'), 'text/html; charset=utf-8');
  put(`${ORIGIN}sitemap.xml`, `<?xml version="1.0"?><urlset>${sitemapUrls.map((url) => `<url><loc>${url}</loc></url>`).join('')}</urlset>`, 'application/xml; charset=utf-8');
  put(`${ORIGIN}robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}sitemap.xml\n`, 'text/plain; charset=utf-8');
  put(`${ORIGIN}fonts/WantedSansVariable.woff2`, new Uint8Array([1, 2, 3]), 'font/woff2');
  put(`${ORIGIN}fonts/WantedSans-OFL.txt`, 'SIL OPEN FONT LICENSE Version 1.1\n', 'text/plain; charset=utf-8');
  put(`${ORIGIN}media/share.webp`, readFileSync(new URL('../public/media/share.webp', import.meta.url)), 'image/webp');
  put(`${ORIGIN}og.png`, new Uint8Array([137, 80, 78, 71]), 'image/png');
  put(`${ORIGIN}_astro/site.abcdefgh.css`, `@font-face{src:url("${ORIGIN}fonts/WantedSansVariable.woff2") format("woff2")}`, 'text/css; charset=utf-8');
  put(`${ORIGIN}_astro/site.abcdefgh.js`, 'document.documentElement.dataset.ready="true";', 'text/javascript; charset=utf-8');
  for (const url of sourceUrls) put(url, new Uint8Array([82, 73, 70, 70]), 'image/webp');

  const fetchImpl = async (url, options = {}) => {
    const href = String(url);
    requests.push({url: href, options});
    const record = records.get(href);
    if (record) record.requestSignal = options.signal;
    if (record?.headerDelayMs) {
      await new Promise((resolve, reject) => {
        const onAbort = () => {
          clearTimeout(timer);
          reject(new DOMException('aborted', 'AbortError'));
        };
        const timer = setTimeout(() => {
          options.signal?.removeEventListener('abort', onAbort);
          resolve();
        }, record.headerDelayMs);
        if (options.signal?.aborted) onAbort();
        else options.signal?.addEventListener('abort', onAbort, {once: true});
      });
    }
    if (record?.hang) {
      return new Promise((_resolve, reject) => {
        options.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), {once: true});
      });
    }
    if (record) return fixtureResponse(href, record);
    if (href.startsWith(`${ORIGIN}__missing-`)) return fixtureResponse(href, {status: 404, body: 'not found', contentType: 'text/html; charset=utf-8'});
    return fixtureResponse(href, {status: 500, body: 'fixture miss', contentType: 'text/plain; charset=utf-8'});
  };

  return {records, requests, fetchImpl};
};

const verifyFixture = (fixture, overrides = {}) => verifyDeployed({
  origin: ORIGIN,
  fetchImpl: fixture.fetchImpl,
  catalog: works,
  randomUUID: () => '12345678-1234-4123-8123-123456789abc',
  verifyBinary: false,
  timeoutMs: 250,
  ...overrides,
});

describe('deployed origin and CLI contract', () => {
  it('accepts exactly one exact HTTPS project origin', () => {
    expect(normalizeOrigin(ORIGIN)).toBe(ORIGIN);
    expect(parseCli(['--origin', ORIGIN])).toEqual({origin: ORIGIN});
    for (const argv of [[], ['--origin'], ['--origin', ORIGIN, '--origin', ORIGIN], ['--other', ORIGIN]]) {
      expect(() => parseCli(argv)).toThrow(/argument|origin/i);
    }
  });

  it.each([
    'http://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/',
    'https://example.test/beonyeok-ttukttak-portfolio/',
    'https://ghfkddl4818.github.io/',
    'https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio',
    'https://user:pass@ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/',
    'https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/?token=secret',
    'https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/#fragment',
  ])('rejects unsafe or inexact origin %s', (origin) => {
    expect(() => normalizeOrigin(origin)).toThrow(/origin/i);
  });
});

describe('reference parsing', () => {
  it('collects same-origin HTML and CSS assets while allowing only the exact external navigation', () => {
    const html = htmlFor(ORIGIN, `<link rel="stylesheet" href="${ORIGIN}_astro/site.abcdefgh.css"><img src="${ORIGIN}work/item/a-w480.webp" srcset="${ORIGIN}work/item/a-w480.webp 480w, ${ORIGIN}work/item/a-w768.webp 768w"><a href="${INSTAGRAM}">Instagram</a>`);
    expect(collectHtmlReferences(html, {documentUrl: ORIGIN, origin: ORIGIN}).map(({url}) => url)).toEqual(expect.arrayContaining([
      `${ORIGIN}_astro/site.abcdefgh.css`,
      `${ORIGIN}work/item/a-w480.webp`,
      `${ORIGIN}work/item/a-w768.webp`,
      `${ORIGIN}media/share.webp`,
    ]));
    expect(collectCssReferences(`@import "${ORIGIN}_astro/more.abcdefgh.css";a{background:url(${ORIGIN}og.png)}`, {documentUrl: `${ORIGIN}_astro/site.abcdefgh.css`, origin: ORIGIN})).toEqual([
      `${ORIGIN}_astro/more.abcdefgh.css`,
      `${ORIGIN}og.png`,
    ]);
  });

  it('rejects encoded traversal, cross-origin assets and duplicate srcset URLs', () => {
    expect(() => collectHtmlReferences(`<img src="${ORIGIN}%2e%2e/escape.webp">`, {documentUrl: ORIGIN, origin: ORIGIN})).toThrow(/reference/i);
    expect(() => collectHtmlReferences('<script src="https://example.test/app.js"></script>', {documentUrl: ORIGIN, origin: ORIGIN})).toThrow(/reference/i);
    expect(() => collectHtmlReferences(`<img srcset="${ORIGIN}work/item/a.webp 480w, ${ORIGIN}work/item/a.webp 768w">`, {documentUrl: ORIGIN, origin: ORIGIN})).toThrow(/duplicate|reference/i);
  });
});

describe('bounded deployed HTTP verification', () => {
  it('verifies the full route, catalog asset, metadata and missing-route contract', async () => {
    const fixture = createFixture();
    const result = await verifyFixture(fixture);
    expect(result).toMatchObject({html: 42, sitemapUrls: 41, catalogWorks: 38, catalogAssets: 468, missingStatus: 404});
    expect(fixture.requests.every(({options}) => options.redirect === 'manual')).toBe(true);
    expect(new Set(fixture.requests.map(({url}) => url)).size).toBe(fixture.requests.length);
    for (const url of sourceUrls) expect(fixture.requests.some((request) => request.url === url)).toBe(true);
  }, 30_000);

  it('rejects cross-origin redirects without leaking redirect or response secrets', async () => {
    const fixture = createFixture();
    const secret = ['redirect-', 'secret'].join('');
    fixture.records.set(ORIGIN, {status: 302, location: `https://example.test/${secret}`, body: secret, contentType: 'text/html'});
    const error = await verifyFixture(fixture).then(() => null, (caught) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toMatch(/redirect|deployed/i);
    expect(String(error)).not.toContain(secret);
    expect(String(error)).not.toContain('example.test');
  });

  it('bounds same-origin redirect chains', async () => {
    const fixture = createFixture();
    fixture.records.set(ORIGIN, {status: 302, location: ORIGIN, body: '', contentType: 'text/html'});
    await expect(verifyFixture(fixture)).rejects.toThrow(/redirect|deployed/i);
    expect(fixture.requests.filter(({url}) => url === ORIGIN)).toHaveLength(4);
  });

  it.each([
    ['WebP', () => sourceUrls[0]],
    ['CSS', () => `${ORIGIN}_astro/site.abcdefgh.css`],
    ['JavaScript', () => `${ORIGIN}_astro/site.abcdefgh.js`],
    ['font', () => `${ORIGIN}fonts/WantedSansVariable.woff2`],
  ])('rejects a %s resource redirected to an HTML contract', async (label, requestedUrlFor) => {
    const fixture = createFixture();
    const requestedUrl = requestedUrlFor();
    const redirectUrl = `${ORIGIN}redirected-${label.toLowerCase()}/`;
    fixture.records.set(requestedUrl, {status: 302, location: redirectUrl, body: '', contentType: 'text/plain'});
    fixture.records.set(redirectUrl, {body: '<!doctype html><p>redirected</p>', contentType: 'text/html; charset=utf-8'});
    await expect(verifyFixture(fixture)).rejects.toThrow(/redirect|content|contract|deployed/i);
  });

  it('allows a same-origin redirect that preserves the requested resource contract', async () => {
    const fixture = createFixture();
    const requestedUrl = sourceUrls[0];
    const redirectUrl = `${ORIGIN}work/canonical/image-w480.webp`;
    fixture.records.set(requestedUrl, {status: 302, location: redirectUrl, body: '', contentType: 'text/plain'});
    fixture.records.set(redirectUrl, {body: new Uint8Array([82, 73, 70, 70]), contentType: 'image/webp'});
    await expect(verifyFixture(fixture)).resolves.toMatchObject({catalogAssets: 468});
  });

  it('rejects wrong content types and oversized responses', async () => {
    const wrongType = createFixture();
    wrongType.records.get(ORIGIN).contentType = 'application/octet-stream';
    await expect(verifyFixture(wrongType)).rejects.toThrow(/content|deployed/i);

    const oversized = createFixture();
    oversized.records.get(ORIGIN).contentLength = 4097;
    await expect(verifyFixture(oversized, {maxResponseBytes: 4096})).rejects.toThrow(/size|deployed/i);

    const streamed = createFixture();
    streamed.records.get(ORIGIN).body = new Uint8Array(4097);
    await expect(verifyFixture(streamed, {maxResponseBytes: 4096})).rejects.toThrow(/size|deployed/i);
  });

  it('bounds a fetch that never resolves', async () => {
    const fixture = createFixture();
    fixture.records.get(ORIGIN).hang = true;
    await expect(verifyFixture(fixture, {timeoutMs: 20})).rejects.toThrow(/timeout|deployed/i);
  });

  it('aborts and cancels a response body that stalls after headers', async () => {
    const fixture = createFixture();
    const home = fixture.records.get(ORIGIN);
    home.bodyHang = true;
    await expect(verifyFixture(fixture, {timeoutMs: 20})).rejects.toThrow(/timeout|deployed/i);
    expect(home.requestSignal.aborted).toBe(true);
    expect(home.bodyCanceled).toBe(true);
  });

  it('uses one absolute request deadline across headers and a slow-drip body', async () => {
    const fixture = createFixture();
    const home = fixture.records.get(ORIGIN);
    home.headerDelayMs = 10;
    home.slowDripChunks = 3;
    home.chunkDelayMs = 10;
    await expect(verifyFixture(fixture, {timeoutMs: 25, overallTimeoutMs: 2_000})).rejects.toThrow(/timeout|deadline|deployed/i);
    expect(home.requestSignal.aborted).toBe(true);
    expect(home.bodyCanceled).toBe(true);
  });

  it('bounds the complete verifier independently of the per-resource deadline', async () => {
    const fixture = createFixture();
    fixture.records.get(ORIGIN).headerDelayMs = 40;
    await expect(verifyFixture(fixture, {timeoutMs: 100, overallTimeoutMs: 20})).rejects.toThrow(/timeout|deadline|deployed/i);
    expect(fixture.records.get(ORIGIN).requestSignal.aborted).toBe(true);
  });

  it('does not allow callers to disable the overall verifier bound', async () => {
    const fixture = createFixture();
    await expect(verifyFixture(fixture, {overallTimeoutMs: 900_001})).rejects.toThrow(/option|timeout|deployed/i);
    expect(fixture.requests).toHaveLength(0);
  });

  it('rejects private and internal response markers built only at runtime', async () => {
    const privateFixture = createFixture();
    privateFixture.records.get(ORIGIN).body = htmlFor(ORIGIN, `<p>${PRIVATE_MARKERS[0]}</p>`);
    const privateError = await verifyFixture(privateFixture).then(() => null, (caught) => caught);
    expect(privateError).toBeInstanceOf(Error);
    expect(String(privateError)).not.toContain(PRIVATE_MARKERS[0]);

    const internalFixture = createFixture();
    const internalKey = ['source', 'Path'].join('');
    internalFixture.records.get(`${ORIGIN}_astro/site.abcdefgh.js`).body = `globalThis[${JSON.stringify(internalKey)}]=true`;
    const internalError = await verifyFixture(internalFixture).then(() => null, (caught) => caught);
    expect(internalError).toBeInstanceOf(Error);
    expect(String(internalError)).not.toContain(internalKey);
  });

  it.each([
    ['private', () => PRIVATE_MARKERS[0]],
    ['internal', () => ['source', 'Path'].join('')],
  ])('fatally rejects malformed UTF-8 before scanning a runtime-built %s marker', async (_label, markerFor) => {
    const fixture = createFixture();
    const marker = markerFor();
    const validPrefix = bytesOf(htmlFor(ORIGIN, '<p>'));
    const malformed = new Uint8Array([...validPrefix, 0xc3, 0x28, ...bytesOf(marker), ...bytesOf('</p>')]);
    fixture.records.get(ORIGIN).body = malformed;
    const error = await verifyFixture(fixture).then(() => null, (caught) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toMatch(/utf-8/i);
    expect(String(error)).not.toContain(marker);
  });

  it('requires the random missing route to return 404', async () => {
    const fixture = createFixture();
    const originalFetch = fixture.fetchImpl;
    fixture.fetchImpl = async (url, options) => String(url).startsWith(`${ORIGIN}__missing-`)
      ? fixtureResponse(String(url), {status: 200, body: 'wrong', contentType: 'text/html; charset=utf-8'})
      : originalFetch(url, options);
    await expect(verifyFixture(fixture)).rejects.toThrow(/missing|404|deployed/i);
  });

  it.each([
    ['private policy marker', () => bytesOf(`not found ${PRIVATE_MARKERS[0]}`)],
    ['malformed UTF-8', () => new Uint8Array([...bytesOf('not found '), 0xc3, 0x28])],
  ])('inspects the exact random 404 body for %s', async (_label, bodyFor) => {
    const fixture = createFixture();
    const originalFetch = fixture.fetchImpl;
    fixture.fetchImpl = async (url, options) => String(url).startsWith(`${ORIGIN}__missing-`)
      ? fixtureResponse(String(url), {status: 404, body: bodyFor(), contentType: 'text/html; charset=utf-8'})
      : originalFetch(url, options);
    await expect(verifyFixture(fixture)).rejects.toThrow(/policy|utf-8|deployed/i);
  });
});

describe('immutable Pages workflow contract', () => {
  it('matches the reviewed workflow byte-for-byte', async () => {
    const expected = [
      'name: Deploy to GitHub Pages',
      'on:',
      '  push:',
      '    branches: [main]',
      '  workflow_dispatch:',
      'permissions:',
      '  contents: read',
      'concurrency:',
      '  group: pages',
      '  cancel-in-progress: true',
      'jobs:',
      '  build:',
      '    runs-on: ubuntu-latest',
      '    timeout-minutes: 30',
      '    permissions:',
      '      contents: read',
      '    steps:',
      '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
      '        with:',
      '          fetch-depth: 0',
      '      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0',
      '        with:',
      '          node-version: 22.19.0',
      '          cache: npm',
      '      - run: corepack enable',
      '      - run: corepack prepare npm@10.9.3 --activate',
      '      - run: test "$(npm --version)" = "10.9.3"',
      '      - run: npm ci',
      '      - run: npx playwright install --with-deps chromium',
      '      - run: npm test',
      '      - run: npm run check',
      '      - run: npm run build',
      '      - run: npm run verify:security',
      '      - run: npm run test:e2e',
      '      - uses: actions/configure-pages@45bfe0192ca1faeb007ade9deae92b16b8254a0d # v6.0.0',
      '      - uses: actions/upload-pages-artifact@fc324d3547104276b827a68afc52ff2a11cc49c9 # v5.0.0',
      '        with:',
      '          path: ./dist',
      '  deploy:',
      '    needs: build',
      '    runs-on: ubuntu-latest',
      '    permissions:',
      '      pages: write',
      '      id-token: write',
      '    environment:',
      '      name: github-pages',
      '      url: ${{ steps.deployment.outputs.page_url }}',
      '    steps:',
      '      - id: deployment',
      '        uses: actions/deploy-pages@cd2ce8fcbc39b97be8ca5fce6e763baed58fa128 # v5.0.0',
      '',
    ].join('\n');
    expect(await readFile(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')).toBe(expected);
  });
});
