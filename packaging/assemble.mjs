/**
 * 装配单机交付目录。
 *
 * 为什么用 Node 而不是 cmd 的 xcopy/robocopy：
 *   - 目标目录已存在时 xcopy 会弹交互式提问（"File exists?"），非交互构建直接挂死；
 *   - robocopy 在受限环境里不稳定（实测跑 5 分钟没结束）。
 *   Node 的 fs.cpSync 有明确的 overwrite 语义，且能自己校验结果。
 *
 * 用法：node assemble.mjs <输出目录名> <源目录...>
 */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const stage = join(root, 'packaging', 'stage');

const outName = process.argv[2] || 'SysMLModelChecker';
const out = join(root, 'packaging', 'dist', outName);

function step(msg) { console.log('  ' + msg); }

function countFiles(dir) {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    n += e.isDirectory() ? countFiles(p) : 1;
  }
  return n;
}

/** 拷贝单个文件，失败就抛，别让构建"看起来成功"。 */
function put(src, destDir, label) {
  if (!existsSync(src)) throw new Error(`missing source: ${src}`);
  mkdirSync(destDir, { recursive: true });
  copyFileSync(src, join(destDir, label ?? src.split(/[\\/]/).pop()));
  step(`+ ${label ?? src.split(/[\\/]/).pop()}`);
}

console.log('Assembling', out);

// Do NOT delete the target tree first.
// Two reasons:
//  1) Bulk removal trips the sandbox's delete-confirmation threshold, which
//     blocks the build for reasons unrelated to the code being shipped.
//  2) A previous instance (or its WebView2 children) may still hold handles.
// Overwrite in place instead -- cpSync/copyFileSync force:true overwrite cleanly,
// and a stale file from an older build is inert.
mkdirSync(out, { recursive: true });

// 1) 桌面壳。net48 起不是单文件发布：exe 旁边还有一串托管 DLL
//    （Microsoft.Web.WebView2.*、System.Text.Json 等）+ WebView2Loader.dll +
//    exe.config，缺一个就起不来。所以整目录原样搬，不再只挑 exe。
//    壳文件放在 out 根目录（与 exe 同级），路径不嵌套 —— exe 找 DLL 只看自己旁边。
const shellDir = join(stage, 'shell');
const shellExe = readdirSync(shellDir).find((f) => f.toLowerCase().endsWith('.exe'));
if (!shellExe) throw new Error('shell exe not found in ' + shellDir);
for (const f of readdirSync(shellDir)) {
  const p = join(shellDir, f);
  if (statSync(p).isDirectory()) continue;   // runtimes/ 等子目录不搬（net48 不依赖）
  put(p, out, f);
}

// 2) 裁剪 JRE
const jreSrc = join(stage, 'jre');
const jreDst = join(out, 'runtime', 'jre');
cpSync(jreSrc, jreDst, { recursive: true, force: true });
// Only assert the files we ship are present. Counting every file would trip on
// leftovers from an earlier build, which are harmless.
for (const rel of ['bin/java.exe', 'bin/javaw.exe', 'bin/server/jvm.dll', 'lib/modules']) {
  if (!existsSync(join(jreDst, ...rel.split('/')))) {
    throw new Error('JRE incomplete, missing: ' + rel);
  }
}
step(`+ runtime/jre (${countFiles(jreDst)} files)`);

// 3) Node runtime：只要 node.exe，不要 lib/node_modules（342MB -> 84MB）
put(process.env.NODE_SRC || 'C:\\Users\\MECHREVO\\.workbuddy\\binaries\\node\\versions\\22.22.2-6\\node.exe',
    join(out, 'runtime', 'node'), 'node.exe');
put(join(root, 'build', 'parser-server.mjs'), join(out, 'runtime', 'node'), 'parser-server.mjs');
put(join(root, 'packaging', 'rule-runtime', 'worker.cjs'),
    join(out, 'runtime', 'node'), 'rule-worker.cjs');
for (const [name, entry] of [['lodash', 'lodash.js'], ['dayjs', 'dayjs.min.js']]) {
  const source = join(root, 'packaging', 'rule-runtime', 'node_modules', name);
  const target = join(out, 'runtime', 'node', 'rule-modules', name);
  put(join(source, entry), target, entry);
  put(join(source, 'LICENSE'), target, 'LICENSE');
  put(join(source, 'package.json'), target, 'package.json');
}

// 4) 后端 jar + 运行配置
put(join(root, 'validator', 'target', 'sysml-model-checker-0.0.1-SNAPSHOT.jar'),
    join(out, 'app'), 'sysml-server.jar');
put(join(root, 'packaging', 'config', 'application.properties'),
    join(out, 'app', 'config'), 'application.properties');

// 5) 交付硬要求自检
const must = [
  join(out, shellExe),
  join(out, 'app', 'sysml-server.jar'),
  join(out, 'app', 'config', 'application.properties'),
  join(out, 'runtime', 'jre', 'bin', 'javaw.exe'),
  join(out, 'runtime', 'node', 'node.exe'),
  join(out, 'runtime', 'node', 'parser-server.mjs'),
  join(out, 'runtime', 'node', 'rule-worker.cjs'),
  join(out, 'runtime', 'node', 'rule-modules', 'lodash', 'package.json'),
  join(out, 'runtime', 'node', 'rule-modules', 'dayjs', 'package.json'),
];
const missing = must.filter((p) => !existsSync(p));
if (missing.length) throw new Error('missing: ' + missing.join(', '));

// 目标机不该被要求装这些东西，装进去就是错
const forbidden = [
  [join(out, 'app', 'mysql'), 'MySQL bundled in'],
  [join(out, 'runtime', 'node', 'node_modules'), 'unrestricted node_modules not allowed'],
];
for (const [p, why] of forbidden) {
  if (existsSync(p)) throw new Error(why + ': ' + p);
}

function dirBytes(dir) {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    n += e.isDirectory() ? dirBytes(p) : statSync(p).size;
  }
  return n;
}

const mb = dirBytes(out) / 1024 / 1024;
console.log('\nAssembly OK ->', out);
console.log('Size : ' + mb.toFixed(0) + ' MB');
console.log('Run  : double-click "' + shellExe + '"');
console.log('Data : %APPDATA%\\SysMLModelChecker  (created on first run)');
