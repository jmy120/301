/**
 * Win7 专用解析端打包：target=node12。
 *
 * 与 bundle-parser.mjs 的差别只有一处 —— esbuild 的 target 从 node20 降到 node12，
 * 外加 banner 里补两样 Node 12 没有的东西：
 *   1) 用 node:module 的 createRequire 给 fast-xml-parser 补 require；
 *   2) crypto.randomUUID 是 Node 14.17+ 才有的，这里用 randomBytes 现造一个。
 * 交付包里必须用这份产物：Node 22 的 bundle 用了 Win8+ 语法/API，
 * 在 Win7 上连进程都起不来（"无法定位程序输入点 GetSystemTimePreciseAsFileTime"）。
 *
 * 用法: node packaging/bundle-parser-win7.mjs [输出路径]
 * 默认输出 build/parser-server-win7.mjs
 */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const out = process.argv[2] || resolve(root, 'build', 'parser-server-win7.mjs');

const BANNER = [
  "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);",
  "import{randomBytes as __rb}from'node:crypto';",
  'if(!globalThis.crypto){globalThis.crypto={randomUUID(){const b=__rb(16);',
  'b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=b.toString(\'hex\');',
  "return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}};}",
].join('');

await build({
  entryPoints: [resolve(root, 'src', 'server.ts')],
  bundle: true,
  platform: 'node',
  target: 'node12',
  format: 'esm',
  outfile: out,
  banner: { js: BANNER },
  logLevel: 'info',
});

console.log('win7 parser bundle ->', out);
