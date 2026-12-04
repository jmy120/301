/**
 * 把解析端（TypeScript）打成一个自包含的 .mjs。
 *
 * 为什么不用命令行直接调 esbuild：cmd.exe 会把 --banner:js="..." 里的引号吃掉，
 * banner 变成裸表达式，esbuild 直接报错。放进 Node 脚本就没有这层转义。
 *
 * banner 的作用：产物是 ESM，但 fast-xml-parser 内部有 require()，
 * ESM 里没有 require，得用 createRequire 补一个。
 */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const out = resolve(root, 'build', 'parser-server.mjs');

await build({
  entryPoints: [resolve(root, 'src', 'server.ts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  outfile: out,
  banner: {
    js: "import{createRequire as __cr}from'module';const require=__cr(import.meta.url);",
  },
  logLevel: 'info',
});

console.log('parser bundle ->', out);