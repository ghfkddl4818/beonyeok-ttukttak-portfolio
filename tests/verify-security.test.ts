// @ts-nocheck -- Node's runtime types are intentionally not part of this Astro-only tsconfig.
import {spawnSync} from 'node:child_process';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import sharp from 'sharp';
import {afterEach, describe, expect, it} from 'vitest';

import {
  PRIVATE_MARKERS,
  assertExactStagedPublicPaths,
  assertGenericSafeBytes,
  assertPublishedSafeBytes,
  assertSafeIndexEntries,
  assertSafeRepositoryPath,
  expectedAssetManifest,
  parseIndexEntries,
  scanArtifactBytes,
  verifyImageFile,
  verifyManifestContract,
  verifyStagedIndex,
  verifyWorkingTree,
} from '../scripts/verify-public-security.mjs';
import {verifyGitHistory} from '../scripts/verify-git-history.mjs';

it('accepts a prior portfolio file only at its original historical path', async () => {
  const path = 'public/media/share.webp';
  const {stdout: bytes, status} = spawnSync('git', ['show', '22b5ac58c927f81dc30f53489229dbd65648a207:' + path]);
  expect(status).toBe(0);
  const file = {path, bytes, scope: 'history', published: true};
  await expect(scanArtifactBytes(file)).resolves.toMatchObject({binary: true});
  for (const scope of ['public', 'staged index', 'working tree', 'dist']) {
    await expect(scanArtifactBytes({...file, scope})).rejects.toThrow(/media-digest/);
  }
  await expect(scanArtifactBytes({...file, path: 'public/media/ice.webp'})).rejects.toThrow(/media-digest/);
  await expect(scanArtifactBytes({...file, bytes: bytes.subarray(1)})).rejects.toThrow(/media-digest/);
});

const roots: string[] = [];
const bs = String.fromCharCode(92);
const slash = '/';
const drivePath = (separator = slash) => ['Q:', separator, 'vault', separator, 'note.txt'].join('');
const uncPath = (separator = slash) => [separator, separator, 'fileserver', separator, 'share', separator, 'note.txt'].join('');
const privateMarkers = () => [
  ['번역', '_홍보'].join(''),
  ['번역뚝딱', '_포트폴리오_비공개'].join(''),
  ['외주파일', '_날짜별'].join(''),
  ['원본', '_번역_예시'].join(''),
];

const tempRoot = async () => {
  const root = await mkdtemp(join(tmpdir(), 'portfolio-security-'));
  roots.push(root);
  return root;
};

const git = (root: string, args: string[], input?: string) => {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    input,
  });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'git fixture command failed');
  return result.stdout;
};

const initRepo = async () => {
  const root = await tempRoot();
  git(root, ['init', '--quiet']);
  git(root, ['config', 'user.name', 'Security Test']);
  git(root, ['config', 'user.email', 'security@example.invalid']);
  await writeFile(join(root, 'safe.txt'), 'safe\n');
  git(root, ['add', '--', 'safe.txt']);
  git(root, ['commit', '--quiet', '-m', 'safe baseline']);
  return root;
};

const utf16be = (value: string) => {
  const bytes = Buffer.from(value, 'utf16le');
  for (let index = 0; index < bytes.length; index += 2) {
    const first = bytes[index];
    bytes[index] = bytes[index + 1];
    bytes[index + 1] = first;
  }
  return Buffer.concat([Buffer.from([0xfe, 0xff]), bytes]);
};

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, {recursive: true, force: true})));
});

describe('generic private-data scanning', () => {
  it('decodes the private marker denylist without storing marker literals', () => {
    expect(PRIVATE_MARKERS).toEqual(privateMarkers());
  });

  it.each([
    ['drive slash', () => drivePath(slash)],
    ['drive mixed case and slash', () => ['q:', bs, 'VaUlT', slash, 'note.txt'].join('')],
    ['UNC slash', () => uncPath(slash)],
    ['UNC backslash', () => uncPath(bs)],
    ['macOS user root', () => [slash, 'Users', slash, 'seller', slash, 'note.txt'].join('')],
    ['Linux home root', () => [slash, 'home', slash, 'seller', slash, 'note.txt'].join('')],
    ['Linux root home', () => [slash, 'root', slash, 'note.txt'].join('')],
    ['private marker', () => privateMarkers()[1]],
  ])('rejects %s without echoing the secret', (_label, makeValue) => {
    const secret = makeValue();
    expect(() => assertGenericSafeBytes(Buffer.from(secret), {scope: 'fixture'})).toThrow(/policy/i);
    try {
      assertGenericSafeBytes(Buffer.from(secret), {scope: 'fixture'});
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
  });

  it.each([
    ['UTF-8', (value: string) => Buffer.from(value, 'utf8')],
    ['UTF-16LE', (value: string) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(value, 'utf16le')])],
    ['UTF-16BE', utf16be],
    ['percent-escaped UTF-8', (value: string) => Buffer.from(value.replaceAll('/', '%2f'), 'utf8')],
  ])('rejects private paths encoded as %s', (_label, encode) => {
    expect(() => assertGenericSafeBytes(encode(drivePath()), {scope: 'encoded'})).toThrow(/policy/i);
  });

  it('does not confuse HTTPS URLs or repository-relative paths with private paths', () => {
    expect(() => assertGenericSafeBytes(Buffer.from('https://example.invalid/work/item\npublic/work/item.webp'), {scope: 'safe'})).not.toThrow();
  });

  it('does not discard a valid UTF-8 policy violation merely because a control byte follows it', () => {
    const privateBytes = Buffer.concat([Buffer.from(drivePath()), Buffer.from([0])]);
    expect(() => assertGenericSafeBytes(privateBytes, {scope: 'fixture'})).toThrow(/private/i);
    const publishedBytes = Buffer.concat([
      Buffer.from(JSON.stringify({sourcePath: 'redacted'})),
      Buffer.from([0]),
    ]);
    expect(() => assertPublishedSafeBytes(publishedBytes, {scope: 'published'})).toThrow(/internal/i);
  });

  it('keeps scanner and fixture sources self-nontriggering', async () => {
    for (const url of [
      new URL('../scripts/verify-public-security.mjs', import.meta.url),
      new URL('../scripts/verify-git-history.mjs', import.meta.url),
      new URL('../scripts/verify-dist.mjs', import.meta.url),
      new URL(import.meta.url),
      new URL('../tests/verify-dist.test.ts', import.meta.url),
      new URL('../tests/catalog-schema.test.ts', import.meta.url),
      new URL('../tests/export-public-assets.test.ts', import.meta.url),
    ]) {
      const bytes = await readFile(url);
      expect(() => assertGenericSafeBytes(bytes, {scope: 'source'})).not.toThrow();
    }
  });
});

describe('published-artifact scanning', () => {
  it.each(['sourceMapping', 'rightsEvidence', 'approvedIds', 'sourcePath', 'rawSha256'])(
    'rejects the internal %s key only in published scope',
    (key) => {
      const bytes = Buffer.from(JSON.stringify({[key]: 'redacted'}));
      expect(() => assertGenericSafeBytes(bytes, {scope: 'tracked'})).not.toThrow();
      expect(() => assertPublishedSafeBytes(bytes, {scope: 'published'})).toThrow(/internal/i);
    },
  );

  it('rejects escaped spellings of internal keys in published JSON, JavaScript and HTML', () => {
    const key = ['source', 'Path'].join('');
    const escapedJson = Buffer.from(`{"source${bs}u0050ath":"redacted"}`);
    const escapedScript = Buffer.from(`const value = {source${bs}u0050ath: 'redacted'};`);
    const escapedHtml = Buffer.from(`<meta name="source&#${'80'};ath" content="redacted">`);
    expect(() => assertPublishedSafeBytes(escapedJson, {scope: 'published', identity: 'fixture.json'})).toThrow(/internal/i);
    expect(() => assertPublishedSafeBytes(escapedScript, {scope: 'published', identity: 'fixture.js'})).toThrow(/internal/i);
    expect(() => assertPublishedSafeBytes(escapedHtml, {scope: 'published', identity: 'fixture.html'})).toThrow(/internal/i);
    expect(key).toBe('sourcePath');
  });

  it('rejects binary payloads masquerading behind approved text extensions', async () => {
    const payloads = [
      Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0]),
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]),
      Buffer.from([0, 1, 2, 3, 4, 5, 6, 7]),
    ];
    for (const bytes of payloads) {
      await expect(scanArtifactBytes({path: 'payload.txt', bytes, scope: 'fixture'})).rejects.toThrow(/binary|text/i);
    }
  });
});

describe('working tree and staged-index separation', () => {
  it('finds an unsafe untracked working-tree file and sanitizes its error', async () => {
    const root = await initRepo();
    const secret = drivePath();
    await writeFile(join(root, 'untracked-note.txt'), secret);
    await expect(verifyWorkingTree({repoRoot: root})).rejects.toThrow(/working tree/i);
    try {
      await verifyWorkingTree({repoRoot: root});
    } catch (error) {
      expect(String(error)).not.toContain(secret);
      expect(String(error)).not.toContain('untracked-note.txt');
    }
  });

  it('rejects an untracked binary-like extension even when its bytes happen to be valid text', async () => {
    const root = await initRepo();
    await writeFile(join(root, 'untracked-payload.bin'), 'printable but not an approved repository text type\n');
    await expect(verifyWorkingTree({repoRoot: root})).rejects.toThrow(/binary|type/i);
  });

  it('finds unsafe staged-only bytes even when the working copy is safe', async () => {
    const root = await initRepo();
    const secret = uncPath(bs);
    await writeFile(join(root, 'staged-note.txt'), secret);
    git(root, ['add', '--', 'staged-note.txt']);
    await writeFile(join(root, 'staged-note.txt'), 'safe working copy\n');
    await expect(verifyWorkingTree({repoRoot: root})).resolves.toMatchObject({files: 2});
    await expect(verifyStagedIndex({repoRoot: root})).rejects.toThrow(/staged index/i);
  });

  it('treats force-staged dist text as published scope', async () => {
    const root = await initRepo();
    await mkdir(join(root, 'dist'));
    await writeFile(join(root, 'dist', 'published.json'), JSON.stringify({sourcePath: 'redacted'}));
    git(root, ['add', '--force', '--', 'dist/published.json']);
    await expect(verifyStagedIndex({repoRoot: root})).rejects.toThrow(/internal/i);
  });

  it('parses NUL-delimited paths and rejects conflict stages, gitlinks and unsupported modes', () => {
    const oid = 'a'.repeat(40);
    const safe = parseIndexEntries(Buffer.from(`100644 ${oid} 0\tsafe name.txt\0`));
    expect(safe).toEqual([{mode: '100644', oid, stage: 0, path: 'safe name.txt'}]);
    expect(() => assertSafeIndexEntries([{...safe[0], stage: 2}])).toThrow(/conflict/i);
    expect(() => assertSafeIndexEntries([{...safe[0], mode: '160000'}])).toThrow(/gitlink/i);
    expect(() => assertSafeIndexEntries([{...safe[0], mode: '120000'}])).toThrow(/mode/i);
    expect(() => parseIndexEntries(Buffer.from(`100644 ${oid} 0\tsafe.txt`))).toThrow(/NUL|record|index/i);
  });

  it('rejects repository paths with literal backslashes, controls or Windows-ambiguous segments', () => {
    expect(() => assertSafeRepositoryPath(['public', 'work', 'item.webp'].join(bs), {scope: 'fixture'})).toThrow(/path/i);
    expect(() => assertSafeRepositoryPath(`safe${String.fromCharCode(1)}.txt`, {scope: 'fixture'})).toThrow(/path/i);
    expect(() => assertSafeRepositoryPath('folder/con.txt', {scope: 'fixture'})).toThrow(/path/i);
    expect(() => assertSafeRepositoryPath('folder/trailing./safe.txt', {scope: 'fixture'})).toThrow(/path/i);
  });

  it('requires an exact staged public path set independently of worktree files', () => {
    const sources = [{src: 'work/example/asset-w480.webp'}];
    const support = [
      'public/fonts/WantedSansVariable.woff2',
      'public/fonts/WantedSans-OFL.txt',
      'public/robots.txt',
    ];
    const exact = ['public/work/example/asset-w480.webp', ...support];
    expect(() => assertExactStagedPublicPaths({sources, publicPaths: exact, hasOg: false})).not.toThrow();
    expect(() => assertExactStagedPublicPaths({sources, publicPaths: exact.slice(1), hasOg: false})).toThrow(/snapshot|allowlist|public/i);
    expect(() => assertExactStagedPublicPaths({sources, publicPaths: [...exact, 'public/extra.txt'], hasOg: false})).toThrow(/snapshot|allowlist|public/i);
  });

  it('rejects raw/customer path extensions without echoing the path', () => {
    const unsafe = ['customer-export', '.jpg'].join('');
    expect(() => assertSafeRepositoryPath(unsafe, {scope: 'fixture'})).toThrow(/extension/i);
    try {
      assertSafeRepositoryPath(unsafe, {scope: 'fixture'});
    } catch (error) {
      expect(String(error)).not.toContain(unsafe);
    }
  });
});

describe('reachable Git history scanning', {timeout: 30_000}, () => {
  it('detects a deleted earlier blob using batch object reads', async () => {
    const root = await initRepo();
    const secret = drivePath();
    await writeFile(join(root, 'temporary-note.txt'), secret);
    git(root, ['add', '--', 'temporary-note.txt']);
    git(root, ['commit', '--quiet', '-m', 'temporary fixture']);
    await rm(join(root, 'temporary-note.txt'));
    git(root, ['add', '--all']);
    git(root, ['commit', '--quiet', '-m', 'remove temporary fixture']);

    await expect(verifyGitHistory({repoRoot: root})).rejects.toThrow(/history/i);
    try {
      await verifyGitHistory({repoRoot: root});
    } catch (error) {
      expect(String(error)).not.toContain(secret);
      expect(String(error)).not.toContain('temporary-note.txt');
    }
  });

  it('accepts a clean repository history', async () => {
    const root = await initRepo();
    await expect(verifyGitHistory({repoRoot: root})).resolves.toMatchObject({blobs: 1});
  });

  it('checks every historical path when one blob is reused under safe and raw names', async () => {
    const root = await initRepo();
    const bytes = 'same blob under two names\n';
    await writeFile(join(root, 'a-safe.txt'), bytes);
    await writeFile(join(root, ['z-raw', '.jpg'].join('')), bytes);
    git(root, ['add', '--all']);
    git(root, ['commit', '--quiet', '-m', 'reused blob paths']);
    await expect(verifyGitHistory({repoRoot: root})).rejects.toThrow(/extension/i);
  });

  it('treats historical dist text as published scope', async () => {
    const root = await initRepo();
    await mkdir(join(root, 'dist'));
    await writeFile(join(root, 'dist', 'published.json'), JSON.stringify({rawSha256: 'redacted'}));
    git(root, ['add', '--force', '--', 'dist/published.json']);
    git(root, ['commit', '--quiet', '-m', 'published artifact fixture']);
    await expect(verifyGitHistory({repoRoot: root})).rejects.toThrow(/internal/i);
  });

  it('walks a directly referenced tree that is not reachable from a commit', async () => {
    const root = await initRepo();
    const blob = git(root, ['hash-object', '-w', '--stdin'], 'tree-only bytes\n').trim();
    const rawName = ['tree-only', '.jpg'].join('');
    const tree = git(root, ['mktree'], `100644 blob ${blob}\ta-safe.txt\n100644 blob ${blob}\t${rawName}\n`).trim();
    git(root, ['update-ref', 'refs/test/tree-only', tree]);
    await expect(verifyGitHistory({repoRoot: root})).rejects.toThrow(/extension|history/i);
  });

  it('rejects replace refs before inspecting reachable history', async () => {
    const root = await initRepo();
    await writeFile(join(root, 'second.txt'), 'second\n');
    git(root, ['add', '--', 'second.txt']);
    git(root, ['commit', '--quiet', '-m', 'second']);
    const commits = git(root, ['rev-list', '--all']).trim().split(/\s+/);
    git(root, ['replace', commits[1], commits[0]]);
    await expect(verifyGitHistory({repoRoot: root})).rejects.toThrow(/replace|repository|history/i);
  });

  it('ignores inherited Git routing variables during inspection', async () => {
    const root = await initRepo();
    const prior = process.env.GIT_DIR;
    process.env.GIT_DIR = join(root, 'not-the-repository');
    try {
      await expect(verifyGitHistory({repoRoot: root})).resolves.toMatchObject({blobs: 1});
    } finally {
      if (prior === undefined) delete process.env.GIT_DIR;
      else process.env.GIT_DIR = prior;
    }
  });

  it('rejects legacy graft controls before inspecting history', async () => {
    const root = await initRepo();
    await writeFile(join(root, '.git', 'info', 'grafts'), `${git(root, ['rev-parse', 'HEAD']).trim()}\n`);
    await expect(verifyGitHistory({repoRoot: root})).rejects.toThrow(/graft|repository|history/i);
  });
});

describe('published image and manifest contracts', () => {
  it('treats the single approved WOFF2 path as a font binary rather than an image', async () => {
    const bytes = await readFile(new URL('../public/fonts/WantedSansVariable.woff2', import.meta.url));
    await expect(scanArtifactBytes({
      path: 'public/fonts/WantedSansVariable.woff2',
      bytes,
      scope: 'public',
      verifyBinary: true,
    })).resolves.toMatchObject({binary: true});
    await expect(scanArtifactBytes({
      path: 'public/fonts/WantedSansVariable.woff2',
      bytes: Buffer.from('not the approved font'),
      scope: 'public',
      verifyBinary: true,
    })).rejects.toThrow(/font|binary/i);
  });

  it('fully decodes clean WebP and rejects embedded metadata', async () => {
    const root = await tempRoot();
    const cleanPath = join(root, 'clean.webp');
    const dirtyPath = join(root, 'dirty.webp');
    const base = sharp({create: {width: 24, height: 16, channels: 3, background: '#f4f0e8'}});
    await base.clone().webp().toFile(cleanPath);
    await base.clone()
      .withExif({IFD0: {Artist: 'fixture'}})
      .withIccProfile('srgb')
      .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"></x:xmpmeta>')
      .webp()
      .toFile(dirtyPath);
    await expect(verifyImageFile(cleanPath, {format: 'webp'})).resolves.toMatchObject({width: 24, height: 16});
    await expect(verifyImageFile(dirtyPath, {format: 'webp'})).rejects.toThrow(/metadata/i);
  });

  it('requires optional OG to be a stripped 1200x630 PNG and couples its manifest row', async () => {
    const root = await tempRoot();
    await mkdir(join(root, 'public'), {recursive: true});
    await writeFile(join(root, 'ASSET_MANIFEST.md'), expectedAssetManifest({hasOg: false}));
    await expect(verifyManifestContract({repoRoot: root})).resolves.toMatchObject({hasOg: false});

    await sharp({create: {width: 1200, height: 630, channels: 3, background: '#1e3a44'}})
      .png()
      .toFile(join(root, 'public', 'og.png'));
    await expect(verifyManifestContract({repoRoot: root})).rejects.toThrow(/manifest/i);
    await writeFile(join(root, 'ASSET_MANIFEST.md'), expectedAssetManifest({hasOg: true}));
    await expect(verifyManifestContract({repoRoot: root})).resolves.toMatchObject({hasOg: true});

    await sharp({create: {width: 1199, height: 630, channels: 3, background: '#1e3a44'}})
      .png()
      .toFile(join(root, 'public', 'og.png'));
    await expect(verifyManifestContract({repoRoot: root})).rejects.toThrow(/1200/i);
  });
});
