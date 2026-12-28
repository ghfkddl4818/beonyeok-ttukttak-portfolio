import {portfolioPaths} from './video-assets.mjs';
import {createHash} from 'node:crypto';
import {lstat, readFile, readdir} from 'node:fs/promises';
import {join, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

import {topologyTotals, verifyPublicContent as verifyGeneratedContent} from './export-public-assets.mjs';

export {topologyTotals};

const REQUIRED_SUPPORT = new Map([
  ['fonts/WantedSansVariable.woff2', '4259E7E9A172E634C2CB419D793B84148990316341E910443E5D10965B2C8F16'],
  ['fonts/WantedSans-OFL.txt', 'ED7F0782830714D3C05EF2076A98694EE5D53D931FF5C1779FD1A6C7587F0A88'],
  ['robots.txt', '0A84873938B8FEB1AEFAEAB446B95DF07507C3E22A7B153DD3E7CE08226ACCF4'],
]);

const ROBOTS = 'User-agent: *\nAllow: /\nSitemap: https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/sitemap.xml\n';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex').toUpperCase();

const listPublicFiles = async (publicRoot) => {
  const files = [];
  const visit = async (directory) => {
    for (const entry of await readdir(directory, {withFileTypes: true})) {
      const absolute = join(directory, entry.name);
      const info = await lstat(absolute);
      if (info.isSymbolicLink()) throw new Error(`public entry must not be a symbolic link: ${entry.name}`);
      if (info.isDirectory()) await visit(absolute);
      else if (info.isFile()) files.push(relative(publicRoot, absolute).split(sep).join('/'));
      else throw new Error(`unsupported public entry: ${entry.name}`);
    }
  };
  await visit(publicRoot);
  return files.sort((a, b) => a.localeCompare(b, 'en'));
};

export async function verifyPublicStaticAllowlist({repoRoot, sourcePaths}) {
  const publicRoot = join(repoRoot, 'public');
  const expected = new Set([...sourcePaths, ...REQUIRED_SUPPORT.keys(), ...portfolioPaths]);
  const files = await listPublicFiles(publicRoot);
  const hasOg = files.includes('og.png');
  if (hasOg) {
    const layout = await readFile(join(repoRoot, 'src', 'layouts', 'BaseLayout.astro'), 'utf8');
    if (!layout.includes('og:image') || !layout.includes('/og.png')) {
      throw new Error('og.png is allowed only when the accepted OG metadata is wired');
    }
    expected.add('og.png');
  }
  const actual = new Set(files);
  const missing = [...expected].filter((path) => !actual.has(path));
  const extra = files.filter((path) => !expected.has(path));
  if (missing.length || extra.length || actual.size !== expected.size) {
    throw new Error(`public allowlist mismatch (missing: ${missing.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'})`);
  }

  for (const [path, digest] of REQUIRED_SUPPORT) {
    const bytes = await readFile(join(publicRoot, ...path.split('/')));
    if (sha256(bytes) !== digest) throw new Error(`public support hash mismatch: ${path}`);
  }
  const license = await readFile(join(publicRoot, 'fonts', 'WantedSans-OFL.txt'), 'utf8');
  if (!license.startsWith('Copyright 2024 The Wanted Sans Project Authors') ||
      !license.includes('SIL OPEN FONT LICENSE Version 1.1')) {
    throw new Error('Wanted Sans license text mismatch');
  }
  if (await readFile(join(publicRoot, 'robots.txt'), 'utf8') !== ROBOTS) {
    throw new Error('robots.txt content mismatch');
  }
}

export async function verifyPublicContent(options = {}) {
  const repoRoot = resolve(options.repoRoot ?? fileURLToPath(new URL('..', import.meta.url)));
  const result = await verifyGeneratedContent({...options, repoRoot});
  await verifyPublicStaticAllowlist({repoRoot, sourcePaths: result.sources.map(({src}) => src)});
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await verifyPublicContent();
    process.stdout.write(`Public content verified: ${result.totals.records} works, ${result.sources.length} responsive files.\n`);
  } catch (error) {
    process.stderr.write(`Public content verification failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
