import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { builtinModules } from 'node:module';

// Build on a modern development machine; deploy only dist + the Node 12 runtime.
await mkdir('dist', { recursive: true });
for (const [entry, name] of [['src/index.ts', 'parser'], ['src/cli.ts', 'cli'], ['src/server.ts', 'server']]) {
  const result = await build({
    entryPoints: [entry], outfile: `dist/${name}.cjs`, bundle: true,
    platform: 'node', target: 'node12.22', format: 'cjs',
    sourcemap: false, legalComments: 'eof', metafile: true
  });
  for (const output of Object.values(result.metafile.outputs)) {
    for (const dependency of output.imports) {
      if (!builtinModules.includes(dependency.path)) throw new Error(`Unbundled dependency: ${dependency.path}`);
    }
  }
  const packages = new Map();
  for (const path of Object.keys(result.metafile.inputs)) {
    const normalized = path.replaceAll('\\', '/');
    const matches = [...normalized.matchAll(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)/g)];
    const match = matches.at(-1);
    if (match) packages.set(normalized.slice(0, match.index + match[0].length) + '/', match[1]);
  }
  await writeFile(`dist/${name}.meta.json`, JSON.stringify(result.metafile, null, 2));
  if (name === 'parser') {
    let notices = 'Bundled third-party dependencies (exact versions from package-lock.json)\n';
    for (const [base, pkg] of [...packages].sort()) {
      const manifest = JSON.parse(await readFile(`${base}package.json`, 'utf8'));
      notices += `\n=== ${pkg} ${manifest.version} (${manifest.license ?? 'see license'}) ===\n`;
      let found = false;
      for (const filename of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE.MD', 'license', 'LICENCE']) {
        try { notices += await readFile(base + filename, 'utf8'); found = true; break; } catch {}
      }
      if (!found) {
        // Some npm packages omit their repository-level license file.
        notices += await readFile(`licenses/${pkg.replace('/', '__')}.txt`, 'utf8');
      }
      notices += '\n';
    }
    await writeFile('dist/THIRD-PARTY-NOTICES.txt', notices);
  }
}
console.log('Built Node 12.22 CommonJS parser and CLI (dependencies bundled).');
