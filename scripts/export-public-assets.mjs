import {createHash, randomUUID, timingSafeEqual} from 'node:crypto';
import {
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import {dirname, isAbsolute, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

import sharp from 'sharp';

import {
  PublicationBatchesSchema,
  PrivateCatalogSchema,
  PublicCatalogSchema,
  altFor,
  improvementsFor,
  summaryFor,
  verifySha256Integrity,
} from './catalog-schema.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_INPUT_PIXELS = 100_000_000;
const MAX_DIMENSION = 50_000;
const OUTPUT_QUALITY = 82;
const PRIVATE_OPTIONS = new Map([
  ['--source-root', 'sourceRoot'],
  ['--catalog', 'catalog'],
  ['--approval', 'approval'],
]);

const exists = async (path) => {
  try {
    return await lstat(path);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
};

const normalizedInside = (root, candidate) => {
  const rel = relative(root, candidate);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
};

export function parseCli(argv) {
  const values = {sourceRoot: [], catalog: [], approval: []};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    const property = PRIVATE_OPTIONS.get(key);
    if (!property) throw new Error(`unsupported argument: ${key}`);
    if (index + 1 >= argv.length || PRIVATE_OPTIONS.has(argv[index + 1])) {
      throw new Error(`${key} must occur exactly once with a value`);
    }
    values[property].push(argv[++index]);
  }
  for (const [option, property] of PRIVATE_OPTIONS) {
    if (values[property].length !== 1 || values[property][0].trim() === '') {
      throw new Error(`${option} must occur exactly once with a non-empty value`);
    }
  }
  return Object.fromEntries(Object.entries(values).map(([key, [value]]) => [key, value]));
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const digestPathFor = (catalogPath) => {
  if (!catalogPath.toLowerCase().endsWith('.json')) throw new Error('catalog filename must end in .json');
  return catalogPath.slice(0, -5) + '.sha256';
};

export async function loadSealedCatalog(catalogPath) {
  const digestPath = digestPathFor(catalogPath);
  let digestText;
  try {
    digestText = await readFile(digestPath, 'utf8');
  } catch (error) {
    throw new Error('required sibling catalog digest is unavailable', {cause: error});
  }
  if (!/^[a-f0-9]{64}\r?\n?$/i.test(digestText) || digestText.replace(/\r?\n$/, '').length !== 64) {
    throw new Error('catalog digest must be exactly one 64-hex line');
  }
  const expectedDigest = digestText.replace(/\r?\n$/, '').toLowerCase();
  const catalogReal = await realpath(catalogPath);
  const digestReal = await realpath(digestPath);
  const bytes = await readFile(catalogReal);
  if (!verifySha256Integrity(bytes, expectedDigest)) throw new Error('catalog integrity verification failed');
  let value;
  try {
    value = JSON.parse(bytes.toString('utf8'));
  } catch (error) {
    throw new Error('catalog JSON is invalid', {cause: error});
  }
  const initialHash = sha256(bytes);
  return {
    value,
    async assertUnchanged() {
      const [currentCatalogReal, currentDigestReal, currentBytes, currentDigestText] = await Promise.all([
        realpath(catalogPath),
        realpath(digestPath),
        readFile(catalogPath),
        readFile(digestPath, 'utf8'),
      ]);
      if (currentCatalogReal !== catalogReal || currentDigestReal !== digestReal ||
          sha256(currentBytes) !== initialHash || currentDigestText !== digestText ||
          !timingSafeEqual(Buffer.from(initialHash, 'hex'), Buffer.from(expectedDigest, 'hex'))) {
        throw new Error('sealed catalog changed during export');
      }
    },
  };
}

async function loadStableJson(path, label) {
  const pathReal = await realpath(path);
  const bytes = await readFile(pathReal);
  let value;
  try {
    value = JSON.parse(bytes.toString('utf8'));
  } catch (error) {
    throw new Error(`${label} JSON is invalid`, {cause: error});
  }
  const initialHash = sha256(bytes);
  return {
    value,
    async assertUnchanged() {
      const [currentReal, currentBytes] = await Promise.all([realpath(path), readFile(path)]);
      if (currentReal !== pathReal || sha256(currentBytes) !== initialHash) {
        throw new Error(`${label} changed during export`);
      }
    },
  };
}

export async function resolveContained(root, rootRelative) {
  if (typeof rootRelative !== 'string' || /^[A-Za-z]:[\\/]/.test(rootRelative) || /^[\\/]{1,2}/.test(rootRelative) || rootRelative.includes('\\')) {
    throw new Error('unsafe source path');
  }
  const parts = rootRelative.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..' || part.includes(':'))) {
    throw new Error('unsafe source segment');
  }
  const rootReal = await realpath(root);
  let cursor = rootReal;
  for (const part of parts) {
    cursor = join(cursor, part);
    const segmentStat = await lstat(cursor);
    if (segmentStat.isSymbolicLink()) throw new Error('source contains a symbolic link or reparse point');
  }
  const fileReal = await realpath(cursor);
  if (!normalizedInside(rootReal, fileReal)) throw new Error('source escapes mapping root');
  const fileStat = await lstat(cursor);
  if (!fileStat.isFile()) throw new Error('source is not a regular file');
  return fileReal;
}

export async function inspectInputImage(bytes, crop) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) throw new Error('source image is empty');
  const pipeline = sharp(bytes, {failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS, animated: false});
  const metadata = await pipeline.metadata();
  if (!['jpeg', 'png'].includes(metadata.format)) throw new Error('source must be a real JPEG or PNG');
  if (!Number.isInteger(metadata.width) || !Number.isInteger(metadata.height) ||
      metadata.width < 1 || metadata.height < 1 ||
      metadata.width > MAX_DIMENSION || metadata.height > MAX_DIMENSION ||
      metadata.width * metadata.height > MAX_INPUT_PIXELS) {
    throw new Error('source dimensions exceed safe limits');
  }
  if ((metadata.pages ?? 1) !== 1 || (metadata.pageHeight && metadata.pageHeight !== metadata.height)) {
    throw new Error('animated or multi-page sources are not allowed');
  }
  if (!Number.isInteger(metadata.channels) || metadata.channels < 1 || metadata.channels > 4) {
    throw new Error('source channel count is unsafe');
  }
  await sharp(bytes, {failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS, animated: false}).raw().toBuffer();
  if (metadata.height > 10_000 && crop === null) throw new Error('long source requires an exact crop');
  if (crop !== null) {
    const values = ['left', 'top', 'width', 'height'].map((key) => crop?.[key]);
    if (!values.every(Number.isInteger) || crop.left < 0 || crop.top < 0 || crop.width < 1 || crop.height < 1 ||
        crop.left + crop.width > metadata.width || crop.top + crop.height > metadata.height) {
      throw new Error('crop is outside decoded image bounds');
    }
  }
  return metadata;
}

export function outputWidths(nativeWidth) {
  if (!Number.isInteger(nativeWidth) || nativeWidth < 1) throw new Error('native width must be a positive integer');
  return [...new Set([480, 768, 1080].filter((width) => width <= nativeWidth).concat(nativeWidth))].sort((a, b) => a - b);
}

const readSourceOnce = async (sourceRoot, sourcePath) => {
  const fileReal = await resolveContained(sourceRoot, sourcePath);
  const handle = await open(fileReal, 'r');
  try {
    const before = await handle.stat();
    const bytes = await handle.readFile();
    const after = await handle.stat();
    if (!before.isFile() || before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
      throw new Error('source changed while it was read');
    }
    const finalReal = await realpath(fileReal);
    if (finalReal !== fileReal) throw new Error('source target changed while it was read');
    return bytes;
  } finally {
    await handle.close();
  }
};

const exportImage = async ({sourceRoot, stageRoot, slug, title, mode, role, groupIndex, assetIndex, asset}) => {
  const bytes = await readSourceOnce(sourceRoot, asset.sourcePath);
  const metadata = await inspectInputImage(bytes, asset.crop);
  const nativeWidth = asset.crop?.width ?? metadata.width;
  const workDir = join(stageRoot, slug);
  await mkdir(workDir, {recursive: true});
  const sources = [];
  for (const width of outputWidths(nativeWidth)) {
    const filename = `${asset.assetId}-w${width}.webp`;
    const outputPath = join(workDir, filename);
    let pipeline = sharp(bytes, {failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS, animated: false});
    if (asset.crop) pipeline = pipeline.extract(asset.crop);
    const outputBytes = await pipeline
      .resize({width, withoutEnlargement: true})
      .webp({quality: OUTPUT_QUALITY})
      .toBuffer();
    await writeFile(outputPath, outputBytes, {flag: 'wx'});
    const outputMetadata = await sharp(outputBytes, {failOn: 'error'}).metadata();
    sources.push({
      src: `work/${slug}/${filename}`,
      width: outputMetadata.width,
      height: outputMetadata.height,
    });
  }
  return {
    assetId: asset.assetId,
    alt: altFor({title, mode, role, groupIndex, assetIndex}),
    sources,
  };
};

const buildPublicCatalog = async (privateCatalog, sourceRoot, stageRoot) => {
  const output = [];
  for (const work of privateCatalog) {
    const common = {
      id: work.id,
      order: work.order,
      slug: work.slug,
      title: work.title,
      category: work.category,
      featured: work.featured,
      summary: summaryFor(work),
      improvements: improvementsFor(work),
      mode: work.mode,
    };
    if (work.mode === 'before-after') {
      const comparisonGroups = [];
      for (let groupIndex = 0; groupIndex < work.comparisonGroups.length; groupIndex += 1) {
        const group = work.comparisonGroups[groupIndex];
        const before = [];
        for (let assetIndex = 0; assetIndex < group.before.length; assetIndex += 1) {
          before.push(await exportImage({sourceRoot, stageRoot, slug: work.slug, title: work.title, mode: work.mode, role: 'before', groupIndex, assetIndex, asset: group.before[assetIndex]}));
        }
        const after = [await exportImage({sourceRoot, stageRoot, slug: work.slug, title: work.title, mode: work.mode, role: 'after', groupIndex, assetIndex: 0, asset: group.after[0]})];
        comparisonGroups.push({groupId: group.groupId, relationship: group.relationship, before, after});
      }
      output.push({...common, comparisonGroups});
    } else {
      const completionGroups = [];
      for (let groupIndex = 0; groupIndex < work.completionGroups.length; groupIndex += 1) {
        const group = work.completionGroups[groupIndex];
        const after = await exportImage({sourceRoot, stageRoot, slug: work.slug, title: work.title, mode: work.mode, role: 'after', groupIndex, assetIndex: 0, asset: group.after});
        completionGroups.push({groupId: group.groupId, after});
      }
      output.push({...common, completionGroups});
    }
  }
  return output;
};

const collectSources = (catalog) => {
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

const walkWork = async (root, current = root) => {
  const entries = await readdir(current, {withFileTypes: true});
  if (current !== root && entries.length === 0) throw new Error('empty directories are not allowed in public/work');
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) throw new Error('hidden public/work entries are not allowed');
    const path = join(current, entry.name);
    const info = await lstat(path);
    if (info.isSymbolicLink()) throw new Error('symlinks are not allowed in public/work');
    if (info.isDirectory()) files.push(...await walkWork(root, path));
    else if (info.isFile()) {
      if (!entry.name.toLowerCase().endsWith('.webp')) throw new Error('non-WebP file found in public/work');
      files.push(path);
    } else throw new Error('unsupported public/work filesystem entry');
  }
  return files;
};

export async function verifyBijection(workRoot, sources) {
  const sourceNames = sources.map(({src}) => src.replaceAll('\\', '/'));
  if (new Set(sourceNames).size !== sourceNames.length) throw new Error('duplicate JSON source reference');
  const sourceCase = sourceNames.map((name) => name.toLowerCase());
  if (new Set(sourceCase).size !== sourceCase.length) throw new Error('case-insensitive JSON source collision');
  const files = await walkWork(workRoot);
  const fileNames = files.map((path) => `work/${relative(workRoot, path).split(sep).join('/')}`);
  if (new Set(fileNames.map((name) => name.toLowerCase())).size !== fileNames.length) throw new Error('case-insensitive WebP filename collision');
  const expected = [...sourceNames].sort();
  const actual = [...fileNames].sort();
  if (JSON.stringify(expected) !== JSON.stringify(actual)) throw new Error('JSON and WebP sets are not an exact bijection');
  const byName = new Map(sources.map((source) => [source.src, source]));
  for (let index = 0; index < files.length; index += 1) {
    const path = files[index];
    const name = fileNames[index];
    const fileBytes = await readFile(path);
    const metadata = await sharp(fileBytes, {failOn: 'error', animated: false}).metadata();
    const declared = byName.get(name);
    if (metadata.format !== 'webp' || (metadata.pages ?? 1) !== 1 || metadata.width !== declared.width || metadata.height !== declared.height) {
      throw new Error(`WebP decode or dimension mismatch: ${name}`);
    }
    await sharp(fileBytes, {
      failOn: 'error',
      animated: false,
      limitInputPixels: MAX_INPUT_PIXELS,
    }).raw().toBuffer();
    for (const key of ['exif', 'icc', 'xmp', 'iptc']) {
      if (metadata[key]) throw new Error(`forbidden ${key} metadata: ${name}`);
    }
  }
}

export const topologyTotals = (catalog) => {
  const totals = {records: catalog.length, beforeAfter: 0, localizedOnly: 0, comparisonGroups: 0, direct: 0, partial: 0, composite: 0, beforeAssets: 0, comparisonAfterAssets: 0, completionAssets: 0, crops: 0};
  for (const work of catalog) {
    if (work.mode === 'before-after') {
      totals.beforeAfter += 1;
      totals.comparisonGroups += work.comparisonGroups.length;
      for (const group of work.comparisonGroups) {
        totals[group.relationship] += 1;
        totals.beforeAssets += group.before.length;
        totals.comparisonAfterAssets += group.after.length;
      }
    } else {
      totals.localizedOnly += 1;
      totals.completionAssets += work.completionGroups.length;
    }
  }
  return totals;
};

const assertAuthoritativeTotals = (catalog) => {
  const totals = topologyTotals(catalog);
  const expected = {records: 59, beforeAfter: 28, localizedOnly: 31, comparisonGroups: 64, direct: 59, partial: 2, composite: 3, beforeAssets: 67, comparisonAfterAssets: 64, completionAssets: 93, crops: 0};
  for (const [key, value] of Object.entries(expected)) {
    if (totals[key] !== value) throw new Error(`authoritative total mismatch: ${key}`);
  }
};

export async function verifyPublicContent({repoRoot = REPO_ROOT, catalogPath = join(repoRoot, 'src', 'data', 'public-works.json'), workRoot = join(repoRoot, 'public', 'work')} = {}) {
  const parsed = PublicCatalogSchema.parse(JSON.parse(await readFile(catalogPath, 'utf8')));
  assertAuthoritativeTotals(parsed);
  const featured = parsed.filter(({featured}) => featured).map(({id}) => id);
  if (JSON.stringify(featured) !== JSON.stringify(['case-2026-0324-01', 'case-2026-0507-01', 'case-2026-0621-04', 'case-2026-0713'])) {
    throw new Error('featured work set mismatch');
  }
  await verifyBijection(workRoot, collectSources(parsed));
  return {catalog: parsed, totals: topologyTotals(parsed), sources: collectSources(parsed)};
}

const ensureOutputParents = async (repoRoot) => {
  const repoReal = await realpath(repoRoot);
  for (const path of [join(repoRoot, 'public'), join(repoRoot, 'src'), join(repoRoot, 'src', 'data')]) {
    await mkdir(path, {recursive: true});
    const info = await lstat(path);
    if (info.isSymbolicLink()) throw new Error('output parent is a reparse point');
    const pathReal = await realpath(path);
    if (pathReal !== repoReal && !normalizedInside(repoReal, pathReal)) throw new Error('output parent escapes repository');
  }
};

const quarantineCanonical = async (target, failurePath) => {
  if (await exists(target)) await rename(target, failurePath);
};

const fingerprintTarget = async (target) => {
  const rootInfo = await exists(target);
  if (!rootInfo) return {exists: false};
  const hash = createHash('sha256');
  const visit = async (path, relativePath) => {
    const info = await lstat(path);
    if (info.isSymbolicLink()) throw new Error('transaction target contains a symbolic link');
    if (info.isFile()) {
      hash.update(`file\0${relativePath}\0`);
      hash.update(await readFile(path));
      return;
    }
    if (!info.isDirectory()) throw new Error('transaction target contains an unsupported entry');
    hash.update(`directory\0${relativePath}\0`);
    const entries = (await readdir(path)).sort((a, b) => a.localeCompare(b, 'en'));
    for (const entry of entries) await visit(join(path, entry), relativePath ? `${relativePath}/${entry}` : entry);
  };
  await visit(target, '');
  return {exists: true, digest: hash.digest('hex')};
};

export async function promoteTransaction({repoRoot, workStage, jsonStage, finalVerify, failAfter = null, hooks = {}}) {
  await ensureOutputParents(repoRoot);
  const id = randomUUID();
  const workTarget = join(repoRoot, 'public', 'work');
  const jsonTarget = join(repoRoot, 'src', 'data', 'public-works.json');
  const workBackup = join(repoRoot, 'public', `.work-backup-${id}`);
  const jsonBackup = join(repoRoot, 'src', 'data', `.public-works-backup-${id}.json`);
  const workFailure = join(repoRoot, 'public', `.work-failed-${id}`);
  const jsonFailure = join(repoRoot, 'src', 'data', `.public-works-failed-${id}.json`);
  const prior = {work: await fingerprintTarget(workTarget), json: await fingerprintTarget(jsonTarget)};
  const existed = {work: prior.work.exists, json: prior.json.exists};
  const backedUp = {work: false, json: false};
  const promoted = {work: false, json: false};
  let committed = false;
  try {
    if (existed.work) {
      await rename(workTarget, workBackup);
      backedUp.work = true;
    }
    await hooks.afterWorkBackup?.({workTarget, jsonTarget, workBackup, jsonBackup});
    if (existed.json) {
      await rename(jsonTarget, jsonBackup);
      backedUp.json = true;
    }
    await hooks.afterJsonBackup?.({workTarget, jsonTarget, workBackup, jsonBackup});
    await rename(workStage, workTarget);
    promoted.work = true;
    await hooks.afterWorkPromotion?.({workTarget, jsonTarget});
    if (failAfter === 'work') throw new Error('injected failure after work promotion');
    await rename(jsonStage, jsonTarget);
    promoted.json = true;
    await hooks.afterJsonPromotion?.({workTarget, jsonTarget});
    if (failAfter === 'json') throw new Error('injected failure after json promotion');
    await finalVerify();
    committed = true;
    await hooks.beforeBackupCleanup?.({workBackup, jsonBackup});
    if (existed.work) await rm(workBackup, {recursive: true});
    if (existed.json) await rm(jsonBackup, {force: true});
  } catch (error) {
    if (committed) {
      throw new Error(`export committed but backup cleanup failed; preserved backup evidence: ${error.message}`, {cause: error});
    }
    const rollbackErrors = [];
    try {
      if (backedUp.work || promoted.work || !existed.work) await quarantineCanonical(workTarget, workFailure);
    } catch (rollbackError) { rollbackErrors.push(rollbackError); }
    try {
      if (backedUp.json || promoted.json || !existed.json) await quarantineCanonical(jsonTarget, jsonFailure);
    } catch (rollbackError) { rollbackErrors.push(rollbackError); }
    try {
      await hooks.afterRollbackQuarantine?.({workTarget, jsonTarget, workBackup, jsonBackup, workFailure, jsonFailure});
    } catch (rollbackError) { rollbackErrors.push(rollbackError); }
    try {
      if (backedUp.work) {
        if (await exists(workTarget)) throw new Error('work canonical reappeared during rollback');
        await rename(workBackup, workTarget);
      }
    } catch (rollbackError) { rollbackErrors.push(rollbackError); }
    try {
      if (backedUp.json) {
        if (await exists(jsonTarget)) throw new Error('JSON canonical reappeared during rollback');
        await rename(jsonBackup, jsonTarget);
      }
    } catch (rollbackError) { rollbackErrors.push(rollbackError); }
    try {
      const restored = {work: await fingerprintTarget(workTarget), json: await fingerprintTarget(jsonTarget)};
      if (JSON.stringify(restored.work) !== JSON.stringify(prior.work) || JSON.stringify(restored.json) !== JSON.stringify(prior.json)) {
        throw new Error('restored targets do not match the exact prior state');
      }
    } catch (rollbackError) { rollbackErrors.push(rollbackError); }
    if (rollbackErrors.length !== 0) {
      throw new Error(`export failed and rollback failed; preserved evidence: ${rollbackErrors.map(({message}) => message).join('; ')}`, {cause: error});
    }
    throw error;
  }
}

const stalePatterns = [
  /^\.work-(?:stage|backup|failed)-/,
  /^\.public-works-(?:stage|backup|failed)-/,
];

const assertNoStaleState = async (repoRoot) => {
  for (const parent of [join(repoRoot, 'public'), join(repoRoot, 'src', 'data')]) {
    for (const name of await readdir(parent)) {
      if (stalePatterns.some((pattern) => pattern.test(name))) throw new Error('leftover export transaction state exists');
    }
  }
};

const acquireLock = async (repoRoot) => {
  const lockPath = join(repoRoot, '.export-assets.lock');
  let handle;
  try {
    handle = await open(lockPath, 'wx');
    await handle.writeFile(`${process.pid}\n`);
  } catch (error) {
    throw new Error('export lock already exists or cannot be acquired', {cause: error});
  }
  return async () => {
    await handle.close();
    await unlink(lockPath);
  };
};

export async function runExport(options, {repoRoot = REPO_ROOT} = {}) {
  await ensureOutputParents(repoRoot);
  const releaseLock = await acquireLock(repoRoot);
  let workStage;
  let jsonStage;
  let transactionStarted = false;
  try {
    await assertNoStaleState(repoRoot);
    const sealed = await loadSealedCatalog(options.catalog);
    const approval = await loadStableJson(options.approval, 'approval evidence');
    const privateCatalog = PrivateCatalogSchema.parse(sealed.value);
    PublicationBatchesSchema.parse(approval.value);
    const sourceRootReal = await realpath(options.sourceRoot);
    const sourceInfo = await stat(sourceRootReal);
    if (!sourceInfo.isDirectory()) throw new Error('source root must be a directory');
    const id = randomUUID();
    workStage = join(repoRoot, 'public', `.work-stage-${id}`);
    jsonStage = join(repoRoot, 'src', 'data', `.public-works-stage-${id}.json`);
    await mkdir(workStage);
    const publicCatalog = await buildPublicCatalog(privateCatalog, sourceRootReal, workStage);
    const parsedPublic = PublicCatalogSchema.parse(publicCatalog);
    assertAuthoritativeTotals(parsedPublic);
    const bytes = `${JSON.stringify(parsedPublic, null, 2)}\n`;
    await writeFile(jsonStage, bytes, {flag: 'wx'});
    await verifyBijection(workStage, collectSources(parsedPublic));
    await sealed.assertUnchanged();
    await approval.assertUnchanged();
    transactionStarted = true;
    await promoteTransaction({
      repoRoot,
      workStage,
      jsonStage,
      finalVerify: async () => {
        await verifyPublicContent({repoRoot});
        await sealed.assertUnchanged();
        await approval.assertUnchanged();
      },
    });
    const result = await verifyPublicContent({repoRoot});
    return result;
  } finally {
    if (!transactionStarted) {
      if (workStage) await rm(workStage, {recursive: true, force: true});
      if (jsonStage) await rm(jsonStage, {force: true});
    }
    await releaseLock();
  }
}

const isDirectExecution = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectExecution) {
  try {
    const result = await runExport(parseCli(process.argv.slice(2)));
    process.stdout.write(`Export verified: ${result.totals.records} works, ${result.sources.length} responsive files.\n`);
  } catch (error) {
    process.stderr.write(`Export failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
