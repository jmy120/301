'use strict';

// This file is the only Node code with filesystem/process access. User rules run
// inside a separate vm context with neither Node globals nor native modules.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const readline = require('readline');

const allowedPackages = new Set(JSON.parse(process.env.RULE_PACKAGES || '[]'));
const configuredRoot = process.env.RULE_MODULES;
const moduleRoot = configuredRoot || path.join(__dirname, 'node_modules');
const packageCache = new Map();
const nativeModules = new Set(['fs', 'path', 'http', 'https', 'net', 'tls', 'dgram',
  'child_process', 'worker_threads', 'cluster', 'os', 'process', 'v8', 'vm',
  'module', 'url', 'zlib', 'crypto', 'async_hooks', 'inspector', 'perf_hooks']);

function safeRequire(request, context, timeoutMs) {
  const name = String(request);
  if (!allowedPackages.has(name)) {
    throw new Error(`不允许加载模块 "${name}"；仅允许: ${[...allowedPackages].join(', ') || '(无)'}`);
  }
  if (nativeModules.has(name) || name.startsWith('node:')) {
    throw new Error(`规则脚本不能加载 Node 内置模块 "${name}"`);
  }
  if (!packageCache.has(name)) {
    const entry = name === 'lodash' ? 'lodash.js' : 'dayjs.min.js';
    packageCache.set(name, fs.readFileSync(path.join(moduleRoot, name, entry), 'utf8'));
  }
  const module = { exports: {} };
  const previous = { module: context.module, exports: context.exports };
  // Lodash obtains its own realm this way. This does not expose Node globals.
  context.global = context;
  context.module = module;
  context.exports = module.exports;
  try {
    new vm.Script(packageCache.get(name), { filename: `package-${name}.js` })
      .runInContext(context, { timeout: timeoutMs, displayErrors: true });
  } finally {
    context.module = previous.module;
    context.exports = previous.exports;
    delete context.global;
  }
  return module.exports;
}

function execute(rule) {
  const log = [];
  activeLog = log;
  const console = Object.freeze({
    log: (...args) => log.push({ level: 'INFO', message: args.map(String).join(' ') }),
    info: (...args) => log.push({ level: 'INFO', message: args.map(String).join(' ') }),
    warn: (...args) => log.push({ level: 'WARN', message: args.map(String).join(' ') }),
    error: (...args) => log.push({ level: 'ERROR', message: args.map(String).join(' ') }),
  });
  const context = vm.createContext(Object.create(null), {
    name: 'restricted-sysml-rule',
    codeGeneration: { strings: false, wasm: false },
  });
  const module = { exports: {} };
  const exports = module.exports;
  const restrictedRequire = name => safeRequire(name, context, rule.timeoutMs);
  Object.assign(context, { module, exports, require: restrictedRequire,
    element: rule.element, context: rule.context, console });
  if (rule.library) {
    new vm.Script(rule.library, { filename: "rule-library.js" })
      .runInContext(context, { timeout: rule.timeoutMs, displayErrors: true });
  }
  let script = rule.script;
  const hasEntry = /\bfunction\s+main\s*\(|\bmodule\s*\.\s*exports\b|\bexports\s*\./.test(script);
  if (!hasEntry) {
    const functions = [...script.matchAll(/\bfunction\s+([A-Za-z_$][\w$]*)\s*\(\s*([A-Za-z_$][\w$]*)?/g)]
      .filter(match => match[2] === 'element');
    if (functions.length === 1) {
      script += `\nmodule.exports = ${functions[0][1]};`;
    } else {
      script = `module.exports = function main(element, context) {\n${/\breturn\b/.test(script) ? script : `return (${script});`}\n};`;
    }
  }
  const returned = new vm.Script(`${script}\n;typeof main === 'function' ? main : undefined`,
    { filename: `rule-${rule.ruleId}.js` })
    .runInContext(context, { timeout: rule.timeoutMs, displayErrors: true });
  const exported = module.exports;
  return new vm.Script(`(function invokeRule() {
    const exported = module.exports;
    const namedMain = typeof main === 'function' ? main : undefined;
    const value = typeof exported === 'function' || (exported && exported.check)
      ? exported : namedMain;
    if (value && typeof value.then === 'function') {
      throw new Error('Node 规则暂不支持 async/Promise 返回，请返回同步结果');
    }
    if (typeof value === 'function') return value(element, context);
    if (value && typeof value.check === 'function') return value.check(element, context);
    return value;
  })()`, { filename: `rule-${rule.ruleId}.js` })
    .runInContext(context, { timeout: rule.timeoutMs, displayErrors: true });
}

let activeLog = [];

function encode(value) {
  if (value === undefined) return { result: null };
  try {
    return { result: JSON.parse(JSON.stringify(value)) };
  } catch (error) {
    return { error: `脚本返回值不能转换为 JSON: ${error.message}` };
  }
}

const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on('line', line => {
  if (!line.trim()) return;
  let response;
  try {
    const rule = JSON.parse(line);
    response = encode(execute(rule));
  } catch (error) {
    response = { error: String(error && error.stack ? error.stack : error) };
  }
  response.log = activeLog;
  activeLog = [];
  process.stdout.write(`${JSON.stringify(response)}\n`);
});
