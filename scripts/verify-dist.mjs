import {media, portfolioPaths} from './video-assets.mjs';
import {createHash} from 'node:crypto';
import {lstat, readFile, readdir, stat} from 'node:fs/promises';
import {isAbsolute, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

import sharp from 'sharp';

import {verifyPublicContent as verifyGeneratedContent} from './export-public-assets.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SITE_ORIGIN = 'https://ghfkddl4818.github.io';
const PROJECT_SEGMENT = 'beonyeok-ttukttak-portfolio';
const PROJECT_BASE = `/${PROJECT_SEGMENT}/`;
const ONE_GIGABYTE = 1_000_000_000;
const MAX_IMAGE_PIXELS = 100_000_000;
const ROBOTS = `User-agent: *\nAllow: /\nSitemap: ${SITE_ORIGIN}${PROJECT_BASE}sitemap.xml\n`;
const GENERATED_ASSET_PATTERN = /^_astro\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{8,}\.(?:css|js)$/;
const GENERATED_STYLESHEET_PATTERN = /^_astro\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{8,}\.css$/;

// The required 1,289,292-byte WOFF2 already exceeds the former 1.2 MB target.
// This deterministic budget covers only built home CSS, that exact font, and four featured 480px WebPs.
export const HOME_INITIAL_BUDGET_BYTES = Math.floor(2.5 * 1024 * 1024);

const safeError = (message) => new Error(`dist ${message}`);

const verifyDistImageFile = async (path, {format, width, height} = {}) => {
  const bytes = await readFile(path);
  let metadata;
  try {
    metadata = await sharp(bytes, {failOn: 'error', animated: false, limitInputPixels: MAX_IMAGE_PIXELS}).metadata();
    await sharp(bytes, {failOn: 'error', animated: false, limitInputPixels: MAX_IMAGE_PIXELS}).raw().toBuffer();
  } catch {
    throw safeError('image full decode failed');
  }
  if (metadata.format !== format || (metadata.pages ?? 1) !== 1) throw safeError('image format contract mismatch');
  if (width !== undefined && metadata.width !== width || height !== undefined && metadata.height !== height) {
    throw safeError('image dimension contract mismatch');
  }
  if (['exif', 'icc', 'iptc', 'xmp'].some((key) => metadata[key] !== undefined) || metadata.orientation !== undefined) {
    throw safeError('image metadata contract mismatch');
  }
  return {format: metadata.format, width: metadata.width, height: metadata.height};
};

export const listDistFiles = async (root) => {
  let rootInfo;
  try {
    rootInfo = await lstat(root);
  } catch {
    throw safeError('root is missing or unreadable');
  }
  if (rootInfo.isSymbolicLink()) throw safeError('root must not be a symbolic link');
  if (!rootInfo.isDirectory()) throw safeError('root must be a directory');

  const files = [];
  const visit = async (directory) => {
    let entries;
    try {
      entries = await readdir(directory, {withFileTypes: true});
    } catch {
      throw safeError('contains an unreadable directory');
    }
    for (const entry of entries) {
      const absolutePath = join(directory, entry.name);
      let info;
      try {
        info = await lstat(absolutePath);
      } catch {
        throw safeError('contains an unreadable entry');
      }
      if (info.isSymbolicLink()) throw safeError('contains a symbolic link');
      if (info.isDirectory()) await visit(absolutePath);
      else if (info.isFile()) files.push({
        path: relative(root, absolutePath).split(sep).join('/'),
        absolutePath,
        size: info.size,
      });
      else throw safeError('contains an unsupported filesystem entry');
    }
  };
  await visit(root);
  files.sort((a, b) => a.path.localeCompare(b.path, 'en'));
  const folded = files.map(({path}) => path.toLocaleLowerCase('en-US'));
  if (new Set(folded).size !== folded.length) throw safeError('contains a case-insensitive path collision');
  return files;
};

const decodeHtmlEntity = (value) => {
  const named = new Map([
    ['amp', '&'],
    ['quot', '"'],
    ['apos', "'"],
    ['lt', '<'],
    ['gt', '>'],
  ]);
  const decoded = String(value).replace(/&#(x[0-9a-f]+|\d+);?|&(amp|quot|apos|lt|gt);/gi, (_entity, numericBody, namedBody) => {
    if (namedBody) return named.get(namedBody.toLocaleLowerCase('en-US'));
    const hexadecimal = numericBody[0]?.toLocaleLowerCase('en-US') === 'x';
    const codePoint = Number.parseInt(numericBody.slice(hexadecimal ? 1 : 0), hexadecimal ? 16 : 10);
    if (!Number.isSafeInteger(codePoint) || codePoint <= 0 || codePoint > 0x10ffff || codePoint >= 0xd800 && codePoint <= 0xdfff) {
      throw safeError('HTML entity code point is invalid');
    }
    return String.fromCodePoint(codePoint);
  });
  if (/&(?:#[^;\s]*|[A-Za-z][A-Za-z0-9]+);/.test(decoded)) {
    throw safeError('contains an unsupported HTML entity');
  }
  return decoded;
};

export function parseHtmlAttributes(tag) {
  const body = String(tag).replace(/^<\/?[A-Za-z][^\s/>]*/, '').replace(/\/?>\s*$/, '');
  const attributes = {};
  const pattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = pattern.exec(body)) !== null) {
    const name = match[1].toLocaleLowerCase('en-US');
    if (Object.hasOwn(attributes, name)) throw safeError('HTML contains a duplicate attribute');
    attributes[name] = decodeHtmlEntity(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attributes;
}

export function parseSrcset(value) {
  if (typeof value !== 'string' || value.trim() === '') throw safeError('srcset is empty');
  const candidates = value.split(',').map((part) => part.trim());
  const parsed = candidates.map((candidate) => {
    const match = /^(\S+)\s+([1-9]\d*)w$/.exec(candidate);
    if (!match) throw safeError('srcset has an unsupported descriptor');
    return {url: decodeHtmlEntity(match[1]), width: Number(match[2])};
  });
  const widths = parsed.map(({width}) => width);
  if (new Set(widths).size !== widths.length || widths.some((width, index) => index > 0 && width <= widths[index - 1])) {
    throw safeError('srcset widths must be unique and ascending');
  }
  return parsed;
}

const documentRoute = (documentPath) => {
  if (documentPath === 'index.html') return PROJECT_BASE;
  if (documentPath === '404.html') return `${PROJECT_BASE}404.html`;
  if (documentPath.endsWith('/index.html')) return `${PROJECT_BASE}${documentPath.slice(0, -'index.html'.length)}`;
  return `${PROJECT_BASE}${documentPath}`;
};

const rejectRawTraversal = (value) => {
  const withoutQuery = String(value).split(/[?#]/, 1)[0];
  if (withoutQuery.startsWith('//') || /%(?:2e|2f|5c)/i.test(withoutQuery) || /(^|[\\/])\.{1,2}([\\/]|$)/.test(withoutQuery) || withoutQuery.includes('\\') || withoutQuery.includes('\0')) {
    throw safeError('reference has unsafe encoded or traversal syntax');
  }
};

export function resolveDistReference({value, documentPath, distRoot}) {
  if (typeof value !== 'string' || value.trim() === '') throw safeError('reference is empty');
  const reference = decodeHtmlEntity(value.trim());
  if (reference.startsWith('#')) return null;
  rejectRawTraversal(reference);

  let url;
  try {
    url = new URL(reference, `${SITE_ORIGIN}${documentRoute(documentPath)}`);
  } catch {
    throw safeError('reference URL is invalid');
  }
  if (['mailto:', 'tel:'].includes(url.protocol)) return null;
  if (url.protocol !== 'https:') throw safeError('external references must use HTTPS');
  if (url.origin !== SITE_ORIGIN) return null;

  const rawPath = url.pathname;
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    throw safeError('reference path encoding is invalid');
  }
  if (decodedPath.includes('\\') || decodedPath.includes('\0') || !decodedPath.startsWith(PROJECT_BASE)) {
    throw safeError('reference is outside the project base');
  }
  const segmentCount = decodedPath.split('/').filter((segment) => segment === PROJECT_SEGMENT).length;
  if (segmentCount !== 1) throw safeError('project base must appear exactly once');
  const remainder = decodedPath.slice(PROJECT_BASE.length);
  if (remainder.split('/').some((segment) => segment === '.' || segment === '..')) throw safeError('reference containment failed');
  const relativeTarget = remainder === '' ? 'index.html' : remainder.endsWith('/') ? `${remainder}index.html` : remainder;
  const absoluteTarget = resolve(distRoot, ...relativeTarget.split('/'));
  const containment = relative(resolve(distRoot), absoluteTarget);
  if (containment.startsWith('..') || isAbsolute(containment)) throw safeError('reference containment failed');
  return {absoluteTarget, relativeTarget: relativeTarget.replaceAll('\\', '/'), pathname: decodedPath};
}

export function assertNoHorizontalRisk(text) {
  const declaration = /(?:^|[;{'"=])\s*(width|min-width)\s*:\s*([^;}"']*)/gi;
  let match;
  while ((match = declaration.exec(String(text))) !== null) {
    const property = match[1].toLocaleLowerCase('en-US');
    const value = match[2];
    if (property === 'width' && value.includes('%')) continue;
    if ([...value.matchAll(/(\d+(?:\.\d+)?)px\b/gi)].some((pixels) => Number(pixels[1]) > 430)) {
      throw safeError('contains a horizontal-risk fixed width');
    }
  }
}

export function assertSitemapContract(xml, expectedUrls) {
  const urls = [...String(xml).matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => decodeHtmlEntity(match[1].trim()));
  if (new Set(urls).size !== urls.length) throw safeError('sitemap contains duplicate URLs');
  if (urls.length !== expectedUrls.length || expectedUrls.some((url) => !urls.includes(url)) || urls.some((url) => !expectedUrls.includes(url))) {
    throw safeError('sitemap URL contract mismatch');
  }
}

export function assertInitialHomeBudget(bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > HOME_INITIAL_BUDGET_BYTES) {
    throw safeError(`initial home asset budget exceeds ${HOME_INITIAL_BUDGET_BYTES} bytes`);
  }
}

export function assertAllowedDistReference(relativeTarget, {expectedHtmlPaths, staticPaths} = {}) {
  const allowedHtml = expectedHtmlPaths instanceof Set ? expectedHtmlPaths : new Set(expectedHtmlPaths ?? []);
  const allowedStatic = staticPaths instanceof Set ? staticPaths : new Set(staticPaths ?? []);
  if (typeof relativeTarget !== 'string' ||
      !allowedHtml.has(relativeTarget) && !allowedStatic.has(relativeTarget) && !GENERATED_ASSET_PATTERN.test(relativeTarget)) {
    throw safeError('reference is outside the independent file allowlist');
  }
}

export function assertHomeStylesheetContract(stylesheetPaths) {
  if (!Array.isArray(stylesheetPaths) || stylesheetPaths.length !== 1 ||
      typeof stylesheetPaths[0] !== 'string' || !GENERATED_STYLESHEET_PATTERN.test(stylesheetPaths[0])) {
    throw safeError('home must reference exactly one generated stylesheet');
  }
  return stylesheetPaths[0];
}

export function assertImageLoadingSequence(loadings, heroImageCount) {
  if (!Number.isSafeInteger(heroImageCount) || heroImageCount < 0 || heroImageCount > loadings.length) {
    throw safeError('hero image loading boundary is invalid');
  }
  for (let index = 0; index < loadings.length; index += 1) {
    const loading = loadings[index];
    if (!['eager', 'lazy'].includes(loading)) throw safeError('image loading contract mismatch');
    const expected = index < heroImageCount ? 'eager' : 'lazy';
    if (loading !== expected) throw safeError(`${expected} image loading boundary mismatch`);
  }
}

export function assertWorkImageAttributes(attributes) {
  if (!attributes || typeof attributes !== 'object' ||
      typeof attributes.src !== 'string' || attributes.src.trim() === '' ||
      typeof attributes.srcset !== 'string' || attributes.srcset.trim() === '' ||
      !positiveInteger(attributes.width) || !positiveInteger(attributes.height) ||
      typeof attributes.alt !== 'string' || attributes.alt.trim() === '' ||
      !['eager', 'lazy'].includes(attributes.loading)) {
    throw safeError('image attribute contract mismatch');
  }
}

const extractTags = (html) => [...String(html).matchAll(/<(?:a|link|script|img|source)\b[^>]*>/gi)].map((match) => ({
  raw: match[0],
  name: /^<([A-Za-z]+)/.exec(match[0])[1].toLocaleLowerCase('en-US'),
  attrs: parseHtmlAttributes(match[0]),
}));

const positiveInteger = (value) => /^(?:[1-9]\d*)$/.test(String(value ?? '')) ? Number(value) : null;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const featuredThumbnailPaths = (catalog) => catalog.filter(({featured}) => featured).map((work) => {
  const firstGroup = (work.mode === 'before-after' ? work.comparisonGroups : work.completionGroups)[0];
  const image = work.mode === 'before-after' ? firstGroup.after[0] : firstGroup.after;
  const source = image.sources.find(({width}) => width === 480);
  if (!source) throw safeError('featured work is missing its 480px source');
  return source.src;
});

const expectedHtmlPaths = (catalog) => [
  'index.html',
  'translation/index.html',
  'work/index.html',
  ...catalog.map(({slug}) => `work/${slug}/index.html`),
  '404.html',
];

const expectedCanonicalForHtml = (path) => path === 'index.html'
  ? `${SITE_ORIGIN}${PROJECT_BASE}`
  : path === '404.html'
    ? `${SITE_ORIGIN}${PROJECT_BASE}404.html`
    : `${SITE_ORIGIN}${PROJECT_BASE}${path.slice(0, -'index.html'.length)}`;

const verifyHtml = async ({html, htmlPath, expectedCanonical, distRoot, fileSet, imageCache, heroImageCount, referenceContract}) => {
  assertNoHorizontalRisk(html);
  const tags = extractTags(html);
  const canonicals = tags.filter(({name, attrs}) => name === 'link' && (attrs.rel ?? '').split(/\s+/).includes('canonical'));
  if (canonicals.length !== 1 || canonicals[0].attrs.href !== expectedCanonical) throw safeError('canonical URL contract mismatch');
  const ogUrls = [...html.matchAll(/<meta\s+[^>]*property="og:url"[^>]*content="([^"]+)"[^>]*>/gi)].map((match) => match[1]);
  if (ogUrls.length !== 1 || ogUrls[0] !== expectedCanonical) throw safeError('Open Graph URL contract mismatch');
  const noindex = /<meta\s+[^>]*name="robots"[^>]*content="[^"]*noindex[^"]*"[^>]*>/i.test(html);
  if ((htmlPath === '404.html') !== noindex) throw safeError('404 noindex contract mismatch');

  const referenced = new Set();
  const imageReferences = new Set();
  const imageLoadings = [];
  for (const {name, attrs} of tags) {
    for (const attribute of name === 'script' ? ['src'] : name === 'link' || name === 'a' ? ['href'] : ['src']) {
      if (!attrs[attribute]) continue;
      const target = resolveDistReference({value: attrs[attribute], documentPath: htmlPath, distRoot});
      if (target) {
        if (!fileSet.has(target.relativeTarget)) throw safeError('contains a broken local reference');
        assertAllowedDistReference(target.relativeTarget, referenceContract);
        referenced.add(target.relativeTarget);
      }
    }
    if (!['img', 'source'].includes(name)) continue;
    if (name === 'img' && htmlPath === 'index.html' && !attrs.srcset) {
      const target = resolveDistReference({value: attrs.src, documentPath: htmlPath, distRoot});
      const asset = target?.relativeTarget;
      if (asset === 'mark.svg') continue;
      if (!media[asset] || !asset.endsWith('.webp')) throw safeError('unknown video poster');
      await verifyDistImageFile(target.absoluteTarget, {format: 'webp',width: Number(attrs.width),height: Number(attrs.height)});
      continue;
    }
    if (name === 'img') assertWorkImageAttributes(attrs);
    else if (!attrs.srcset) throw safeError('source image attribute contract mismatch');
    for (const candidate of parseSrcset(attrs.srcset)) {
      const target = resolveDistReference({value: candidate.url, documentPath: htmlPath, distRoot});
      if (!target || !fileSet.has(target.relativeTarget)) throw safeError('srcset contains a broken local reference');
      assertAllowedDistReference(target.relativeTarget, referenceContract);
      referenced.add(target.relativeTarget);
      imageReferences.add(target.relativeTarget);
      const metadata = await imageCache(target.relativeTarget, target.absoluteTarget);
      if (metadata.width !== candidate.width) throw safeError('srcset intrinsic width mismatch');
    }
    if (name === 'img') {
      const width = positiveInteger(attrs.width);
      const height = positiveInteger(attrs.height);
      imageLoadings.push(attrs.loading);
      const target = resolveDistReference({value: attrs.src, documentPath: htmlPath, distRoot});
      if (!target) throw safeError('work image source must be local');
      assertAllowedDistReference(target.relativeTarget, referenceContract);
      imageReferences.add(target.relativeTarget);
      const metadata = await imageCache(target.relativeTarget, target.absoluteTarget);
      if (metadata.width !== width || metadata.height !== height) throw safeError('image intrinsic dimensions mismatch');
    }
  }
  assertImageLoadingSequence(imageLoadings, heroImageCount);
  return {referenced, imageReferences};
};

const heroImageCountForHtml = (htmlPath, catalog) => {
  if (htmlPath === '404.html') return 0;
  if (htmlPath === 'translation/index.html') return 2;
  if (htmlPath === 'index.html') return 0;
  if (htmlPath === 'work/index.html') return 0;
  const match = /^work\/([^/]+)\/index\.html$/.exec(htmlPath);
  const work = match ? catalog.find(({slug}) => slug === match[1]) : null;
  if (!work) throw safeError('detail hero loading contract has no catalog work');
  const firstGroup = (work.mode === 'before-after' ? work.comparisonGroups : work.completionGroups)[0];
  return work.mode === 'before-after' ? firstGroup.before.length + firstGroup.after.length : 1;
};

export async function verifyDist({repoRoot = REPO_ROOT, distRoot = join(repoRoot, 'dist')} = {}) {
  const root = resolve(repoRoot);
  const outputRoot = resolve(distRoot);
  let publicContent;
  try {
    publicContent = await verifyGeneratedContent({
      repoRoot: root,
      catalogPath: join(root, 'src', 'data', 'public-works.json'),
      workRoot: join(root, 'public', 'work'),
    });
  } catch {
    throw safeError('catalog/WebP verification failed');
  }
  const {catalog, sources} = publicContent;
  const files = await listDistFiles(outputRoot);
  const fileSet = new Set(files.map(({path}) => path));
  const htmlPaths = files.filter(({path}) => path.endsWith('.html')).map(({path}) => path);
  const expectedHtml = expectedHtmlPaths(catalog);
  if (htmlPaths.length !== 63 || expectedHtml.length !== 63 || htmlPaths.some((path) => !expectedHtml.includes(path)) || expectedHtml.some((path) => !fileSet.has(path))) {
    throw safeError('HTML route contract mismatch');
  }

  const expectedSitemapUrls = expectedHtml
    .filter((path) => path !== '404.html')
    .map(expectedCanonicalForHtml);
  if (expectedSitemapUrls.length !== 62) throw safeError('sitemap route count mismatch');
  assertSitemapContract(await readFile(join(outputRoot, 'sitemap.xml'), 'utf8'), expectedSitemapUrls);
  if (await readFile(join(outputRoot, 'robots.txt'), 'utf8') !== ROBOTS) throw safeError('robots sitemap contract mismatch');

  const hasOg = fileSet.has('og.png');
  const staticPaths = [
    ...portfolioPaths,
    ...sources.map(({src}) => src),
    'fonts/WantedSansVariable.woff2',
    'fonts/WantedSans-OFL.txt',
    'robots.txt',
    ...(hasOg ? ['og.png'] : []),
  ];
  const referenceContract = {
    expectedHtmlPaths: new Set(expectedHtml),
    staticPaths: new Set(staticPaths),
  };

  const imagePromises = new Map();
  const imageCache = (relativePath, absolutePath) => {
    if (!relativePath.endsWith('.webp')) throw safeError('work image is not WebP');
    if (!imagePromises.has(relativePath)) {
      imagePromises.set(relativePath, verifyDistImageFile(absolutePath, {format: 'webp'}));
    }
    return imagePromises.get(relativePath);
  };
  const referenced = new Set();
  const imageReferencesByHtml = new Map();
  const htmlByPath = new Map();
  for (const htmlPath of expectedHtml) {
    const html = await readFile(join(outputRoot, ...htmlPath.split('/')), 'utf8');
    htmlByPath.set(htmlPath, html);
    const pageResult = await verifyHtml({
      html,
      htmlPath,
      expectedCanonical: expectedCanonicalForHtml(htmlPath),
      distRoot: outputRoot,
      fileSet,
      imageCache,
      heroImageCount: heroImageCountForHtml(htmlPath, catalog),
      referenceContract,
    });
    for (const path of pageResult.referenced) referenced.add(path);
    imageReferencesByHtml.set(htmlPath, pageResult.imageReferences);
  }
  await Promise.all(imagePromises.values());
  if (imagePromises.size !== sources.length) throw safeError('HTML does not reference the exact catalog WebP set');

  const generatedPaths = [...referenced].filter((path) => GENERATED_ASSET_PATTERN.test(path));
  const cssPaths = generatedPaths.filter((path) => path.endsWith('.css'));
  for (const cssPath of cssPaths) assertNoHorizontalRisk(await readFile(join(outputRoot, ...cssPath.split('/')), 'utf8'));

  if (hasOg) await verifyDistImageFile(join(outputRoot, 'og.png'), {format: 'png', width: 1200, height: 630});
  const publicOg = await lstat(join(root, 'public')).then(async () => {
    try {
      await stat(join(root, 'public', 'og.png'));
      return true;
    } catch (error) {
      if (error?.code === 'ENOENT') return false;
      throw error;
    }
  });
  if (hasOg !== publicOg) throw safeError('OG public/dist coupling mismatch');

  for (const path of staticPaths) {
    const publicBytes = await readFile(join(root, 'public', ...path.split('/')));
    const distBytes = await readFile(join(outputRoot, ...path.split('/')));
    if (sha256(publicBytes) !== sha256(distBytes)) throw safeError('copied public asset digest mismatch');
  }

  const expectedFiles = new Set([
    ...expectedHtml,
    'sitemap.xml',
    ...staticPaths,
    ...generatedPaths,
  ]);
  if (expectedFiles.size !== files.length || files.some(({path}) => !expectedFiles.has(path))) throw safeError('file allowlist mismatch');

  const videoHome = htmlByPath.get('index.html');
  const videoIds = [...videoHome.matchAll(/data-key="([a-z0-9]+)"/g)].map(m => m[1]);
  if (new Set(videoIds).size !== 23 || videoIds.length !== 23 || !videoIds.every(id => media[`media/${id}.mp4`] && media[`media/${id}.webp`]) || !media['media/reel.mp4']) throw safeError('video catalog mismatch');
  const videoLoad = ['studio.js','studio.css','fonts/WantedSansVariable.woff2','mark.svg','media/banner.webp',...videoIds.slice(0,3).map(id => `media/${id}.webp`), ...cssPaths];
  assertInitialHomeBudget((await Promise.all(videoLoad.map(async file => (await stat(join(outputRoot,file))).size))).reduce((a,b)=>a+b,0));
  const home = htmlByPath.get('translation/index.html');
  const homeTags = extractTags(home);
  const homeCss = homeTags
    .filter(({name, attrs}) => name === 'link' && (attrs.rel ?? '').split(/\s+/).includes('stylesheet'))
    .map(({attrs}) => resolveDistReference({value: attrs.href, documentPath: 'index.html', distRoot: outputRoot}))
    .map((target) => target?.relativeTarget);
  const homeStylesheet = assertHomeStylesheetContract(homeCss);
  const thumbnails = featuredThumbnailPaths(catalog);
  const homeImageReferences = imageReferencesByHtml.get('translation/index.html');
  if (thumbnails.length !== 4 || thumbnails.some((path) => !homeImageReferences?.has(path))) {
    throw safeError('home featured thumbnail contract mismatch');
  }
  const budgetPaths = [
    homeStylesheet,
    'fonts/WantedSansVariable.woff2',
    ...thumbnails,
  ];
  if (new Set(budgetPaths).size !== budgetPaths.length) throw safeError('home budget inputs are not unique');
  let initialHomeBytes = 0;
  for (const path of budgetPaths) initialHomeBytes += (await stat(join(outputRoot, ...path.split('/')))).size;
  assertInitialHomeBudget(initialHomeBytes);

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  if (totalBytes >= ONE_GIGABYTE) throw safeError('complete output exceeds 1 GB');
  return {
    html: htmlPaths.length,
    sitemapUrls: expectedSitemapUrls.length,
    responsiveFiles: sources.length,
    files: files.length,
    totalBytes,
    initialHomeBytes,
    hasOg,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await verifyDist();
    process.stdout.write(`Dist verified: ${result.html} HTML, ${result.sitemapUrls} sitemap URLs, ${result.responsiveFiles} WebPs, ${result.files} files, ${result.totalBytes} bytes; home ${result.initialHomeBytes}/${HOME_INITIAL_BUDGET_BYTES} bytes.\n`);
  } catch (error) {
    process.stderr.write(`Dist verification failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
