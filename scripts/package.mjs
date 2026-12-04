import { mkdir, mkdtemp, cp, copyFile, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { resolve, join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

await mkdir('portable', { recursive: true });
const stage = join(await mkdtemp(resolve('portable/package-')), 'sysml-parser_win7');
await mkdir(stage, { recursive: true });
// Package an explicit deployment allowlist; dist/ can contain local model audits.
// A fresh staging directory keeps stale/private files out of repeated builds.
await mkdir(join(stage, 'dist'));
for (const name of ['parser.cjs', 'cli.cjs', 'server.cjs', 'THIRD-PARTY-NOTICES.txt']) {
  await copyFile(join('dist', name), join(stage, 'dist', name));
}
await mkdir(join(stage, 'runtime'));
for (const name of ['node.exe', 'LICENSE.txt', 'NODE-BUILDING.md', 'provenance.json']) {
  await copyFile(join('runtime', name), join(stage, 'runtime', name));
}
await cp('schema', join(stage, 'schema'), { recursive: true });
await mkdir(join(stage, 'examples'), { recursive: true });
for (const name of await readdir('examples')) if (name.endsWith('.xml')) await copyFile(join('examples', name), join(stage, 'examples', name));
await mkdir(join(stage, 'scripts'), { recursive: true });
await copyFile('scripts/verify-runtime.cjs', join(stage, 'scripts/verify-runtime.cjs'));
await mkdir(join(stage, 'verification'), { recursive: true });
await cp('verification/fixtures', join(stage, 'verification/fixtures'), { recursive: true });
for (const name of ['baseline.json', 'ADAPTATION-REPORT.md', 'win7-runtime-report.json']) {
  await copyFile(join('verification', name), join(stage, 'verification', name));
}
await copyFile('README.md', join(stage, 'README.md'));
for (const name of ['parse.cmd', 'start-parser.cmd', 'verify-win7.cmd']) {
  const text = await readFile(name, 'utf8');
  await writeFile(join(stage, name), text.replace(/\r?\n/g, '\r\n'));
}
const hashes = [];
async function walk(dir) {
  for (const name of (await readdir(dir)).sort()) {
    const file = join(dir, name);
    if ((await stat(file)).isDirectory()) await walk(file);
    else if (name !== 'SHA256SUMS.txt') hashes.push(createHash('sha256').update(await readFile(file)).digest('hex') + '  ' + relative(stage, file).replaceAll('\\', '/'));
  }
}
await walk(stage); await writeFile(join(stage, 'SHA256SUMS.txt'), hashes.join('\n') + '\n');
const archive = resolve('sysml-parser_win7_portable.zip');
const quote = text => "'" + text.replaceAll("'", "''") + "'";
const run = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Compress-Archive -LiteralPath ${quote(stage)} -DestinationPath ${quote(archive)} -Force`], { encoding: 'utf8', windowsHide: true });
if (run.status !== 0) throw new Error(run.stderr);
console.log(`Packaged ${hashes.length} files: ${archive}`);
