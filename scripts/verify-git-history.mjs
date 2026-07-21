import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {TextDecoder} from 'node:util';

import {
  assertSafeRepositoryPath,
  readGitObjectsBatch,
  runGitBuffer,
  sanitizedGitEnv,
  scanArtifactBytes,
  verifyGitRepositoryState,
} from './verify-public-security.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export function parseReachableObjects(buffer) {
  const bytes = Buffer.from(buffer);
  const decoder = new TextDecoder('utf-8', {fatal: true});
  const records = [];
  let precedingObject = null;
  let offset = 0;
  while (offset < bytes.length) {
    const nul = bytes.indexOf(0, offset);
    if (nul === -1) throw new Error('history object list is not NUL-delimited');
    const record = bytes.subarray(offset, nul);
    offset = nul + 1;
    if (record.length === 0) continue;
    if (record.subarray(0, 5).toString('ascii') === 'path=') {
      if (!precedingObject || precedingObject.path !== null) throw new Error('history object list has an orphan path');
      try {
        precedingObject.path = decoder.decode(record.subarray(5));
      } catch {
        throw new Error('history path encoding policy violation');
      }
      if (!precedingObject.path) throw new Error('history object list has an empty path');
      continue;
    }
    const separator = record.indexOf(0x20);
    const oidBytes = separator === -1 ? record : record.subarray(0, separator);
    const oid = oidBytes.toString('ascii');
    if (!/^[0-9a-f]{40,64}$/.test(oid)) throw new Error('history object list has an invalid object ID');
    let path = null;
    if (separator !== -1) {
      try {
        path = decoder.decode(record.subarray(separator + 1));
      } catch {
        throw new Error('history path encoding policy violation');
      }
      if (!path) throw new Error('history object list has an empty path');
    }
    precedingObject = {oid, path};
    records.push(precedingObject);
  }
  return records;
}

export async function readGitObjectTypesBatch({repoRoot, oids}) {
  const unique = [...new Set(oids)];
  if (unique.length === 0) return new Map();
  const child = spawn('git', ['--no-replace-objects', 'cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], {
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

  let pending = '';
  const types = new Map();
  try {
    for await (const chunk of child.stdout) {
      pending += chunk.toString('ascii');
      while (true) {
        const newline = pending.indexOf('\n');
        if (newline === -1) break;
        const line = pending.slice(0, newline);
        pending = pending.slice(newline + 1);
        const match = /^([0-9a-f]{40,64}) ([a-z]+) (\d+)$/.exec(line);
        if (!match) throw new Error('history batch-check response is invalid');
        if (types.has(match[1])) throw new Error('history batch-check returned a duplicate object');
        if (match[1] !== unique[types.size]) throw new Error('history batch-check response order is invalid');
        types.set(match[1], {type: match[2], size: Number(match[3])});
      }
    }
    await writeRequests;
  } catch (error) {
    child.stdin.destroy();
    child.stdout.destroy();
    child.kill();
    await Promise.allSettled([writeRequests, closePromise]);
    throw error;
  }
  const [code] = await closePromise;
  if (code !== 0 || stderrBytes > 0 || pending.length !== 0 || types.size !== unique.length) {
    throw new Error('history batch-check failed');
  }
  return types;
}

export function parseTreeEntries(buffer) {
  const bytes = Buffer.from(buffer);
  const decoder = new TextDecoder('utf-8', {fatal: true});
  const entries = [];
  let offset = 0;
  while (offset < bytes.length) {
    const nul = bytes.indexOf(0, offset);
    if (nul === -1) throw new Error('history tree list is not NUL-delimited');
    const record = bytes.subarray(offset, nul);
    offset = nul + 1;
    if (record.length === 0) continue;
    const tab = record.indexOf(0x09);
    if (tab === -1) throw new Error('history tree record is invalid');
    const header = record.subarray(0, tab).toString('ascii');
    const match = /^(\d{6}) ([a-z]+) ([0-9a-f]{40,64})$/.exec(header);
    if (!match) throw new Error('history tree header is invalid');
    let path;
    try {
      path = decoder.decode(record.subarray(tab + 1));
    } catch {
      throw new Error('history tree path encoding policy violation');
    }
    if (!path) throw new Error('history tree path is empty');
    entries.push({mode: match[1], type: match[2], oid: match[3], path});
  }
  return entries;
}

export async function verifyGitHistory({repoRoot = REPO_ROOT} = {}) {
  await verifyGitRepositoryState({repoRoot});
  const initialReachable = await runGitBuffer(repoRoot, ['rev-list', '--objects', '--all', '-z']);
  const records = parseReachableObjects(initialReachable);
  const pathsByOid = new Map();
  let pathCount = 0;
  for (const {oid, path} of records) {
    if (path === null) continue;
    assertSafeRepositoryPath(path, {scope: 'history'});
    const paths = pathsByOid.get(oid) ?? [];
    paths.push(path);
    pathsByOid.set(oid, paths);
    pathCount += 1;
  }

  const types = await readGitObjectTypesBatch({repoRoot, oids: records.map(({oid}) => oid)});
  const commitOids = [...types].filter(([, value]) => value.type === 'commit').map(([oid]) => oid);
  const directTreeOids = records
    .filter(({oid, path}) => path === null && types.get(oid)?.type === 'tree')
    .map(({oid}) => oid);
  for (const treeish of [...new Set([...commitOids, ...directTreeOids])]) {
    const entries = parseTreeEntries(await runGitBuffer(repoRoot, ['ls-tree', '-r', '-z', '--full-tree', treeish]));
    const foldedPaths = entries.map(({path}) => path.toLocaleLowerCase('en-US'));
    if (new Set(foldedPaths).size !== foldedPaths.length) throw new Error('history case-collision policy violation');
    for (const entry of entries) {
      if (entry.mode === '160000') throw new Error('history gitlink policy violation');
      if (!['100644', '100755'].includes(entry.mode) || entry.type !== 'blob') throw new Error('history mode policy violation');
      if (types.get(entry.oid)?.type !== 'blob') throw new Error('history tree references an unenumerated blob');
      assertSafeRepositoryPath(entry.path, {scope: 'history'});
      const paths = pathsByOid.get(entry.oid) ?? [];
      if (!paths.includes(entry.path)) paths.push(entry.path);
      pathsByOid.set(entry.oid, paths);
    }
  }
  const blobOids = [...types].filter(([, value]) => value.type === 'blob').map(([oid]) => oid);
  await readGitObjectsBatch({
    repoRoot,
    oids: blobOids,
    onObject: async ({oid, type, size, bytes}) => {
      if (type !== 'blob' || size !== bytes.length) throw new Error('history blob batch response is invalid');
      const paths = pathsByOid.get(oid);
      if (!paths || paths.length === 0) throw new Error('history blob has no reachable path identity');
      for (const path of paths) {
        await scanArtifactBytes({
          path,
          bytes,
          scope: 'history',
          published: path === 'src/data/public-works.json' || path.startsWith('public/') || path.startsWith('dist/'),
          verifyBinary: true,
        });
      }
    },
  });
  const finalReachable = await runGitBuffer(repoRoot, ['rev-list', '--objects', '--all', '-z']);
  if (!initialReachable.equals(finalReachable)) throw new Error('history reachable-set changed during verification');
  await verifyGitRepositoryState({repoRoot});
  const completePathCount = [...pathsByOid.values()].reduce((sum, paths) => sum + paths.length, 0);
  return {objects: types.size, blobs: blobOids.length, paths: Math.max(pathCount, completePathCount)};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await verifyGitHistory();
    process.stdout.write(`Git history verified: ${result.objects} reachable objects, ${result.blobs} blobs, ${result.paths} paths.\n`);
  } catch (error) {
    process.stderr.write(`Git history verification failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
