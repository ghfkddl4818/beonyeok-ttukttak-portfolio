import {media, portfolioPaths, previousMedia} from './video-assets.mjs';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {lstat, readFile, readdir, realpath} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {TextDecoder} from 'node:util';

import sharp from 'sharp';

import {PublicCatalogSchema} from './catalog-schema.mjs';
import {verifyPublicContent} from './verify-public-content.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const MAX_IMAGE_PIXELS = 100_000_000;
const RAW_PATH_EXTENSION = /\.(?:zip|7z|rar|xls|xlsx|doc|docx|pdf|ai|psd|jpg|jpeg|gif|tif|tiff|bmp)$/i;
const PUBLISHED_TEXT_EXTENSION = /\.(?:json|html|xml|txt|js|css|svg)$/i;
const BINARY_EXTENSION = /\.(?:mp4|webp|png|woff2|zip|7z|rar|xls|xlsx|doc|docx|pdf|ai|psd|jpg|jpeg|gif|tif|tiff|bmp)$/i;
const APPROVED_TEXT_EXTENSION = /\.(?:astro|css|html|js|json|md|mjs|svg|ts|tsx|txt|xml|yaml|yml)$/i;
const APPROVED_EXTENSIONLESS_TEXT = new Set(['.gitattributes', '.gitignore', '.npmrc', '.nvmrc', 'LICENSE', 'README']);
const APPROVED_WOFF2_SHA256 = '4259E7E9A172E634C2CB419D793B84148990316341E910443E5D10965B2C8F16';
const INTERNAL_KEYS = Object.freeze(['sourceMapping', 'rightsEvidence', 'approvedIds', 'sourcePath', 'rawSha256']);
const WINDOWS_RESERVED_SEGMENT = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9]|conin\$|conout\$)(?:\..*)?$/i;
const FORBIDDEN_TEXT_CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u;
const REQUIRED_PUBLIC_SUPPORT = new Map([
  ['public/fonts/WantedSansVariable.woff2', APPROVED_WOFF2_SHA256],
  ['public/fonts/WantedSans-OFL.txt', 'ED7F0782830714D3C05EF2076A98694EE5D53D931FF5C1779FD1A6C7587F0A88'],
  ['public/robots.txt', '0A84873938B8FEB1AEFAEAB446B95DF07507C3E22A7B153DD3E7CE08226ACCF4'],
]);
const WORKTREE_EXCLUDED_ROOTS = new Set(['.git', 'node_modules', '.astro', 'dist', 'playwright-report', 'test-results']);
const PRIVATE_MARKER_BASE64 = Object.freeze([
  '67KI7JetX+2ZjeuztA==',
  '67KI7Jet65qd65SxX+2PrO2KuO2PtOumrOyYpF/ruYTqs7XqsJw=',
  '7Jm47KO87YyM7J28X+uCoOynnOuzhA==',
  '7JuQ67O4X+uyiOyXrV/smIjsi5w=',
]);

export const PRIVATE_MARKERS = Object.freeze(
  PRIVATE_MARKER_BASE64.map((encoded) => Buffer.from(encoded, 'base64').toString('utf8')),
);

const safeScope = (scope) => {
  const normalized = String(scope ?? 'content').toLowerCase();
  for (const allowed of ['working tree', 'staged index', 'history', 'published', 'public', 'dist', 'tracked', 'fixture', 'encoded', 'safe', 'source', 'content']) {
    if (normalized.includes(allowed)) return allowed;
  }
  return 'content';
};

const fingerprint = (value) => createHash('sha256').update(String(value)).digest('hex').slice(0, 12);

const policyError = (kind, scope, identity = '') => new Error(
  `${safeScope(scope)} ${kind} policy violation [${fingerprint(identity)}]`,
);

const decodeUtf = (bytes, encoding) => {
  try {
    return new TextDecoder(encoding, {fatal: true}).decode(bytes);
  } catch {
    return null;
  }
};

export function decodeTextVariants(input) {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (bytes.length === 0) return [''];
  const variants = [];
  const add = (text) => {
    if (text !== null && !variants.includes(text)) variants.push(text);
  };
  add(decodeUtf(bytes, 'utf-8'));
  if (bytes.length % 2 === 0) {
    add(decodeUtf(bytes, 'utf-16le'));
    add(decodeUtf(bytes, 'utf-16be'));
  }
  return variants;
}

const decodeCodePoint = (digits, radix, fallback) => {
  const value = Number.parseInt(digits, radix);
  if (!Number.isInteger(value) || value < 0 || value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff)) return fallback;
  return String.fromCodePoint(value);
};

const expandPolicyEscapes = (text) => {
  const js = text
    .replace(/\\u\{([0-9a-f]{1,6})\}/gi, (match, digits) => decodeCodePoint(digits, 16, match))
    .replace(/\\u([0-9a-f]{4})/gi, (match, digits) => decodeCodePoint(digits, 16, match))
    .replace(/\\x([0-9a-f]{2})/gi, (match, digits) => decodeCodePoint(digits, 16, match));
  const css = js.replace(/\\([0-9a-f]{1,6})(?:\s)?/gi, (match, digits) => decodeCodePoint(digits, 16, match));
  return css
    .replace(/%([0-9a-f]{2})/gi, (match, digits) => decodeCodePoint(digits, 16, match))
    .replace(/&#x([0-9a-f]+);?/gi, (match, digits) => decodeCodePoint(digits, 16, match))
    .replace(/&#([0-9]+);?/g, (match, digits) => decodeCodePoint(digits, 10, match))
    .replace(/&(amp|quot|apos|lt|gt|sol);/gi, (_match, name) => ({
      amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', sol: '/',
    })[name.toLowerCase()]);
};

const policyTextVariants = (bytes) => {
  const variants = [];
  const add = (text) => {
    if (typeof text === 'string' && !variants.includes(text)) variants.push(text);
  };
  for (const text of decodeTextVariants(bytes)) {
    add(text);
    add(expandPolicyEscapes(text));
    try {
      add(JSON.stringify(JSON.parse(text)));
    } catch {
      // Non-JSON published text is checked through its raw and escape-expanded forms.
    }
  }
  return variants;
};

const decodeApprovedText = (bytes) => {
  const input = Buffer.from(bytes);
  let decoded = null;
  if (input.length >= 2 && input[0] === 0xff && input[1] === 0xfe) decoded = decodeUtf(input, 'utf-16le');
  else if (input.length >= 2 && input[0] === 0xfe && input[1] === 0xff) decoded = decodeUtf(input, 'utf-16be');
  else decoded = decodeUtf(input, 'utf-8');
  if (decoded === null || FORBIDDEN_TEXT_CONTROLS.test(decoded)) return null;
  return decoded;
};

const containsPrivatePath = (text) => {
  const drive = /(?:^|[^A-Za-z0-9+.-])[A-Za-z]:[\\/](?=[^\s"'<>|*?])/i;
  const unc = /(?:^|[\s"'([{=])(?:\\\\|\/\/)[^\\/\s"'<>]+[\\/][^\\/\s"'<>]+/i;
  const posix = /(?:^|[\s"'([{=])\/(?:Users|home|root|Volumes|private\/var|mnt\/[a-z])\/(?=[^\s"'<>])/i;
  if (drive.test(text) || unc.test(text) || posix.test(text)) return true;
  const folded = text.toLocaleLowerCase('en-US');
  return PRIVATE_MARKERS.some((marker) => folded.includes(marker.toLocaleLowerCase('en-US')));
};

export function assertGenericSafeBytes(bytes, {scope = 'content', identity = ''} = {}) {
  for (const text of policyTextVariants(bytes)) {
    if (containsPrivatePath(text)) throw policyError('private-path', scope, identity || text.length);
  }
}

export function assertPublishedSafeBytes(bytes, {scope = 'published', identity = ''} = {}) {
  assertGenericSafeBytes(bytes, {scope, identity});
  for (const text of policyTextVariants(bytes)) {
    const folded = text.toLocaleLowerCase('en-US');
    if (INTERNAL_KEYS.some((key) => folded.includes(key.toLocaleLowerCase('en-US')))) {
      throw policyError('internal-key', scope, identity || text.length);
    }
  }
}

const normalizedRepositoryPath = (path) => String(path);

const portfolioDigest = path => /^(public|dist)\/media\//.test(path) ? media[path.slice(path.indexOf('/') + 1)] : undefined;
const allowedBinary = (path) => {
  if (portfolioDigest(path)) return true;
  const normalized = normalizedRepositoryPath(path);
  return /^(?:public|dist)\/work\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/.test(normalized) ||
    normalized === 'public/og.png' ||
    normalized === 'dist/og.png' ||
    normalized === 'public/fonts/WantedSansVariable.woff2' ||
    normalized === 'dist/fonts/WantedSansVariable.woff2';
};

const allowedText = (path) => {
  const normalized = normalizedRepositoryPath(path);
  const basename = normalized.slice(normalized.lastIndexOf('/') + 1);
  return APPROVED_TEXT_EXTENSION.test(normalized) || APPROVED_EXTENSIONLESS_TEXT.has(basename);
};

export function assertSafeRepositoryPath(path, {scope = 'content'} = {}) {
  const raw = String(path);
  const normalized = normalizedRepositoryPath(raw);
  const identity = normalized;
  const segments = normalized.split('/');
  if (raw.includes('\\') || /[\u0000-\u001f\u007f]/u.test(raw) || normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized) ||
      segments.some((segment) => segment === '' || segment === '.' || segment === '..' || segment.includes(':') || /[. ]$/.test(segment) || WINDOWS_RESERVED_SEGMENT.test(segment))) {
    throw policyError('unsafe-path', scope, identity);
  }
  assertGenericSafeBytes(Buffer.from(normalized, 'utf8'), {scope, identity});
  if (RAW_PATH_EXTENSION.test(normalized)) throw policyError('raw-extension', scope, identity);
  if (BINARY_EXTENSION.test(normalized) && !allowedBinary(normalized)) {
    throw policyError('binary-location', scope, identity);
  }
}

export async function verifyImageBytes(bytes, {format, width, height, scope = 'published', identity = ''} = {}) {
  let metadata;
  try {
    const image = sharp(bytes, {failOn: 'error', animated: false, limitInputPixels: MAX_IMAGE_PIXELS});
    metadata = await image.metadata();
    await sharp(bytes, {failOn: 'error', animated: false, limitInputPixels: MAX_IMAGE_PIXELS}).raw().toBuffer();
  } catch {
    throw policyError('image-decode', scope, identity);
  }
  if (format && metadata.format !== format) throw policyError('image-format', scope, identity);
  if ((metadata.pages ?? 1) !== 1) throw policyError('image-pages', scope, identity);
  if (width !== undefined && metadata.width !== width) {
    if (format === 'png' && width === 1200) throw new Error('OG image must be exactly 1200x630');
    throw policyError('image-width', scope, identity);
  }
  if (height !== undefined && metadata.height !== height) {
    if (format === 'png' && height === 630) throw new Error('OG image must be exactly 1200x630');
    throw policyError('image-height', scope, identity);
  }
  if (['exif', 'icc', 'iptc', 'xmp'].some((key) => metadata[key] !== undefined) || metadata.orientation !== undefined) {
    throw policyError('image-metadata', scope, identity);
  }
  return {format: metadata.format, width: metadata.width, height: metadata.height};
}

export async function verifyImageFile(path, options = {}) {
  let bytes;
  try {
    bytes = await readFile(path);
  } catch {
    throw policyError('image-read', options.scope ?? 'published', options.identity ?? 'image');
  }
  return verifyImageBytes(bytes, {...options, identity: options.identity ?? 'image'});
}

const readArtifactFile = async (path, scope, identity) => {
  try {
    return await readFile(path);
  } catch {
    throw policyError('file-read', scope, identity);
  }
};

export const scanArtifactBytes = async ({path, bytes, scope, published = false, verifyBinary = true}) => {
  assertSafeRepositoryPath(path, {scope});
  const expected = portfolioDigest(path);
  if (expected) {
    const digest = createHash('sha256').update(bytes).digest('hex');
    const prior = previousMedia[path];
    const historical = scope === 'history' && (Array.isArray(prior) ? prior.includes(digest) : prior === digest);
    if (digest !== expected && !historical) throw policyError('media-digest', scope, path);
    if (path.endsWith('.mp4')) {
      if (bytes.toString('ascii',4,8) !== 'ftyp' || bytes.length >= 50_000_000) throw policyError('media-format', scope, path);
      return {binary: true, metadata: {format: 'mp4'}};
    }
  }
  if (allowedBinary(path)) {
    let metadata;
    if (verifyBinary) {
      const normalized = normalizedRepositoryPath(path);
      const isOg = normalized.endsWith('/og.png');
      if (normalized.endsWith('.woff2')) {
        const digest = createHash('sha256').update(bytes).digest('hex').toUpperCase();
        if (digest !== APPROVED_WOFF2_SHA256) throw policyError('font-binary', scope, normalized);
      } else {
        metadata = await verifyImageBytes(bytes, {
          format: isOg ? 'png' : 'webp',
          width: isOg ? 1200 : undefined,
          height: isOg ? 630 : undefined,
          scope,
          identity: normalized,
        });
      }
    }
    return {binary: true, metadata};
  }
  if (!allowedText(path)) throw policyError('unsupported-file-type', scope, path);
  if (published && PUBLISHED_TEXT_EXTENSION.test(path)) assertPublishedSafeBytes(bytes, {scope, identity: path});
  else assertGenericSafeBytes(bytes, {scope, identity: path});
  const text = decodeApprovedText(bytes);
  if (text === null) throw policyError('unsupported-binary', scope, path);
  return {binary: false, text};
};

const walkDirectory = async ({root, prefix = '', excludedRoots = new Set(), scope = 'working tree'}) => {
  const files = [];
  let rootInfo;
  try {
    rootInfo = await lstat(root);
  } catch {
    throw policyError('directory-root', scope, prefix || 'root');
  }
  if (rootInfo.isSymbolicLink()) throw policyError('symbolic-link', scope, prefix || 'root');
  if (!rootInfo.isDirectory()) throw policyError('directory-root', scope, prefix || 'root');
  const visit = async (directory, relativeDirectory) => {
    let entries;
    try {
      entries = await readdir(directory, {withFileTypes: true});
    } catch {
      throw policyError('directory-read', scope, relativeDirectory || prefix || 'root');
    }
    for (const entry of entries) {
      const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
      if (!relativeDirectory && excludedRoots.has(entry.name)) continue;
      const absolutePath = join(directory, entry.name);
      let info;
      try {
        info = await lstat(absolutePath);
      } catch {
        throw policyError('entry-read', scope, relativePath);
      }
      if (info.isSymbolicLink()) throw policyError('symbolic-link', scope, relativePath);
      if (info.isDirectory()) await visit(absolutePath, relativePath);
      else if (info.isFile()) files.push({
        path: prefix ? `${prefix}/${relativePath}` : relativePath,
        absolutePath,
        size: info.size,
      });
      else throw policyError('unsupported-entry', scope, relativePath);
    }
  };
  await visit(root, '');
  files.sort((a, b) => a.path.localeCompare(b.path, 'en'));
  const folded = files.map(({path}) => path.toLocaleLowerCase('en-US'));
  if (new Set(folded).size !== folded.length) throw policyError('case-collision', scope, prefix || 'root');
  return files;
};

export async function verifyWorkingTree({repoRoot = REPO_ROOT} = {}) {
  const root = resolve(repoRoot);
  const files = await walkDirectory({root, excludedRoots: WORKTREE_EXCLUDED_ROOTS, scope: 'working tree'});
  for (const file of files) {
    await scanArtifactBytes({
      path: file.path,
      bytes: await readArtifactFile(file.absolutePath, 'working tree', file.path),
      scope: 'working tree',
      verifyBinary: false,
    });
  }
  return {files: files.length};
}

export const sanitizedGitEnv = () => Object.fromEntries([
  ...Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('GIT_')),
  ['GIT_NO_REPLACE_OBJECTS', '1'],
]);

const hardenedGitArgs = (args) => ['--no-replace-objects', ...args];

export const runGitBuffer = async (repoRoot, args) => {
  const child = spawn('git', hardenedGitArgs(args), {
    cwd: repoRoot,
    env: sanitizedGitEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const chunks = [];
  child.stdout.on('data', (chunk) => chunks.push(chunk));
  child.stderr.resume();
  const [code] = await once(child, 'close');
  if (code !== 0) throw new Error('Git inspection command failed');
  return Buffer.concat(chunks);
};

export function parseIndexEntries(buffer) {
  const bytes = Buffer.from(buffer);
  if (bytes.length > 0 && bytes.at(-1) !== 0) throw policyError('index-terminal-nul', 'staged index', bytes.length);
  const decoder = new TextDecoder('utf-8', {fatal: true});
  const records = [];
  for (const raw of bytes.toString('binary').split('\0')) {
    if (raw.length === 0) continue;
    let text;
    try {
      text = decoder.decode(Buffer.from(raw, 'binary'));
    } catch {
      throw policyError('path-encoding', 'staged index', records.length);
    }
    const match = /^(\d{6}) ([0-9a-f]{40,64}) (\d+)\t([\s\S]+)$/.exec(text);
    if (!match) throw policyError('index-record', 'staged index', records.length);
    records.push({mode: match[1], oid: match[2], stage: Number(match[3]), path: match[4]});
  }
  return records;
}

export function assertSafeIndexEntries(entries) {
  const paths = new Set();
  for (const entry of entries) {
    if (entry.stage !== 0) throw policyError('conflict-stage', 'staged index', entry.path);
    if (entry.mode === '160000') throw policyError('gitlink', 'staged index', entry.path);
    if (!['100644', '100755'].includes(entry.mode)) throw policyError('unsupported-mode', 'staged index', entry.path);
    assertSafeRepositoryPath(entry.path, {scope: 'staged index'});
    const folded = entry.path.toLocaleLowerCase('en-US');
    if (paths.has(folded)) throw policyError('case-collision', 'staged index', entry.path);
    paths.add(folded);
  }
}

const decodeGitScalar = (bytes, kind) => {
  const text = decodeUtf(bytes, 'utf-8');
  if (text === null || FORBIDDEN_TEXT_CONTROLS.test(text.replace(/[\r\n]/g, ''))) {
    throw policyError(kind, 'history', bytes.length);
  }
  return text.trim();
};

const sameFilesystemPath = async (left, right) => {
  const normalize = async (value) => (await realpath(resolve(value))).replaceAll('\\', '/');
  const a = await normalize(left);
  const b = await normalize(right);
  return process.platform === 'win32' ? a.toLocaleLowerCase('en-US') === b.toLocaleLowerCase('en-US') : a === b;
};

const assertEmptyGitControlFile = async (path, kind) => {
  try {
    const info = await lstat(path);
    if (info.isSymbolicLink() || !info.isFile() || info.size !== 0) throw policyError(kind, 'history', kind);
  } catch (error) {
    if (error?.code === 'ENOENT') return;
    if (String(error?.message ?? '').includes('policy violation')) throw error;
    throw policyError(kind, 'history', kind);
  }
};

export async function verifyGitRepositoryState({repoRoot = REPO_ROOT} = {}) {
  const root = resolve(repoRoot);
  const topLevel = decodeGitScalar(await runGitBuffer(root, ['rev-parse', '--show-toplevel']), 'repository-root');
  if (!await sameFilesystemPath(root, topLevel)) throw policyError('repository-root', 'history', 'top-level');
  const shallow = decodeGitScalar(await runGitBuffer(root, ['rev-parse', '--is-shallow-repository']), 'shallow-state');
  if (shallow !== 'false') throw policyError('shallow-repository', 'history', shallow);
  const replaceRefs = decodeGitScalar(await runGitBuffer(root, ['for-each-ref', '--format=%(refname)', 'refs/replace']), 'replace-ref');
  if (replaceRefs !== '') throw policyError('replace-ref', 'history', replaceRefs.length);
  const commonDirectory = decodeGitScalar(
    await runGitBuffer(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']),
    'git-directory',
  );
  await assertEmptyGitControlFile(join(commonDirectory, 'info', 'grafts'), 'grafts');
  await assertEmptyGitControlFile(join(commonDirectory, 'objects', 'info', 'alternates'), 'alternates');
  return {root};
}

export async function readGitObjectsBatch({repoRoot, oids, onObject}) {
  const unique = [...new Set(oids)];
  if (unique.length === 0) return {objects: 0};
  const child = spawn('git', hardenedGitArgs(['cat-file', '--batch']), {
    cwd: repoRoot,
    env: sanitizedGitEnv(),
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const closePromise = once(child, 'close');
  let stderrBytes = 0;
  child.stderr.on('data', (chunk) => { stderrBytes += chunk.length; });

  const writeRequests = (async () => {
    for (const oid of unique) {
      if (!child.stdin.write(`${oid}\n`)) await once(child.stdin, 'drain');
    }
    child.stdin.end();
  })();

  const iterator = child.stdout[Symbol.asyncIterator]();
  let chunk = Buffer.alloc(0);
  let chunkOffset = 0;
  let streamEnded = false;
  const ensureByte = async () => {
    while (chunkOffset >= chunk.length && !streamEnded) {
      const next = await iterator.next();
      if (next.done) {
        streamEnded = true;
        chunk = Buffer.alloc(0);
        chunkOffset = 0;
      } else {
        chunk = Buffer.from(next.value);
        chunkOffset = 0;
      }
    }
    return !streamEnded;
  };
  const readLine = async () => {
    const parts = [];
    let length = 0;
    while (await ensureByte()) {
      const newline = chunk.indexOf(0x0a, chunkOffset);
      const end = newline === -1 ? chunk.length : newline;
      const part = chunk.subarray(chunkOffset, end);
      parts.push(part);
      length += part.length;
      if (length > 4096) throw policyError('git-object-header', 'history', length);
      chunkOffset = newline === -1 ? chunk.length : newline + 1;
      if (newline !== -1) return Buffer.concat(parts, length).toString('ascii');
    }
    if (length !== 0) throw policyError('git-object-header', 'history', length);
    return null;
  };
  const readExact = async (length) => {
    const output = Buffer.allocUnsafe(length);
    let written = 0;
    while (written < length) {
      if (!await ensureByte()) throw policyError('git-object-truncated', 'history', written);
      const available = Math.min(length - written, chunk.length - chunkOffset);
      chunk.copy(output, written, chunkOffset, chunkOffset + available);
      written += available;
      chunkOffset += available;
    }
    return output;
  };
  let processed = 0;
  try {
    while (processed < unique.length) {
      const header = await readLine();
      if (header === null) throw policyError('git-object-header', 'history', processed);
      const match = /^([0-9a-f]{40,64}) ([a-z]+) (\d+)$/.exec(header);
      if (!match) throw policyError('git-object-header', 'history', processed);
      const current = {oid: match[1], type: match[2], size: Number(match[3])};
      if (current.oid !== unique[processed]) throw policyError('git-object-order', 'history', processed);
      const bytes = await readExact(current.size);
      const trailer = await readExact(1);
      if (trailer[0] !== 0x0a) throw policyError('git-object-trailer', 'history', processed);
      await onObject({...current, bytes});
      processed += 1;
    }
    if (await ensureByte()) throw policyError('git-object-extra', 'history', processed);
    await writeRequests;
  } catch (error) {
    child.stdin.destroy();
    child.stdout.destroy();
    child.kill();
    await Promise.allSettled([writeRequests, closePromise]);
    throw error;
  }
  const [code] = await closePromise;
  if (code !== 0 || stderrBytes > 0 || processed !== unique.length) {
    throw new Error('Git object batch inspection failed');
  }
  return {objects: processed};
}

const collectPublicSources = (catalog) => {
  const sources = [];
  for (const work of catalog) {
    const groups = work.mode === 'before-after' ? work.comparisonGroups : work.completionGroups;
    for (const group of groups) {
      const images = work.mode === 'before-after' ? [...group.before, ...group.after] : [group.after];
      for (const image of images) sources.push(...image.sources);
    }
  }
  return sources;
};

export function assertExactStagedPublicPaths({sources, publicPaths, hasOg, portfolio = []}) {
  const sourcePaths = sources.map((source) => typeof source === 'string' ? source : source.src);
  const expected = [
    ...sourcePaths.map((path) => `public/${path}`),
    ...portfolio.map((path) => `public/${path}`),
    ...REQUIRED_PUBLIC_SUPPORT.keys(),
    ...(hasOg ? ['public/og.png'] : []),
  ];
  const actual = [...publicPaths];
  const expectedFolded = expected.map((path) => path.toLocaleLowerCase('en-US'));
  const actualFolded = actual.map((path) => path.toLocaleLowerCase('en-US'));
  if (new Set(expected).size !== expected.length || new Set(expectedFolded).size !== expectedFolded.length ||
      new Set(actual).size !== actual.length || new Set(actualFolded).size !== actualFolded.length ||
      expected.length !== actual.length || expected.some((path) => !actual.includes(path))) {
    throw policyError('public-snapshot-allowlist', 'staged index', `${expected.length}:${actual.length}`);
  }
}

const requiredArtifact = (artifacts, path, kind) => {
  const artifact = artifacts.get(path);
  if (!artifact) throw policyError(kind, 'staged index', path);
  return artifact;
};

const verifyStagedPublicSnapshot = ({entries, artifacts}) => {
  const catalogArtifact = requiredArtifact(artifacts, 'src/data/public-works.json', 'catalog-missing');
  let catalog;
  try {
    catalog = PublicCatalogSchema.parse(JSON.parse(catalogArtifact.text));
  } catch {
    throw policyError('catalog-schema', 'staged index', 'catalog');
  }
  const sources = collectPublicSources(catalog);
  if (sources.length !== 657) throw policyError('catalog-source-count', 'staged index', sources.length);
  const publicPaths = entries.map(({path}) => path).filter((path) => path.startsWith('public/'));
  const hasOg = publicPaths.includes('public/og.png');
  assertExactStagedPublicPaths({sources, publicPaths, hasOg, portfolio: portfolioPaths});
  for (const source of sources) {
    const artifact = requiredArtifact(artifacts, `public/${source.src}`, 'catalog-source-missing');
    if (artifact.metadata?.format !== 'webp' || artifact.metadata?.width !== source.width || artifact.metadata?.height !== source.height) {
      throw policyError('catalog-image-dimensions', 'staged index', source.src);
    }
  }
  for (const [path, expectedDigest] of REQUIRED_PUBLIC_SUPPORT) {
    const artifact = requiredArtifact(artifacts, path, 'support-missing');
    if (artifact.digest !== expectedDigest) throw policyError('support-hash', 'staged index', path);
  }
  const manifest = requiredArtifact(artifacts, 'ASSET_MANIFEST.md', 'manifest-missing').text;
  if (manifest !== expectedAssetManifest({hasOg})) {
    throw policyError('manifest-contract', 'staged index', 'manifest');
  }
  const layout = requiredArtifact(artifacts, 'src/layouts/BaseLayout.astro', 'layout-missing').text;
  const hasOgProperty = layout.includes('og:image');
  const hasOgPath = layout.includes('/og.png');
  if (hasOg ? !(hasOgProperty && hasOgPath) : (hasOgProperty || hasOgPath)) {
    throw policyError('og-layout-coupling', 'staged index', 'layout');
  }
  return {sources: sources.length, publicFiles: publicPaths.length, hasOg};
};

export async function verifyStagedIndex({repoRoot = REPO_ROOT} = {}) {
  await verifyGitRepositoryState({repoRoot});
  const initialIndex = await runGitBuffer(repoRoot, ['ls-files', '-s', '-z']);
  const entries = parseIndexEntries(initialIndex);
  assertSafeIndexEntries(entries);
  const artifacts = new Map();
  const entriesByOid = new Map();
  for (const entry of entries) {
    const paths = entriesByOid.get(entry.oid) ?? [];
    paths.push(entry.path);
    entriesByOid.set(entry.oid, paths);
  }
  await readGitObjectsBatch({
    repoRoot,
    oids: [...entriesByOid.keys()],
    onObject: async ({oid, type, bytes}) => {
      if (type !== 'blob') throw policyError('non-blob-index-entry', 'staged index', oid);
      for (const path of entriesByOid.get(oid)) {
        const result = await scanArtifactBytes({
          path,
          bytes,
          scope: 'staged index',
          published: path === 'src/data/public-works.json' || path.startsWith('public/') || path.startsWith('dist/'),
          verifyBinary: true,
        });
        const retainDigest = path.startsWith('public/');
        artifacts.set(path, {
          ...result,
          digest: retainDigest ? createHash('sha256').update(bytes).digest('hex').toUpperCase() : undefined,
        });
      }
    },
  });
  const snapshot = verifyStagedPublicSnapshot({entries, artifacts});
  const finalIndex = await runGitBuffer(repoRoot, ['ls-files', '-s', '-z']);
  if (!initialIndex.equals(finalIndex)) throw policyError('index-changed', 'staged index', finalIndex.length);
  await verifyGitRepositoryState({repoRoot});
  return {entries: entries.length, blobs: entriesByOid.size, ...snapshot};
}

const verifyPublishedDirectory = async ({repoRoot, directory, verifyBinary = true}) => {
  const absoluteRoot = join(repoRoot, directory);
  const files = await walkDirectory({root: absoluteRoot, prefix: directory, scope: directory});
  for (const file of files) {
    await scanArtifactBytes({
      path: file.path,
      bytes: await readArtifactFile(file.absolutePath, directory, file.path),
      scope: directory,
      published: true,
      verifyBinary,
    });
  }
  return files;
};

const BASE_MANIFEST = `# Asset Manifest

Publication scope: organic portfolio website only. Paid advertising and boosting are not approved.

| Asset | Public files | Version/source | License/status |
|---|---|---|---|
| Approved customer work pixels | \`public/work/**/*.webp\` | WebP derivatives for the exact 59 approved catalog IDs | User-supplied work pixels; organic portfolio publication approved for 38 cases on 2026-07-21 and 21 on 2026-12-29; paid use deferred |
| Wanted Sans Variable | \`public/fonts/WantedSansVariable.woff2\` | Wanted Sans Variable 1.0.3; copyright 2024 The Wanted Sans Project Authors | SIL Open Font License 1.1; full notice at \`public/fonts/WantedSans-OFL.txt\` |
| Site runtime/build toolchain | \`package.json\`, \`package-lock.json\` | Astro 7.1.3 (MIT), Zod 4.4.3 (MIT), Sharp 0.35.3 (Apache-2.0), TypeScript 6.0.3 (Apache-2.0), \`@astrojs/check\` 0.9.9 (MIT) | Exact versions locked; official package licenses |
| Test/accessibility toolchain | \`package.json\`, \`package-lock.json\` | Vitest 4.1.10 (MIT), Playwright 1.61.1 (Apache-2.0), \`@axe-core/playwright\` 4.12.1 (MPL-2.0) | Development/QA only; exact versions locked |
| GitHub Pages workflow actions | \`.github/workflows/deploy.yml\` | checkout v7.0.1, setup-node v7.0.0, configure-pages v6.0.0, upload-pages-artifact v5.0.0, deploy-pages v5.0.0 | Official GitHub Actions; immutable SHAs and tag comments recorded in workflow; repository license notices apply |
| Site code and brand layout | repository source | Project-authored | All rights reserved |`;

const OG_MANIFEST_ROW = '| Open Graph preview | `public/og.png` | Project-generated 1200×630 brand preview; no customer pixels | Project-authored; organic site preview only |';
const BUDGET_RATIONALE = 'Initial home asset budget: 2.5 MiB for the built home CSS, the required exact Wanted Sans WOFF2, and the four featured 480px WebPs. The required WOFF2 is 1,289,292 bytes and therefore already exceeds the former 1.2 MB target by itself; no other publication budget is relaxed.';

export function expectedAssetManifest({hasOg = false} = {}) {
  return `${BASE_MANIFEST}${hasOg ? `\n${OG_MANIFEST_ROW}` : ''}\n\n${BUDGET_RATIONALE}\n`;
}

const exists = async (path) => {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
};

export async function verifyManifestContract({repoRoot = REPO_ROOT} = {}) {
  const ogPath = join(repoRoot, 'public', 'og.png');
  const hasOg = await exists(ogPath);
  const manifestBytes = await readArtifactFile(join(repoRoot, 'ASSET_MANIFEST.md'), 'published', 'manifest');
  const manifest = decodeApprovedText(manifestBytes);
  if (manifest === null) throw policyError('unsupported-binary', 'published', 'manifest');
  if (manifest !== expectedAssetManifest({hasOg})) {
    throw new Error('Asset manifest contract mismatch');
  }
  assertGenericSafeBytes(manifestBytes, {scope: 'published', identity: 'manifest'});
  if (hasOg) await verifyImageFile(ogPath, {format: 'png', width: 1200, height: 630, scope: 'public', identity: 'og'});
  return {hasOg};
}

export async function verifyPublicSecurity({repoRoot = REPO_ROOT} = {}) {
  const root = resolve(repoRoot);
  const workingTree = await verifyWorkingTree({repoRoot: root});
  const stagedIndex = await verifyStagedIndex({repoRoot: root});
  const publicFiles = await verifyPublishedDirectory({repoRoot: root, directory: 'public'});
  const distFiles = await verifyPublishedDirectory({repoRoot: root, directory: 'dist', verifyBinary: false});
  const publicCatalogPath = join(root, 'src', 'data', 'public-works.json');
  assertPublishedSafeBytes(
    await readArtifactFile(publicCatalogPath, 'published', 'catalog'),
    {scope: 'published', identity: 'catalog'},
  );

  const publicContent = await verifyPublicContent({repoRoot: root});
  const {verifyDist} = await import('./verify-dist.mjs');
  const distContent = await verifyDist({repoRoot: root, distRoot: join(root, 'dist')});
  if (publicContent.sources.length !== distContent.responsiveFiles) throw new Error('Published catalog/WebP count mismatch');
  const manifest = await verifyManifestContract({repoRoot: root});
  if (manifest.hasOg !== await exists(join(root, 'dist', 'og.png'))) throw new Error('OG public/dist coupling mismatch');
  if (manifest.hasOg) {
    await verifyImageFile(join(root, 'dist', 'og.png'), {format: 'png', width: 1200, height: 630, scope: 'dist', identity: 'og'});
  }
  return {
    workingTree,
    stagedIndex,
    publicFiles: publicFiles.length,
    distFiles: distFiles.length,
    works: publicContent.totals.records,
    responsiveFiles: publicContent.sources.length,
    hasOg: manifest.hasOg,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await verifyPublicSecurity();
    process.stdout.write(`Public security verified: ${result.works} works, ${result.responsiveFiles} responsive files, ${result.publicFiles} public files, ${result.distFiles} dist files.\n`);
  } catch (error) {
    process.stderr.write(`Public security verification failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
