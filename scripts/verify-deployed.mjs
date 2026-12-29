import {createHash, randomUUID as createRandomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

import {PublicCatalogSchema} from './catalog-schema.mjs';
import {assertPublishedSafeBytes, scanArtifactBytes} from './verify-public-security.mjs';
import {assertSitemapContract, parseHtmlAttributes, parseSrcset} from './verify-dist.mjs';

export const EXPECTED_ORIGIN = 'https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/';
const EXPECTED_HOST_ORIGIN = 'https://ghfkddl4818.github.io';
const EXPECTED_BASE_PATH = '/beonyeok-ttukttak-portfolio/';
const INSTAGRAM_URL = 'https://www.instagram.com/beonyeok.ttukttak/';
const VIDEO_KAKAO_URL = 'https://open.kakao.com/o/s4ocAs3i';
const KAKAO_URL = 'https://open.kakao.com/o/suADshri';
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_OVERALL_TIMEOUT_MS = 10 * 60_000;
const MAX_OVERALL_TIMEOUT_MS = 15 * 60_000;
const DEFAULT_MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 128 * 1024 * 1024;
const DEFAULT_CONCURRENCY = 6;
const MAX_REQUESTS = 900; // 657 images, 63 HTML pages, shared assets and redirects.
const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const TEXT_MEDIA_TYPES = new Set(['application/javascript', 'application/json', 'application/xml']);

const fingerprint = (value) => createHash('sha256').update(String(value)).digest('hex').slice(0, 12);
const deployedError = (kind, identity = '') => new Error(`deployed ${kind} failure [${fingerprint(identity)}]`);

export function normalizeOrigin(input) {
  if (typeof input !== 'string' || input !== EXPECTED_ORIGIN) throw deployedError('origin', 'exact-origin');
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    throw deployedError('origin', 'parse-origin');
  }
  if (parsed.protocol !== 'https:' || parsed.origin !== EXPECTED_HOST_ORIGIN || parsed.pathname !== EXPECTED_BASE_PATH ||
      parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw deployedError('origin', 'origin-components');
  }
  return parsed.href;
}

export function parseCli(argv) {
  if (!Array.isArray(argv) || argv.length !== 2 || argv[0] !== '--origin' || typeof argv[1] !== 'string') {
    throw deployedError('argument', 'origin-argument');
  }
  return {origin: normalizeOrigin(argv[1])};
}

const decodeEntity = (match, hex, decimal, named) => {
  if (hex) {
    const value = Number.parseInt(hex, 16);
    return Number.isInteger(value) && value <= 0x10ffff ? String.fromCodePoint(value) : match;
  }
  if (decimal) {
    const value = Number.parseInt(decimal, 10);
    return Number.isInteger(value) && value <= 0x10ffff ? String.fromCodePoint(value) : match;
  }
  return ({amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', sol: '/'}[named?.toLowerCase()] ?? match);
};

const decodeReferenceEntities = (value) => value.replace(
  /&#x([0-9a-f]+);?|&#([0-9]+);?|&(amp|quot|apos|lt|gt|sol);/gi,
  decodeEntity,
);

const assertIntegerOption = (value, {name, min = 1, max}) => {
  if (!Number.isInteger(value) || value < min || (max !== undefined && value > max)) {
    throw deployedError('option', name);
  }
  return value;
};

const safeReference = (rawValue, {documentUrl, origin, kind}) => {
  if (typeof rawValue !== 'string' || rawValue.length === 0 || rawValue.length > 4096) {
    throw deployedError('reference', 'reference-length');
  }
  const value = decodeReferenceEntities(rawValue.trim());
  if (!value || /[\u0000-\u001f\u007f]/u.test(value) || value.includes('\\') || value.includes('%') || value.startsWith('//')) {
    throw deployedError('reference', 'reference-bytes');
  }
  if (value.startsWith('#')) return null;

  let resolved;
  try {
    resolved = new URL(value, documentUrl);
  } catch {
    throw deployedError('reference', 'reference-parse');
  }
  if (resolved.username || resolved.password || resolved.search || resolved.hash) {
    throw deployedError('reference', 'reference-components');
  }
  if (resolved.origin !== new URL(origin).origin) {
    if (kind === 'navigation' && [INSTAGRAM_URL, KAKAO_URL, VIDEO_KAKAO_URL, "https://commons.wikimedia.org/wiki/File:Fantastic_Contraption_-_Greg's_Monorail_Hugger.webm", 'https://creativecommons.org/licenses/by-sa/3.0/'].includes(resolved.href)) return null;
    throw deployedError('reference', 'cross-origin-reference');
  }
  if (!resolved.pathname.startsWith(EXPECTED_BASE_PATH) || resolved.pathname.includes('//')) {
    throw deployedError('reference', 'reference-base');
  }
  const relative = resolved.pathname.slice(EXPECTED_BASE_PATH.length);
  if (relative.includes(EXPECTED_BASE_PATH.slice(1)) || relative.split('/').some((segment) => segment === '.' || segment === '..')) {
    throw deployedError('reference', 'reference-containment');
  }
  return resolved.href;
};

const tagAttributes = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))]
  .map((match) => ({tag: match[0], attributes: Object.fromEntries(Object.entries(parseHtmlAttributes(match[0])).map(([key, value]) => [key.toLowerCase(), value]))}));

export function collectHtmlReferences(html, {documentUrl, origin}) {
  if (typeof html !== 'string') throw deployedError('reference', 'html-type');
  const references = new Map();
  const add = (raw, kind) => {
    const url = safeReference(raw, {documentUrl, origin, kind});
    if (url) references.set(url, {url, kind});
  };

  for (const {attributes} of tagAttributes(html, 'a')) {
    if (attributes.href) add(attributes.href, 'navigation');
  }
  for (const {attributes} of tagAttributes(html, 'link')) {
    const rel = (attributes.rel ?? '').toLowerCase().split(/\s+/);
    if (attributes.href && !rel.includes('canonical')) add(attributes.href, 'asset');
  }
  for (const name of ['script', 'img', 'source']) {
    for (const {attributes} of tagAttributes(html, name)) {
      if (attributes.src) add(attributes.src, 'asset');
      if (attributes.srcset) {
        let sources;
        try {
          sources = parseSrcset(attributes.srcset);
        } catch {
          throw deployedError('reference', 'srcset-parse');
        }
        const withinSrcset = new Set();
        for (const source of sources) {
          const url = safeReference(source.url, {documentUrl, origin, kind: 'asset'});
          if (!url || withinSrcset.has(url)) throw deployedError('duplicate-reference', 'srcset-duplicate');
          withinSrcset.add(url);
          references.set(url, {url, kind: 'asset'});
        }
      }
    }
  }
  for (const {attributes} of tagAttributes(html, 'meta')) {
    if ((attributes.property ?? '').toLowerCase() === 'og:image' && attributes.content) add(attributes.content, 'asset');
  }
  return [...references.values()];
}

export function collectCssReferences(css, {documentUrl, origin}) {
  if (typeof css !== 'string') throw deployedError('reference', 'css-type');
  const matches = [];
  for (const match of css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) matches.push({index: match.index, value: match[2]});
  for (const match of css.matchAll(/@import\s+(['"])(.*?)\1/gi)) matches.push({index: match.index, value: match[2]});
  matches.sort((a, b) => a.index - b.index);
  const urls = [];
  const seen = new Set();
  for (const {value} of matches) {
    if (/^data:/i.test(value)) throw deployedError('reference', 'data-reference');
    const url = safeReference(value, {documentUrl, origin, kind: 'asset'});
    if (!url || seen.has(url)) throw deployedError('duplicate-reference', 'css-duplicate');
    seen.add(url);
    urls.push(url);
  }
  return urls;
}

const collectJsReferences = (javascript, {documentUrl, origin}) => {
  const references = [];
  const seen = new Set();
  const expression = /(?:import\s*(?:[^'";]*?\sfrom\s*)?|export\s+[^'";]*?\sfrom\s*|import\s*\()\s*(['"])([^'"]+)\1/gi;
  for (const match of javascript.matchAll(expression)) {
    const url = safeReference(match[2], {documentUrl, origin, kind: 'asset'});
    if (!url || seen.has(url)) throw deployedError('duplicate-reference', 'js-duplicate');
    seen.add(url);
    references.push(url);
  }
  return references;
};

const strictContentType = (rawValue, expected, identity) => {
  if (typeof rawValue !== 'string' || !rawValue || rawValue.includes(',')) throw deployedError('content-type', identity);
  const parts = rawValue.split(';').map((part) => part.trim()).filter(Boolean);
  const mediaType = parts.shift()?.toLowerCase();
  if (!expected.includes(mediaType)) throw deployedError('content-type', identity);
  const parameters = new Set();
  for (const part of parts) {
    const match = /^([a-z0-9-]+)=(?:"([^"]+)"|([^\s]+))$/i.exec(part);
    if (!match || match[1].toLowerCase() !== 'charset' || parameters.has('charset') || (match[2] ?? match[3]).toLowerCase() !== 'utf-8') {
      throw deployedError('content-type', identity);
    }
    parameters.add('charset');
  }
  if (!mediaType.startsWith('text/') && !['application/json', 'application/javascript', 'application/xml'].includes(mediaType) && parts.length) {
    throw deployedError('content-type', identity);
  }
  return mediaType;
};

const extensionFor = (pathname) => {
  const name = pathname.slice(pathname.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot).toLowerCase();
};

const expectedTypesFor = (url) => {
  const pathname = new URL(url).pathname;
  if (pathname.endsWith('/') || pathname.endsWith('.html')) return ['text/html'];
  const extension = extensionFor(pathname);
  return ({
    '.xml': ['application/xml', 'text/xml'],
    '.txt': ['text/plain'],
    '.css': ['text/css'],
    '.js': ['text/javascript', 'application/javascript'],
    '.json': ['application/json'],
    '.webp': ['image/webp'],
    '.png': ['image/png'],
    '.svg': ['image/svg+xml'],
    '.woff2': ['font/woff2'],
  })[extension] ?? (() => { throw deployedError('content-type', 'unknown-extension'); })();
};

const resourceContractFor = (url) => {
  const expectedTypes = expectedTypesFor(url);
  return {expectedTypes, identity: expectedTypes.join('|')};
};

const createDeadline = ({timeoutMs, identity, parentSignal}) => {
  const controller = new AbortController();
  let disposed = false;
  let deadlineError = null;
  let rejectDeadline;
  const deadlinePromise = new Promise((_resolve, reject) => {
    rejectDeadline = reject;
  });
  void deadlinePromise.catch(() => {});

  const expire = (reason) => {
    if (disposed || deadlineError) return;
    deadlineError = reason instanceof Error && reason.message.startsWith('deployed ')
      ? reason
      : deployedError('timeout', identity);
    controller.abort(deadlineError);
    rejectDeadline(deadlineError);
  };
  const timer = setTimeout(() => expire(), timeoutMs);
  const onParentAbort = () => expire(parentSignal?.reason);
  if (parentSignal?.aborted) onParentAbort();
  else parentSignal?.addEventListener('abort', onParentAbort, {once: true});

  return {
    signal: controller.signal,
    async race(operation, requestIdentity) {
      try {
        return await Promise.race([Promise.resolve(operation), deadlinePromise]);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('deployed ')) throw error;
        if (deadlineError) throw deadlineError;
        throw deployedError('request', requestIdentity);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
      if (!controller.signal.aborted) controller.abort();
    },
  };
};

const cancelResponseBody = async (response) => {
  try {
    await response?.body?.cancel?.();
  } catch {
    // Cancellation is best-effort and must never expose response details.
  }
};

const requestWithRedirects = async (url, context, deadline, requestedContract) => {
  let current = url;
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    context.requests += 1;
    if (context.requests > MAX_REQUESTS) throw deployedError('request-limit', 'request-count');
    const response = await deadline.race(
      Promise.resolve().then(() => context.fetchImpl(current, {
        method: 'GET',
        redirect: 'manual',
        signal: deadline.signal,
        headers: {accept: '*/*'},
      })),
      'fetch',
    );
    if (!response || !Number.isInteger(response.status) || !response.headers) {
      await cancelResponseBody(response);
      throw deployedError('response', 'response-shape');
    }
    if (response.url && response.url !== current) {
      await cancelResponseBody(response);
      throw deployedError('redirect', 'implicit-redirect');
    }
    if (!REDIRECT_STATUSES.has(response.status)) return {response, finalUrl: current};
    if (redirectCount === MAX_REDIRECTS) {
      await cancelResponseBody(response);
      throw deployedError('redirect-limit', 'redirect-count');
    }
    const location = response.headers.get('location');
    if (!location) {
      await cancelResponseBody(response);
      throw deployedError('redirect', 'redirect-location');
    }
    let next;
    try {
      next = safeReference(location, {documentUrl: current, origin: context.origin, kind: 'asset'});
      if (!next || resourceContractFor(next).identity !== requestedContract.identity) {
        throw deployedError('redirect', 'redirect-contract');
      }
    } catch (error) {
      await cancelResponseBody(response);
      throw error;
    }
    await cancelResponseBody(response);
    current = next;
  }
  throw deployedError('redirect-limit', 'redirect-unreachable');
};

const readBoundedBody = async (response, context, identity, deadline) => {
  const lengthHeader = response.headers.get('content-length');
  if (lengthHeader !== null) {
    if (!/^\d+$/.test(lengthHeader) || Number(lengthHeader) > context.maxResponseBytes) {
      throw deployedError('response-size', identity);
    }
  }
  const chunks = [];
  let responseBytes = 0;
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    try {
      while (true) {
        const {done, value} = await deadline.race(reader.read(), 'body');
        if (done) break;
        const chunk = Buffer.from(value);
        responseBytes += chunk.length;
        context.totalBytes += chunk.length;
        if (responseBytes > context.maxResponseBytes || context.totalBytes > context.maxTotalBytes) {
          throw deployedError('response-size', identity);
        }
        chunks.push(chunk);
      }
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    } finally {
      try {
        reader.releaseLock?.();
      } catch {
        // A canceled stream can already have released its lock.
      }
    }
  } else if (typeof response.arrayBuffer === 'function') {
    const buffer = Buffer.from(await deadline.race(response.arrayBuffer(), 'body'));
    responseBytes = buffer.length;
    context.totalBytes += buffer.length;
    if (responseBytes > context.maxResponseBytes || context.totalBytes > context.maxTotalBytes) throw deployedError('response-size', identity);
    chunks.push(buffer);
  } else {
    throw deployedError('response', 'body-shape');
  }
  return Buffer.concat(chunks, responseBytes);
};

const remoteArtifactPath = (url) => {
  const relative = new URL(url).pathname.slice(EXPECTED_BASE_PATH.length);
  if (relative.startsWith('work/') || relative === 'og.png' || relative.startsWith('fonts/')) return `public/${relative}`;
  return `dist/${relative || 'index.html'}`;
};

const inspectResponseBytes = async ({url, bytes, mediaType, context}) => {
  try {
    if (['image/webp', 'image/png', 'font/woff2'].includes(mediaType)) {
      await scanArtifactBytes({
        path: remoteArtifactPath(url),
        bytes,
        scope: 'published',
        published: true,
        verifyBinary: context.verifyBinary,
      });
    } else {
      assertPublishedSafeBytes(bytes, {scope: 'published', identity: new URL(url).pathname});
    }
  } catch {
    throw deployedError('response-policy', 'response-policy');
  }
};

const decodeTextResponse = (bytes) => {
  try {
    return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    throw deployedError('utf-8', 'response-text');
  }
};

const getResource = async (url, context, {status = 200, inspect = true} = {}) => {
  const requestedContract = resourceContractFor(url);
  const deadline = createDeadline({timeoutMs: context.timeoutMs, identity: 'resource', parentSignal: context.overallSignal});
  let response;
  try {
    const result = await requestWithRedirects(url, context, deadline, requestedContract);
    ({response} = result);
    if (response.status !== status) throw deployedError(status === 404 ? 'missing-404' : 'status', 'response-status');
    const mediaType = strictContentType(response.headers.get('content-type'), requestedContract.expectedTypes, 'response-content-type');
    const bytes = await readBoundedBody(response, context, 'response-body', deadline);
    const text = mediaType.startsWith('text/') || TEXT_MEDIA_TYPES.has(mediaType) ? decodeTextResponse(bytes) : null;
    if (inspect) await inspectResponseBytes({url, bytes, mediaType, context});
    return {url, finalUrl: result.finalUrl, mediaType, bytes, text};
  } catch (error) {
    await cancelResponseBody(response);
    throw error;
  } finally {
    deadline.dispose();
  }
};

const mapLimit = async (items, limit, operation) => {
  const results = new Array(items.length);
  let cursor = 0;
  const worker = async () => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await operation(items[index], index);
    }
  };
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, worker));
  return results;
};

const oneAttribute = (html, {tag, key, value, attribute, identity}) => {
  const matches = tagAttributes(html, tag).filter(({attributes}) => (attributes[key] ?? '').toLowerCase() === value);
  if (matches.length !== 1 || !matches[0].attributes[attribute]) throw deployedError('metadata', identity);
  return matches[0].attributes[attribute];
};

const verifyHtmlMetadata = (html, {canonical, origin, is404}) => {
  const canonicalLinks = tagAttributes(html, 'link').filter(({attributes}) => (attributes.rel ?? '').toLowerCase().split(/\s+/).includes('canonical'));
  if (canonicalLinks.length !== 1 || canonicalLinks[0].attributes.href !== canonical) throw deployedError('canonical', 'canonical');
  const ogUrl = oneAttribute(html, {tag: 'meta', key: 'property', value: 'og:url', attribute: 'content', identity: 'og-url'});
  const ogImage = oneAttribute(html, {tag: 'meta', key: 'property', value: 'og:image', attribute: 'content', identity: 'og-image'});
  const ogTitle = oneAttribute(html, {tag: 'meta', key: 'property', value: 'og:title', attribute: 'content', identity: 'og-title'});
  const ogDescription = oneAttribute(html, {tag: 'meta', key: 'property', value: 'og:description', attribute: 'content', identity: 'og-description'});
  if (ogUrl !== canonical || ogImage !== `${origin}${canonical===origin?'media/share.webp':'og.png'}` || !ogTitle.trim() || !ogDescription.trim()) throw deployedError('metadata', 'og-contract');
  if (is404) {
    const robots = tagAttributes(html, 'meta').filter(({attributes}) => (attributes.name ?? '').toLowerCase() === 'robots');
    if (robots.length !== 1 || !(robots[0].attributes.content ?? '').toLowerCase().split(/[\s,]+/).includes('noindex')) {
      throw deployedError('metadata', '404-noindex');
    }
  }
  safeReference(ogImage, {documentUrl: canonical, origin, kind: 'asset'});
  return ogImage;
};

const catalogImages = (catalog) => catalog.flatMap((work) => work.mode === 'before-after'
  ? work.comparisonGroups.flatMap((group) => [...group.before, ...group.after])
  : work.completionGroups.map((group) => group.after));

const loadCatalog = async (provided) => {
  let value = provided;
  let bytes;
  try {
    if (value === undefined) {
      bytes = await readFile(new URL('../src/data/public-works.json', import.meta.url));
      assertPublishedSafeBytes(bytes, {scope: 'published', identity: 'public-catalog'});
      value = JSON.parse(bytes.toString('utf8'));
    } else {
      bytes = Buffer.from(JSON.stringify(value));
      assertPublishedSafeBytes(bytes, {scope: 'published', identity: 'public-catalog'});
    }
    return PublicCatalogSchema.parse(value);
  } catch {
    throw deployedError('catalog', 'public-catalog');
  }
};

const parsePublicJson = (text) => {
  try {
    return PublicCatalogSchema.parse(JSON.parse(text));
  } catch {
    throw deployedError('catalog', 'remote-public-catalog');
  }
};

export async function verifyDeployed({
  origin,
  fetchImpl = globalThis.fetch,
  catalog: providedCatalog,
  randomUUID = createRandomUUID,
  verifyBinary = true,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  overallTimeoutMs = DEFAULT_OVERALL_TIMEOUT_MS,
  maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES,
  maxTotalBytes = DEFAULT_MAX_TOTAL_BYTES,
  concurrency = DEFAULT_CONCURRENCY,
} = {}) {
  const normalizedOrigin = normalizeOrigin(origin);
  if (typeof fetchImpl !== 'function' || typeof randomUUID !== 'function') throw deployedError('option', 'runtime-function');
  assertIntegerOption(timeoutMs, {name: 'timeout', max: 60_000});
  assertIntegerOption(overallTimeoutMs, {name: 'overall-timeout', max: MAX_OVERALL_TIMEOUT_MS});
  assertIntegerOption(maxResponseBytes, {name: 'response-size', max: 32 * 1024 * 1024});
  assertIntegerOption(maxTotalBytes, {name: 'total-size', max: 256 * 1024 * 1024});
  assertIntegerOption(concurrency, {name: 'concurrency', max: 12});

  const overallDeadline = createDeadline({timeoutMs: overallTimeoutMs, identity: 'overall'});
  const verification = (async () => {
  const catalog = await loadCatalog(providedCatalog);
  const images = catalogImages(catalog);
  const catalogSourceUrls = [...new Set(images.flatMap((image) => image.sources.map(({src}) => safeReference(src, {
    documentUrl: normalizedOrigin,
    origin: normalizedOrigin,
    kind: 'asset',
  }))))];
  if (catalogSourceUrls.length !== 657) throw deployedError('catalog', 'catalog-source-count');

  const context = {
    origin: normalizedOrigin,
    fetchImpl,
    timeoutMs,
    maxResponseBytes,
    maxTotalBytes,
    verifyBinary: Boolean(verifyBinary),
    overallSignal: overallDeadline.signal,
    requests: 0,
    totalBytes: 0,
  };
  const htmlRoutes = [
    {url: normalizedOrigin, is404: false},
    {url: `${normalizedOrigin}translation/`, is404: false},
    {url: `${normalizedOrigin}work/`, is404: false},
    ...catalog.map(({slug}) => ({url: `${normalizedOrigin}work/${slug}/`, is404: false})),
    {url: `${normalizedOrigin}404.html`, is404: true},
  ];
  const fetched = new Map();
  const references = new Set();
  const htmlResources = await mapLimit(htmlRoutes, concurrency, async (route) => {
    const resource = await getResource(route.url, context);
    fetched.set(route.url, resource);
    verifyHtmlMetadata(resource.text, {canonical: route.url, origin: normalizedOrigin, is404: route.is404});
    for (const reference of collectHtmlReferences(resource.text, {documentUrl: route.url, origin: normalizedOrigin})) references.add(reference.url);
    return resource;
  });

  const sitemapResource = await getResource(`${normalizedOrigin}sitemap.xml`, context);
  fetched.set(sitemapResource.url, sitemapResource);
  const expectedSitemapUrls = htmlRoutes.filter(({is404}) => !is404).map(({url}) => url);
  try {
    assertSitemapContract(sitemapResource.text, expectedSitemapUrls);
  } catch {
    throw deployedError('sitemap', 'sitemap-contract');
  }
  const robotsResource = await getResource(`${normalizedOrigin}robots.txt`, context);
  fetched.set(robotsResource.url, robotsResource);
  if (!robotsResource.text.includes(`Sitemap: ${normalizedOrigin}sitemap.xml`)) throw deployedError('robots', 'robots-sitemap');

  for (const required of [
    `${normalizedOrigin}fonts/WantedSansVariable.woff2`,
    `${normalizedOrigin}fonts/WantedSans-OFL.txt`,
    ...catalogSourceUrls,
  ]) references.add(required);

  while (true) {
    const pending = [...references].filter((url) => !fetched.has(url));
    if (pending.length === 0) break;
    await mapLimit(pending, concurrency, async (url) => {
      const resource = await getResource(url, context);
      fetched.set(url, resource);
      if (resource.mediaType === 'text/css') {
        for (const reference of collectCssReferences(resource.text, {documentUrl: resource.finalUrl, origin: normalizedOrigin})) references.add(reference);
      } else if (['text/javascript', 'application/javascript'].includes(resource.mediaType)) {
        for (const reference of collectJsReferences(resource.text, {documentUrl: resource.finalUrl, origin: normalizedOrigin})) references.add(reference);
      } else if (resource.mediaType === 'application/json') {
        const remoteCatalog = parsePublicJson(resource.text);
        for (const image of catalogImages(remoteCatalog)) {
          for (const {src} of image.sources) references.add(safeReference(src, {documentUrl: resource.finalUrl, origin: normalizedOrigin, kind: 'asset'}));
        }
      }
    });
  }

  for (const sourceUrl of catalogSourceUrls) {
    if (!fetched.has(sourceUrl)) throw deployedError('catalog', 'catalog-asset-missing');
  }
  if (!fetched.has(`${normalizedOrigin}og.png`)) throw deployedError('metadata', 'og-not-fetched');

  const uuid = randomUUID();
  if (typeof uuid !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uuid)) {
    throw deployedError('option', 'uuid');
  }
  const missingUrl = `${normalizedOrigin}__missing-${uuid}/`;
  await getResource(missingUrl, context, {status: 404});

  return {
    requests: context.requests,
    responses: fetched.size,
    bytes: context.totalBytes,
    html: htmlResources.length,
    sitemapUrls: expectedSitemapUrls.length,
    catalogWorks: catalog.length,
    catalogAssets: catalogSourceUrls.length,
    missingStatus: 404,
  };
  })();
  try {
    return await overallDeadline.race(verification, 'overall');
  } finally {
    overallDeadline.dispose();
  }
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  try {
    const {origin} = parseCli(process.argv.slice(2));
    const result = await verifyDeployed({origin});
    console.log(`Deployed site verified: ${result.html} HTML, ${result.sitemapUrls} sitemap URLs, ${result.catalogAssets} catalog assets, ${result.responses} responses.`);
  } catch {
    console.error('Deployed verification failed.');
    process.exitCode = 1;
  }
}
