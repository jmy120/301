import { parseModelInput } from '../src/input.js';
import { readFile, writeFile, mkdtemp, unlink, rmdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';

const fixtureRoot = process.env.SYSML_MODEL_FIXTURE_ROOT;
if (!fixtureRoot && !process.argv.slice(2).length) throw new Error('Set SYSML_MODEL_FIXTURE_ROOT or pass model paths explicitly; private fixtures are not distributed.');
const files = process.argv.slice(2).length ? process.argv.slice(2) : [
  join(fixtureRoot!, 'export/test1.xml'), join(fixtureRoot!, 'export/test2.xml'),
  join(fixtureRoot!, 'architecting-spacecraft（MagicDraw18.5）.mdzip')
];
const normalized = (model: unknown) => JSON.stringify(model, (_key, value) => value && value.schemaVersion && Array.isArray(value.elements)
  ? { ...value, id: '<generated-model-id>' } : value);
const directory = await mkdtemp('verification/real-models-');
const output = join(directory, 'result.json');
const cases = [];
try {
  for (const path of files) {
    const input = resolve(path), data = await readFile(input);
    const original = parseModelInput(data, input);
    const run = spawnSync(resolve('runtime/node.exe'), [resolve('dist/cli.cjs'), input, resolve(output), 'json'], { encoding: 'utf8' });
    if (run.status !== 0) throw new Error(run.stderr);
    const actual = JSON.parse(await readFile(output, 'utf8'));
    if (normalized(original) !== normalized(actual)) throw new Error(`Node 12 output mismatch: ${path}`);
    cases.push({ file: path, inputSha256: createHash('sha256').update(data).digest('hex'), passed: true, statistics: actual.statistics });
    console.log(`PASS Node 12 matches TypeScript source: ${path}`);
  }
} finally {
  await unlink(output).catch(() => {}); await rmdir(directory);
}
await writeFile('verification/real-model-report.json', JSON.stringify({ timestamp: new Date().toISOString(), runtime: 'Node.js 12.22.12 x64 (current host, not Win7)', cases }, null, 2));
