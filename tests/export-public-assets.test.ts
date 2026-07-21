// @ts-nocheck -- Node's runtime types are intentionally not part of this Astro-only tsconfig.
import {lstat, mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import sharp from 'sharp';
import {afterEach, describe, expect, it} from 'vitest';

import {
  inspectInputImage,
  loadSealedCatalog,
  outputWidths,
  parseCli,
  promoteTransaction,
  resolveContained,
  runExport,
  verifyBijection,
} from '../scripts/export-public-assets.mjs';

const roots: string[] = [];
const tempRoot = async () => {
  const root = await mkdtemp(join(tmpdir(), 'portfolio-export-test-'));
  roots.push(root);
  return root;
};

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, {recursive: true, force: true})));
});

describe('mandatory CLI contract', () => {
  it('requires each private option exactly once and has no fallback', () => {
    expect(() => parseCli([])).toThrow(/exactly once/);
    expect(() => parseCli(['--source-root', 'a', '--catalog', 'b', '--approval', 'c', '--catalog', 'd'])).toThrow(/exactly once/);
    expect(() => parseCli(['--source-root=a', '--catalog=b', '--approval=c'])).toThrow(/unsupported argument/);
    expect(parseCli(['--source-root', 'a', '--catalog', 'b', '--approval', 'c'])).toEqual({sourceRoot: 'a', catalog: 'b', approval: 'c'});
  });
});

describe('sealed catalog', () => {
  it('requires the sibling digest and rejects corruption or mutation', async () => {
    const root = await tempRoot();
    const catalog = join(root, 'works.private.json');
    const digest = join(root, 'works.private.sha256');
    const bytes = Buffer.from('[]\n');
    const {createHash} = await import('node:crypto');
    await writeFile(catalog, bytes);
    await expect(loadSealedCatalog(catalog)).rejects.toThrow(/digest/);
    await writeFile(digest, `${createHash('sha256').update(bytes).digest('hex')}\n`);
    const sealed = await loadSealedCatalog(catalog);
    expect(sealed.value).toEqual([]);
    await writeFile(catalog, '[1]\n');
    await expect(sealed.assertUnchanged()).rejects.toThrow(/changed during export/);
    await writeFile(digest, '0'.repeat(64));
    await expect(loadSealedCatalog(catalog)).rejects.toThrow(/integrity/);
  });
});

describe('one-root containment and image decoding', () => {
  it('rejects traversal, absolute/UNC paths and escaping symlinks', async () => {
    const root = await tempRoot();
    const source = join(root, 'source');
    const outside = join(root, 'outside.png');
    await mkdir(source);
    await writeFile(join(source, 'inside.png'), await sharp({create: {width: 16, height: 12, channels: 3, background: '#fff'}}).png().toBuffer());
    await writeFile(outside, await sharp({create: {width: 16, height: 12, channels: 3, background: '#fff'}}).png().toBuffer());
    await expect(resolveContained(source, 'inside.png')).resolves.toMatch(/inside\.png$/);
    const slash = '/';
    const backslash = String.fromCharCode(92);
    const unsafePaths = [
      '../outside.png',
      ['C:', slash, 'outside.png'].join(''),
      [backslash, backslash, 'server', backslash, 'share', backslash, 'x.png'].join(''),
      '/etc/passwd',
      ['a', backslash, 'b.png'].join(''),
    ];
    for (const unsafe of unsafePaths) {
      await expect(resolveContained(source, unsafe)).rejects.toThrow(/unsafe|escapes/);
    }
    try {
      await symlink(outside, join(source, 'link.png'), 'file');
      await expect(resolveContained(source, 'link.png')).rejects.toThrow(/reparse|symbolic|escapes/);
    } catch (error) {
      if (!(error instanceof Error) || !/privilege|operation not permitted|EPERM/i.test(error.message)) throw error;
    }
  });

  it('accepts real JPEG/PNG and rejects zero, truncated, random, wrong format, animation and unsafe crop/length', async () => {
    const png = await sharp({create: {width: 32, height: 24, channels: 4, background: '#336699'}}).png().toBuffer();
    const jpg = await sharp(png).jpeg().toBuffer();
    await expect(inspectInputImage(png, null)).resolves.toMatchObject({format: 'png', width: 32, height: 24});
    await expect(inspectInputImage(jpg, null)).resolves.toMatchObject({format: 'jpeg', width: 32, height: 24});
    for (const bytes of [Buffer.alloc(0), jpg.subarray(0, 12), Buffer.from('random bytes'), await sharp(png).webp().toBuffer()]) {
      await expect(inspectInputImage(bytes, null)).rejects.toThrow();
    }
    const long = await sharp({create: {width: 2, height: 10001, channels: 3, background: '#fff'}}).png().toBuffer();
    await expect(inspectInputImage(long, null)).rejects.toThrow(/crop/);
    await expect(inspectInputImage(png, {left: 31, top: 0, width: 2, height: 2})).rejects.toThrow(/bounds/);
    const animatedGif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
    await expect(inspectInputImage(animatedGif, null)).rejects.toThrow(/JPEG or PNG/);
  });

  it('deduplicates widths, never enlarges, and includes native width', () => {
    expect(outputWidths(836)).toEqual([480, 768, 836]);
    expect(outputWidths(790)).toEqual([480, 768, 790]);
    expect(outputWidths(480)).toEqual([480]);
    expect(outputWidths(420)).toEqual([420]);
  });
});

const seedOldTargets = async (repo: string) => {
  await mkdir(join(repo, 'public', 'work'), {recursive: true});
  await mkdir(join(repo, 'src', 'data'), {recursive: true});
  await writeFile(join(repo, 'public', 'work', 'old.webp'), 'old image');
  await writeFile(join(repo, 'src', 'data', 'public-works.json'), 'old json');
};

const seedStages = async (repo: string) => {
  const workStage = join(repo, 'public', '.work-stage-test');
  const jsonStage = join(repo, 'src', 'data', '.public-works-stage-test.json');
  await mkdir(workStage, {recursive: true});
  await writeFile(join(workStage, 'new.webp'), 'new image');
  await writeFile(jsonStage, 'new json');
  return {workStage, jsonStage};
};

const expectAbsent = async (path: string) => {
  await expect(lstat(path)).rejects.toMatchObject({code: 'ENOENT'});
};

describe('two-destination transaction', () => {
  for (const hookName of ['afterWorkBackup', 'afterJsonBackup'] as const) {
    it(`restores exact prior targets when failure follows ${hookName}`, async () => {
      const repo = await tempRoot();
      await seedOldTargets(repo);
      const stages = await seedStages(repo);
      await expect(promoteTransaction({
        repoRoot: repo,
        ...stages,
        finalVerify: async () => {},
        hooks: {[hookName]: async () => { throw new Error('backup injected'); }},
      })).rejects.toThrow(/backup injected/);
      expect(await readFile(join(repo, 'public', 'work', 'old.webp'), 'utf8')).toBe('old image');
      expect(await readFile(join(repo, 'src', 'data', 'public-works.json'), 'utf8')).toBe('old json');
    });
  }

  for (const failAfter of ['work', 'json'] as const) {
    it(`restores exact prior targets when failure follows ${failAfter} promotion`, async () => {
      const repo = await tempRoot();
      await seedOldTargets(repo);
      const stages = await seedStages(repo);
      await expect(promoteTransaction({repoRoot: repo, ...stages, failAfter, finalVerify: async () => {}})).rejects.toThrow(/injected/);
      expect(await readFile(join(repo, 'public', 'work', 'old.webp'), 'utf8')).toBe('old image');
      expect(await readFile(join(repo, 'src', 'data', 'public-works.json'), 'utf8')).toBe('old json');
      expect(await readdir(join(repo, 'public', 'work'))).toEqual(['old.webp']);
    });
  }

  it('restores independent first-run absence', async () => {
    const repo = await tempRoot();
    await mkdir(join(repo, 'public'), {recursive: true});
    await mkdir(join(repo, 'src', 'data'), {recursive: true});
    const stages = await seedStages(repo);
    await expect(promoteTransaction({repoRoot: repo, ...stages, failAfter: 'json', finalVerify: async () => {}})).rejects.toThrow(/injected/);
    await expectAbsent(join(repo, 'public', 'work'));
    await expectAbsent(join(repo, 'src', 'data', 'public-works.json'));
  });

  it('quarantines a recreated canonical racer and restores old bytes', async () => {
    const repo = await tempRoot();
    await seedOldTargets(repo);
    const stages = await seedStages(repo);
    await expect(promoteTransaction({
      repoRoot: repo,
      ...stages,
      finalVerify: async () => {},
      hooks: {afterWorkPromotion: async ({workTarget}: {workTarget: string}) => {
        await rename(workTarget, `${workTarget}.displaced`);
        await writeFile(workTarget, 'racer');
        throw new Error('racer injected');
      }},
    })).rejects.toThrow(/racer injected/);
    expect(await readFile(join(repo, 'public', 'work', 'old.webp'), 'utf8')).toBe('old image');
    expect(await readFile(join(repo, 'src', 'data', 'public-works.json'), 'utf8')).toBe('old json');
    const quarantine = (await readdir(join(repo, 'public'))).find((name) => name.startsWith('.work-failed-'));
    expect(quarantine).toBeDefined();
    expect(await readFile(join(repo, 'public', quarantine!), 'utf8')).toBe('racer');
  });

  it('preserves a first-run racer directory in quarantine and leaves canonical absence', async () => {
    const repo = await tempRoot();
    await mkdir(join(repo, 'public'), {recursive: true});
    await mkdir(join(repo, 'src', 'data'), {recursive: true});
    const stages = await seedStages(repo);
    await expect(promoteTransaction({
      repoRoot: repo,
      ...stages,
      finalVerify: async () => {},
      hooks: {afterWorkPromotion: async ({workTarget}: {workTarget: string}) => {
        await rename(workTarget, `${workTarget}.displaced`);
        await mkdir(workTarget);
        await writeFile(join(workTarget, 'racer.bin'), 'directory racer');
        throw new Error('directory racer injected');
      }},
    })).rejects.toThrow(/directory racer injected/);
    await expectAbsent(join(repo, 'public', 'work'));
    await expectAbsent(join(repo, 'src', 'data', 'public-works.json'));
    const quarantine = (await readdir(join(repo, 'public'))).find((name) => name.startsWith('.work-failed-'));
    expect(quarantine).toBeDefined();
    expect(await readFile(join(repo, 'public', quarantine!, 'racer.bin'), 'utf8')).toBe('directory racer');
  });

  it('reports rollback failure and preserves racer, backup, and quarantine if canonical reappears', async () => {
    const repo = await tempRoot();
    await seedOldTargets(repo);
    const stages = await seedStages(repo);
    await expect(promoteTransaction({
      repoRoot: repo,
      ...stages,
      failAfter: 'work',
      finalVerify: async () => {},
      hooks: {afterRollbackQuarantine: async ({workTarget}: {workTarget: string}) => {
        await writeFile(workTarget, 'late racer');
      }},
    })).rejects.toThrow(/rollback failed/);
    expect(await readFile(join(repo, 'public', 'work'), 'utf8')).toBe('late racer');
    const names = await readdir(join(repo, 'public'));
    expect(names.some((name) => name.startsWith('.work-backup-'))).toBe(true);
    expect(names.some((name) => name.startsWith('.work-failed-'))).toBe(true);
  });

  it('treats final verification as commit point and preserves backup on cleanup failure', async () => {
    const repo = await tempRoot();
    await seedOldTargets(repo);
    const stages = await seedStages(repo);
    await expect(promoteTransaction({
      repoRoot: repo,
      ...stages,
      finalVerify: async () => {},
      hooks: {beforeBackupCleanup: async () => { throw new Error('cleanup injected'); }},
    })).rejects.toThrow(/committed.*cleanup/i);
    expect(await readFile(join(repo, 'public', 'work', 'new.webp'), 'utf8')).toBe('new image');
    expect(await readFile(join(repo, 'src', 'data', 'public-works.json'), 'utf8')).toBe('new json');
    expect((await readdir(join(repo, 'public'))).some((name) => name.startsWith('.work-backup-'))).toBe(true);
  });
});

describe('exclusive export state', () => {
  it('stops on leftover stage state without removing evidence or leaving a new lock', async () => {
    const repo = await tempRoot();
    await mkdir(join(repo, 'public', '.work-stage-leftover'), {recursive: true});
    await mkdir(join(repo, 'src', 'data'), {recursive: true});
    await expect(runExport({sourceRoot: 'unused', catalog: 'unused', approval: 'unused'}, {repoRoot: repo})).rejects.toThrow(/leftover/);
    expect(await readdir(join(repo, 'public'))).toContain('.work-stage-leftover');
    await expect(readFile(join(repo, '.export-assets.lock'))).rejects.toThrow();
  });
});

describe('public WebP bijection', () => {
  it('requires exact unique references, WebP-only nonhidden files, decodable dimensions and stripped metadata', async () => {
    const root = await tempRoot();
    const work = join(root, 'work');
    await mkdir(join(work, 'case'), {recursive: true});
    const bytes = await sharp({create: {width: 16, height: 12, channels: 3, background: '#fff'}}).webp({quality: 82}).toBuffer();
    await writeFile(join(work, 'case', 'asset-w16.webp'), bytes);
    const sources = [{src: 'work/case/asset-w16.webp', width: 16, height: 12}];
    await expect(verifyBijection(work, sources)).resolves.toBeUndefined();
    await expect(verifyBijection(work, [...sources, ...sources])).rejects.toThrow(/duplicate/);
    await writeFile(join(work, 'case', '.hidden.webp'), bytes);
    await expect(verifyBijection(work, sources)).rejects.toThrow(/hidden/);
  });

  it('rejects a WebP whose metadata parses but whose full pixel decode is corrupt', async () => {
    const root = await tempRoot();
    const work = join(root, 'work');
    await mkdir(join(work, 'case'), {recursive: true});
    const pixels = Buffer.alloc(300 * 300 * 3);
    for (let index = 0; index < pixels.length; index += 1) pixels[index] = (index * 37 + Math.floor(index / 97)) % 256;
    const encoded = await sharp(pixels, {raw: {width: 300, height: 300, channels: 3}}).webp({quality: 82}).toBuffer();
    let corrupt: Buffer | undefined;
    const step = Math.max(1, Math.floor(encoded.length / 500));
    outer: for (const size of [1, 2, 4, 8, 16, 32, 64]) {
      for (let offset = 32; offset < encoded.length - size; offset += step) {
        const candidate = Buffer.from(encoded);
        candidate.fill(0, offset, offset + size);
        try {
          const metadata = await sharp(candidate, {failOn: 'error', animated: false}).metadata();
          if (metadata.width !== 300 || metadata.height !== 300) continue;
          try {
            await sharp(candidate, {failOn: 'error', animated: false}).raw().toBuffer();
          } catch {
            corrupt = candidate;
            break outer;
          }
        } catch {}
      }
    }
    expect(corrupt, 'fixture must preserve metadata while breaking full decode').toBeDefined();
    await writeFile(join(work, 'case', 'asset-w300.webp'), corrupt!);
    await expect(sharp(corrupt!, {failOn: 'error'}).metadata()).resolves.toMatchObject({width: 300, height: 300});
    await expect(verifyBijection(work, [{src: 'work/case/asset-w300.webp', width: 300, height: 300}])).rejects.toThrow();
  });
});
