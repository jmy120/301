'use strict';
// This file deliberately runs without npm, TypeScript, node:test or node_modules.
const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert').strict;
const crypto = require('crypto');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');
const root = path.resolve(__dirname, '..');
const parser = require(path.join(root, 'dist', 'parser.cjs'));
const results = [];
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
function normalized(model) {
  return JSON.stringify(model, (_key, value) => value && value.schemaVersion && Array.isArray(value.elements)
    ? Object.assign({}, value, { id: '<generated-model-id>' }) : value);
}
async function check(name, action) {
  try { await action(); results.push({ name, passed: true }); console.log('PASS ' + name); }
  catch (error) { results.push({ name, passed: false, error: error.stack }); console.error('FAIL ' + name + ': ' + error.message); }
}
function request(port, method, route, data, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: route, headers: headers || {} }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.setTimeout(10000, () => req.destroy(new Error('HTTP request timed out')));
    req.on('error', reject); req.end(data);
  });
}
async function main() {
  await check('runtime version and architecture', () => {
    assert.equal(process.version, 'v12.22.12'); assert.equal(process.arch, 'x64');
    assert.equal(process.platform, 'win32');
  });
  const baseline = JSON.parse(fs.readFileSync(path.join(root, 'verification', 'baseline.json'), 'utf8'));
  for (const item of baseline.cases) {
    await check('baseline: ' + item.path, () => {
      const data = fs.readFileSync(path.join(root, item.path));
      assert.equal(sha(data), item.inputSha256, 'fixture hash');
      const model = parser.parseModelInput(data, item.path);
      assert.equal(sha(normalized(model)), item.outputSha256, 'semantic output differs from original');
      assert.deepEqual(model.statistics, item.statistics);
    });
  }
  const sample = fs.readFileSync(path.join(root, 'examples', 'sample.sysml.xml'));
  await check('UUID v4 without global Web Crypto', () => {
    const ids = new Set();
    for (let i = 0; i < 100; i++) {
      const id = parser.parseModelInput(sample).id;
      assert.ok(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(id));
      ids.add(id);
    }
    assert.equal(ids.size, 100);
  });
  await check('invalid XML rejected', () => assert.throws(() => parser.parseModelInput(Buffer.from('<xmi:XMI><bad></xmi:XMI>'))));
  await check('truncated MDZIP rejected', () => assert.throws(() => parser.parseModelInput(Buffer.from('PK\x03\x04'), 'bad.mdzip')));
  const work = fs.mkdtempSync(path.join(root, 'verification', 'runtime-'));
  const unicodeDir = path.join(work, '\u4e2d\u6587 path'); fs.mkdirSync(unicodeDir);
  const input = path.join(unicodeDir, '\u6a21\u578b sample.xml'); fs.writeFileSync(input, sample);
  const output = path.join(unicodeDir, '\u89e3\u6790 result.json');
  const moduleOutput = path.join(unicodeDir, 'result.mjs');
  const cli = path.join(root, 'dist', 'cli.cjs');
  await check('CLI JSON: Chinese paths, spaces and different working directory', () => {
    const result = spawnSync(process.execPath, [cli, input, output, 'json'], { cwd: os.tmpdir(), encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(normalized(JSON.parse(fs.readFileSync(output, 'utf8'))), normalized(parser.parseModelInput(sample, input)));
  });
  await check('CLI ES module export can be imported by Node 12', () => {
    const result = spawnSync(process.execPath, [cli, input, moduleOutput], { cwd: os.tmpdir(), encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const code = 'import(' + JSON.stringify(pathToFileURL(moduleOutput).href) + ').then(m=>{if(m.default!==m.parsedModel||m.parsedModel.schemaVersion!=="1.2.0")process.exit(1)}).catch(e=>{console.error(e);process.exit(1)})';
    const loaded = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
    assert.equal(loaded.status, 0, loaded.stderr);
  });
  await check('CLI errors return nonzero exit codes', () => {
    for (const args of [[], [input + '.missing', output], [input, output, 'bad-format']]) {
      const result = spawnSync(process.execPath, [cli].concat(args), { encoding: 'utf8' });
      assert.equal(result.status, 1, result.stderr);
    }
  });
  await check('parse.cmd launcher works from another working directory', () => {
    const batch = path.join(root, 'parse.cmd');
    const result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', '""' + batch + '" "' + input + '" "' + output + '" json"'], { cwd: os.tmpdir(), encoding: 'utf8', windowsHide: true, windowsVerbatimArguments: true });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(normalized(JSON.parse(fs.readFileSync(output, 'utf8'))), normalized(parser.parseModelInput(sample, input)));
  });
  let server;
  try {
    let port;
    await check('headless parser API starts under Node 12', async () => {
      server = spawn(process.execPath, [path.join(root, 'dist', 'server.cjs')], {
        cwd: os.tmpdir(), env: Object.assign({}, process.env, { PORT: '0' }), windowsHide: true
      });
      port = await new Promise((resolve, reject) => {
        let text = '', errors = '';
        const timer = setTimeout(() => reject(new Error('Server startup timeout: ' + errors)), 10000);
        server.stderr.on('data', chunk => { errors += chunk; });
        server.stdout.on('data', chunk => {
          text += chunk; const match = /127\.0\.0\.1:(\d+)/.exec(text);
          if (match) { clearTimeout(timer); resolve(Number(match[1])); }
        });
        server.on('error', error => { clearTimeout(timer); reject(error); });
        server.on('exit', code => { clearTimeout(timer); reject(new Error('Server exited: ' + code + ' ' + errors)); });
      });
    });
    if (port) {
      await check('API health', async () => {
        const res = await request(port, 'GET', '/health'); assert.equal(res.status, 200);
        assert.equal(JSON.parse(res.body).status, 'ok');
      });
      for (const item of [baseline.cases[0], baseline.cases.find(x => x.path.endsWith('resources-deflated.mdzip'))]) {
        await check('API import and export: ' + item.path, async () => {
          const data = fs.readFileSync(path.join(root, item.path));
          const res = await request(port, 'POST', '/api/models/import', data, { 'x-file-name': item.path, 'content-type': 'application/octet-stream' });
          assert.equal(res.status, 201, res.body);
          const model = JSON.parse(res.body); assert.equal(sha(normalized(model)), item.outputSha256);
          const tree = await request(port, 'GET', '/api/models/' + model.id + '/tree'); assert.equal(tree.status, 200);
          assert.ok(Array.isArray(JSON.parse(tree.body)));
          const exported = await request(port, 'GET', '/api/models/' + model.id + '/export.js'); assert.equal(exported.status, 200);
          assert.equal(exported.body, parser.serializeParsedModelModule(model));
        });
      }
      await check('API invalid XML and unknown route', async () => {
        assert.equal((await request(port, 'POST', '/api/models/import', '<x><bad></x>')).status, 400);
        assert.equal((await request(port, 'GET', '/unknown')).status, 404);
      });
    }
  } finally {
    if (server) server.kill();
  }
  // Remove only the known files created by this run.
  for (const file of [input, output, moduleOutput]) if (fs.existsSync(file)) fs.unlinkSync(file);
  fs.rmdirSync(unicodeDir); fs.rmdirSync(work);
  const report = {
    timestamp: new Date().toISOString(), node: process.version, arch: process.arch,
    platform: process.platform, osRelease: os.release(),
    win7KernelAndX64: process.platform === 'win32' && /^6\.1\./.test(os.release()) && process.arch === 'x64',
    osDetails: spawnSync('wmic', ['os', 'get', 'Caption,Version,ServicePackMajorVersion,OSArchitecture', '/value'], { encoding: 'utf8', windowsHide: true }).stdout || 'WMIC unavailable; verify edition and SP1 manually.',
    executableSha256: sha(fs.readFileSync(process.execPath)),
    passed: results.filter(x => x.passed).length, failed: results.filter(x => !x.passed).length, results
  };
  fs.writeFileSync(path.join(root, 'verification', 'runtime-report.json'), JSON.stringify(report, null, 2));
  console.log('\nPassed ' + report.passed + ', failed ' + report.failed + '.');
  console.log('OS ' + report.osRelease + '; Win7 x64 kernel: ' + report.win7KernelAndX64);
  if (!report.win7KernelAndX64) console.log('This run does not replace validation on Windows 7 Professional SP1 x64.');
  process.exitCode = report.failed ? 1 : 0;
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; });
