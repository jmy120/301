const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '../src/main/resources/static');
const out = path.resolve(__dirname, '../../_work/property-panel-20261119');
const input = process.argv[2];
if (!input) throw new Error('Usage: node property-panel-browser-test.cjs <ParsedModel.json>');
const model = JSON.parse(fs.readFileSync(input, 'utf8'));
const typedId = '_2026x_4680178_1784721194671_45821_3038';
const missingId = '_2026x_4680178_1784721194671_953622_3039';
const typeId = '_2026x_4680178_1784721194002_730703_2957';
const diagram = model.diagrams.find(d => d.name === '中高轨导航星座' && d.type === 'Internal Block Diagram');
let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
app = app.slice(0, boundary) + `window.propertyPanelTest={show:(kind,id)=>{renderProps(kind,id);switchRightTab('props');},snapshot:()=>JSON.stringify(currentModel),replace:model=>{currentModel=model;}};\n` + app.slice(boundary);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1912, height: 1000 } });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.addInitScript(({ model, diagram }) => {
      localStorage.setItem('sysml.currentModel', JSON.stringify(model));
      localStorage.setItem('sysml.openDocs', JSON.stringify({ tabs: diagram ? [{ id: diagram.id, name: diagram.name }] : [], active: diagram?.id }));
    }, { model, diagram });
    await page.route('http://props.test/**', route => {
      const name = new URL(route.request().url()).pathname;
      if (name.startsWith('/api/')) return route.fulfill({ json: { data: [] } });
      const file = path.join(root, name === '/' ? 'index.html' : name);
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      let body = name === '/js/app.js' ? app : fs.readFileSync(file);
      if (name === '/') body = body.toString().replace('<script src="js/workspace.js"></script>', '');
      return route.fulfill({ contentType: file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html', body });
    });
    await page.goto('http://props.test/');
    await page.waitForFunction(() => typeof window.propertyPanelTest === 'object');
    const show = (kind, id) => page.evaluate(({ kind, id }) => propertyPanelTest.show(kind, id), { kind, id });
    const panel = page.locator('#rtab-props');
    const group = panel.locator('.prop-group').filter({ has: page.locator('.pg-head > span', { hasText: /^属性表/ }) });
    const row = key => group.locator('.prop').filter({ has: page.locator('.pk', { hasText: new RegExp('^' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }).locator('.pv');
    const snapshot = await page.evaluate(() => propertyPanelTest.snapshot());
    await show('element', typedId);
    assert.equal(await row('type').innerText(), 'Ka星间链路');
    assert.match(await row('type').locator('a').getAttribute('title'), new RegExp(typeId));
    assert.equal(await row('type').locator('a').getAttribute('data-ref-id'), typeId, 'resolve by ID, despite duplicate names');
    assert.equal(await row('xmi:id').innerText(), typedId, 'identity fields stay raw');
    const populatedKeys = await group.locator('.pk').allTextContents();
    await page.screenshot({ path: path.join(out, 'typed-port.png') });
    await row('type').locator('a').click();
    const basic = panel.locator('.prop-group').first();
    assert.equal(await basic.locator('.prop').filter({ has: page.locator('.pk', { hasText: /^ID$/ }) }).locator('.pv').innerText(), typeId, 'reference link navigates to the exact type');
    if (diagram) await page.locator('[data-doc="' + diagram.id + '"]').click();
    await show('element', missingId);
    assert.equal(await row('type').innerText(), '—');
    assert.equal(await row('type').getAttribute('title'), '当前导入数据未提供此值');
    assert.deepEqual(await group.locator('.pk').allTextContents(), populatedKeys, 'same category retains the same fields and order');
    await page.screenshot({ path: path.join(out, 'missing-type-port.png') });
    assert.equal(await page.evaluate(() => propertyPanelTest.snapshot()), snapshot, 'display and reference navigation never change model data');

    const item = (id, metaClass, stereotypes, attributes) => ({ id, metaClass, name: attributes?.name, stereotypes, attributes, childrenIds: [] });
    const targetName = '<img src=x onerror=alert(1)> 测试类型';
    const fixture = { elements: [
      item('target', 'uml:Class', ['InterfaceBlock'], { name: targetName }),
      item('sample-a', 'uml:Port', ['ProxyPort'], { type: 'target', optionalNote: 'only here', zero: 0, flag: false, emptyList: [], blank: '  ', name: 'target' }),
      item('sample-b', 'uml:Port', ['ProxyPort'], {}),
      item('sample-c', 'uml:Port', ['ProxyPort'], { type: 'missing-id' }),
      item('sample-d', 'uml:Port', ['ProxyPort'], { type: '#target' }),
      item('sample-e', 'uml:Port', ['ProxyPort'], { type: 'library.uml#target' }),
      item('sample-f', 'uml:Port', ['ProxyPort']),
      item('req', 'uml:Class', ['Requirement'], { text: 'Requirement only' }),
      item('block', 'uml:Class', ['Block'], {})
    ], relations: [item('relation', 'uml:Dependency', [], { client: 'target sample-a missing-id' })], diagrams: [{ id: 'diagram' }], views: [], source: {} };
    await page.evaluate(fixture => propertyPanelTest.replace(fixture), fixture);
    const fixtureBefore = await page.evaluate(() => propertyPanelTest.snapshot());
    await show('element', 'sample-a');
    assert.equal(await row('type').innerText(), targetName);
    assert.equal(await row('type').locator('img').count(), 0, 'reference names are escaped');
    assert.equal(await row('zero').innerText(), '0');
    assert.equal(await row('flag').innerText(), 'false');
    assert.equal(await row('emptyList').innerText(), '—');
    assert.equal(await row('blank').innerText(), '—');
    assert.equal(await row('name').innerText(), 'target', 'literal fields are not resolved as references');
    await show('element', 'sample-b');
    assert.equal(await row('optionalNote').innerText(), '—', 'other missing attributes remain visible');
    await show('element', 'sample-c');
    assert.equal(await row('type').innerText(), 'missing-id', 'unresolved references remain inspectable');
    assert.equal(await row('type').locator('a').count(), 0);
    await show('element', 'sample-d');
    assert.equal(await row('type').innerText(), targetName, 'fragment references resolve by ID');
    await show('element', 'sample-e');
    assert.equal(await row('type').innerText(), 'library.uml#target', 'external references do not resolve to an unrelated local ID');
    await show('element', 'sample-f');
    assert.equal(await row('type').innerText(), '—', 'missing attributes object is safe');
    await show('element', 'block');
    assert.equal(await row('text').count(), 0, 'Requirement fields do not leak onto Blocks');
    await show('relation', 'relation');
    assert.equal(await row('client').locator('a').count(), 2, 'multiple references resolve independently');
    assert.match(await row('client').innerText(), /missing-id/);
    await show('diagram', 'diagram');
    assert.equal(await panel.locator('.prop').filter({ has: page.locator('.pk', { hasText: /^图类型$/ }) }).locator('.pv').innerText(), '—');
    assert.equal(await page.evaluate(() => propertyPanelTest.snapshot()), fixtureBefore);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ status: 'PASS', realPortType: 'Ka星间链路', missingValue: '—', exactReferenceNavigation: true, stableAttributeFields: true, unchangedModels: true, escapedLabels: true, falseAndZeroPreserved: true, unresolvedReferencesPreserved: true, errors }));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
