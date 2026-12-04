import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve, join } from 'node:path';

const archive = resolve('sysml-parser_win7_portable.zip');
const destination = resolve('verification/便携 验证');
await mkdir(destination, { recursive: true });
const quote = text => "'" + text.replaceAll("'", "''") + "'";
const extraction = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Expand-Archive -LiteralPath ${quote(archive)} -DestinationPath ${quote(destination)} -Force`], { encoding: 'utf8', windowsHide: true });
if (extraction.status !== 0) throw new Error(extraction.stderr);
const root = join(destination, 'sysml-parser_win7');
if ((await readdir(root)).includes('node_modules')) throw new Error('Unexpected deployment dependencies');
const sums = (await readFile(join(root, 'SHA256SUMS.txt'), 'utf8')).trim().split('\n');
for (const line of sums) {
  const [hash, file] = line.split('  ');
  const actual = createHash('sha256').update(await readFile(join(root, file))).digest('hex');
  if (actual !== hash) throw new Error(`Archive hash mismatch: ${file}`);
}
const verified = spawnSync(join(root, 'runtime/node.exe'), [join(root, 'scripts/verify-runtime.cjs')], { encoding: 'utf8', windowsHide: true, env: { ...process.env, NODE_PATH: '' } });
process.stdout.write(verified.stdout);
if (verified.status !== 0) throw new Error(verified.stderr || 'Portable verification failed');
await writeFile('verification/portable-package-report.json', JSON.stringify({
  timestamp: new Date().toISOString(), archiveSha256: createHash('sha256').update(await readFile(archive)).digest('hex'),
  filesVerified: sums.length, extractedDirectory: destination,
  nodeModulesIncluded: false, runtimeReport: JSON.parse(await readFile(join(root, 'verification/runtime-report.json'), 'utf8'))
}, null, 2));
console.log(`Portable archive verified: ${sums.length} files; Chinese/space installation path passed.`);
