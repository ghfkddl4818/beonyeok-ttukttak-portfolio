// @ts-nocheck -- Node's runtime types are intentionally not part of this Astro-only tsconfig.
import {mkdtemp, mkdir, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {afterEach, describe, expect, it} from 'vitest';

import {
  HOME_INITIAL_BUDGET_BYTES,
  assertAllowedDistReference,
  assertHomeStylesheetContract,
  assertImageLoadingSequence,
  assertWorkImageAttributes,
  assertInitialHomeBudget,
  assertNoHorizontalRisk,
  assertSitemapContract,
  parseHtmlAttributes,
  parseSrcset,
  listDistFiles,
  resolveDistReference,
  verifyDist,
} from '../scripts/verify-dist.mjs';

const roots: string[] = [];
const BASE = '/beonyeok-ttukttak-portfolio/';
const fixtureDistRoot = ['X:', '/', 'dist'].join('');
const entityReference = (...parts: string[]) => [String.fromCharCode(38), ...parts].join('');

const tempRoot = async () => {
  const root = await mkdtemp(join(tmpdir(), 'portfolio-dist-'));
  roots.push(root);
  return root;
};

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, {recursive: true, force: true})));
});

describe('dist URL containment and base handling', () => {
  it('strips the project base exactly once and resolves route/file targets', () => {
    expect(resolveDistReference({
      value: `${BASE}work/example/`,
      documentPath: 'index.html',
      distRoot: fixtureDistRoot,
    })).toMatchObject({relativeTarget: 'work/example/index.html'});
    expect(resolveDistReference({
      value: `${BASE}work/example/image.webp?size=1#preview`,
      documentPath: 'work/example/index.html',
      distRoot: fixtureDistRoot,
    })).toMatchObject({relativeTarget: 'work/example/image.webp'});
  });

  it.each([
    ['double base', `${BASE}${BASE.slice(1)}work/`],
    ['encoded parent', `${BASE}work/%2e%2e/secret.txt`],
    ['encoded slash', `${BASE}work%2fsecret.txt`],
    ['encoded backslash', `${BASE}work%5csecret.txt`],
    ['decimal entity slash', entityReference('#47;', 'another-project/work/')],
    ['hex entity slash', entityReference('#x2f;', 'another-project/work/')],
    ['semicolonless decimal entity slash', entityReference('#47', 'another-project/work/')],
    ['semicolonless hex entity slash', entityReference('#x2f', '/', 'another-project/work/')],
    ['named entity slash', entityReference('sol;', 'another-project/work/')],
    ['wrong base', '/another-project/work/'],
  ])('rejects %s', (_label, value) => {
    expect(() => resolveDistReference({value, documentPath: 'index.html', distRoot: fixtureDistRoot})).toThrow(/base|unsafe|contain|entity/i);
  });

  it('decodes a legitimate ampersand entity in a local query string', () => {
    expect(resolveDistReference({
      value: `${BASE}work/example/image.webp?label=a&amp;page=2`,
      documentPath: 'index.html',
      distRoot: fixtureDistRoot,
    })).toMatchObject({relativeTarget: 'work/example/image.webp'});
  });

  it('allows external HTTPS and fragment links without local resolution', () => {
    expect(resolveDistReference({value: 'https://www.instagram.com/example/', documentPath: 'index.html', distRoot: fixtureDistRoot})).toBeNull();
    expect(resolveDistReference({value: '#main-content', documentPath: 'index.html', distRoot: fixtureDistRoot})).toBeNull();
  });
});

describe('HTML, image and sitemap parsing contracts', () => {
  it('allows a composite hero group and rejects eager images after lazy content begins', () => {
    expect(() => assertImageLoadingSequence(['eager', 'eager', 'eager', 'lazy', 'lazy'], 3)).not.toThrow();
    expect(() => assertImageLoadingSequence(['eager', 'lazy', 'eager'], 1)).toThrow(/lazy|eager/i);
    expect(() => assertImageLoadingSequence(['lazy', 'lazy'], 1)).toThrow(/hero|eager/i);
    expect(() => assertImageLoadingSequence(['lazy', 'lazy'], 0)).not.toThrow();
    expect(() => assertImageLoadingSequence(['eager', 'eager'], 1)).toThrow(/lazy/i);
  });

  it('parses quoted attributes and deterministic srcset width descriptors', () => {
    expect(parseHtmlAttributes('<img src="/a.webp" width="480" height="640" loading="lazy">')).toMatchObject({
      src: '/a.webp', width: '480', height: '640', loading: 'lazy',
    });
    expect(parseSrcset('/a-480.webp 480w, /a-768.webp 768w')).toEqual([
      {url: '/a-480.webp', width: 480},
      {url: '/a-768.webp', width: 768},
    ]);
    expect(() => parseSrcset('/a.webp 2x')).toThrow(/srcset/i);
    expect(() => parseSrcset('/a.webp 0w')).toThrow(/srcset/i);
  });

  it('requires every work image to expose src, srcset, intrinsic dimensions, alt and loading', () => {
    const valid = {
      src: `${BASE}work/example/image-w768.webp`,
      srcset: `${BASE}work/example/image-w480.webp 480w, ${BASE}work/example/image-w768.webp 768w`,
      width: '768',
      height: '1024',
      alt: '한국어 완성본',
      loading: 'lazy',
    };
    expect(() => assertWorkImageAttributes(valid)).not.toThrow();
    for (const key of ['src', 'srcset', 'width', 'height', 'alt', 'loading']) {
      const missing = {...valid};
      delete missing[key];
      expect(() => assertWorkImageAttributes(missing)).toThrow(/image/i);
    }
  });

  it('rejects horizontal-risk fixed widths but accepts constrained native-width variables', () => {
    expect(() => assertNoHorizontalRisk('.safe { width: 720px; }')).toThrow(/width/i);
    expect(() => assertNoHorizontalRisk('<div style="width:900px">')).toThrow(/width/i);
    expect(() => assertNoHorizontalRisk('.unsafe { width: calc(900px); }')).toThrow(/width/i);
    expect(() => assertNoHorizontalRisk('.safe { max-width: 720px; width: min(100%, var(--native-width)); }')).not.toThrow();
    expect(() => assertNoHorizontalRisk('.shell { width: min(1120px, calc(100% - 40px)); }')).not.toThrow();
    expect(() => assertNoHorizontalRisk('.safe { min-width: 640px; }')).toThrow(/width/i);
    expect(() => assertNoHorizontalRisk('.unsafe { min-width: calc(640px + 1%); }')).toThrow(/width/i);
  });

  it('requires the exact unique sitemap URL set', () => {
    const urls = [
      'https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/',
      'https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/work/',
    ];
    const xml = `<?xml version="1.0"?><urlset>${urls.map((url) => `<url><loc>${url}</loc></url>`).join('')}</urlset>`;
    expect(() => assertSitemapContract(xml, urls)).not.toThrow();
    expect(() => assertSitemapContract(xml, [...urls, `${urls[1]}missing/`])).toThrow(/sitemap/i);
    expect(() => assertSitemapContract(xml.replace('</urlset>', `<url><loc>${urls[0]}</loc></url></urlset>`), urls)).toThrow(/duplicate/i);
  });
});

describe('deterministic dist budgets and top-level gate', () => {
  it('rejects unsafe dist roots and sanitizes root filesystem errors', async () => {
    const root = await tempRoot();
    const realDirectory = join(root, 'real-dist');
    const linkedDirectory = join(root, 'linked-dist');
    const plainFile = join(root, 'plain-file');
    const missingDirectory = join(root, 'missing-dist');
    await mkdir(realDirectory);
    await symlink(realDirectory, linkedDirectory, 'junction');
    await writeFile(plainFile, 'not a directory');

    await expect(listDistFiles(linkedDirectory)).rejects.toThrow(/root|symbolic|link/i);
    await expect(listDistFiles(plainFile)).rejects.toThrow(/root|directory/i);
    const missingError = await listDistFiles(missingDirectory).then(() => null, (error) => error);
    expect(missingError).toBeInstanceOf(Error);
    expect(missingError.message).toMatch(/^dist /);
    expect(missingError.message).not.toContain(root);
  });

  it('allows only exact routes, static assets and strictly named generated assets', () => {
    const contract = {
      expectedHtmlPaths: ['index.html', 'work/example/index.html'],
      staticPaths: ['work/example/image.webp', 'robots.txt'],
    };
    for (const path of [
      'index.html',
      'work/example/index.html',
      'work/example/image.webp',
      'robots.txt',
      '_astro/BaseLayout.C272rI9h.css',
      '_astro/runtime.abcdefgh.js',
    ]) {
      expect(() => assertAllowedDistReference(path, contract)).not.toThrow();
    }
    for (const path of [
      'notes.txt',
      'data.json',
      '_astro/BaseLayout.short.css',
      '_astro/nested/BaseLayout.C272rI9h.css',
    ]) {
      expect(() => assertAllowedDistReference(path, contract)).toThrow(/allow|reference/i);
    }
  });

  it('requires exactly one generated stylesheet on the home page', () => {
    expect(assertHomeStylesheetContract(['_astro/BaseLayout.C272rI9h.css'])).toBe('_astro/BaseLayout.C272rI9h.css');
    expect(() => assertHomeStylesheetContract([])).toThrow(/stylesheet/i);
    expect(() => assertHomeStylesheetContract([
      '_astro/BaseLayout.C272rI9h.css',
      '_astro/extra.abcdefgh.css',
    ])).toThrow(/stylesheet/i);
    expect(() => assertHomeStylesheetContract(['_astro/runtime.abcdefgh.js'])).toThrow(/stylesheet/i);
  });

  it('uses the documented 2.5 MiB home budget and rejects one byte over', () => {
    expect(HOME_INITIAL_BUDGET_BYTES).toBe(Math.floor(2.5 * 1024 * 1024));
    expect(() => assertInitialHomeBudget(HOME_INITIAL_BUDGET_BYTES)).not.toThrow();
    expect(() => assertInitialHomeBudget(HOME_INITIAL_BUDGET_BYTES + 1)).toThrow(/budget/i);
  });

  it('rejects an incomplete dist before publication', async () => {
    const root = await tempRoot();
    await mkdir(join(root, 'dist'));
    await writeFile(join(root, 'dist', 'index.html'), '<!doctype html><title>incomplete</title>');
    await expect(verifyDist({repoRoot: root})).rejects.toThrow(/catalog|HTML|dist/i);
  });
});
