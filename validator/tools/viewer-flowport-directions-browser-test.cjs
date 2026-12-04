const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');

const root = path.resolve(__dirname, '../src/main/resources/static');
const fixture = process.argv[2];
if (!fixture) throw new Error('Pass a model JSON imported from the source XMI.');
const model = JSON.parse(fs.readFileSync(fixture, 'utf8'));
const diagram = model.diagrams.find(d => d.name === 'Distiller' && d.type === 'Internal Block Diagram');
assert.ok(diagram, 'Distiller internal block diagram exists');
const screenshot = path.resolve(__dirname, '../../_work/flowport-direction-20261121/distiller-ibd.png');
fs.mkdirSync(path.dirname(screenshot), { recursive: true });

let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + `window.flowPortAudit={render(model,id){currentModel=model;return buildDiagramSvg(model.diagrams.find(d=>d.id===id));}};\n` + app.slice(boundary);

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('http://flowport.test/**', route => {
      const name = new URL(route.request().url()).pathname;
      if (name.startsWith('/api/')) return route.fulfill({ json: { data: [] } });
      const file = path.join(root, name === '/' ? 'index.html' : name);
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      let body = name === '/js/app.js' ? app : fs.readFileSync(file, 'utf8');
      if (name === '/') body = body.replace('<script src="js/workspace.js"></script>', '');
      return route.fulfill({ contentType: name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html', body });
    });
    await page.goto('http://flowport.test/');
    const result = await page.evaluate(({ model, id }) => {
      const before = JSON.stringify(model.elements);
      const markup = flowPortAudit.render(model, id);
      const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
      if (doc.querySelector('parsererror')) throw new Error('invalid SVG');
      const directions = Array.from(doc.querySelectorAll('[data-flow-port-direction]'))
        .map(g => ({ direction: g.getAttribute('data-flow-port-direction'), paths: g.querySelectorAll('path').length }));
      const hiddenModel = structuredClone(model);
      hiddenModel.views.filter(v => v.diagramId === id && v.kind === 'Port').forEach(v => {
        let props = {};
        try { props = JSON.parse(v.style.mdDisplayProperties || '{}'); } catch (_) { }
        props.SHOW_PORT_DIRECTION = 'false';
        v.style.mdDisplayProperties = JSON.stringify(props);
      });
      const hidden = new DOMParser().parseFromString(flowPortAudit.render(hiddenModel, id), 'image/svg+xml');
      return { markup, directions, hiddenCount: hidden.querySelectorAll('[data-flow-port-direction]').length, semanticsUnchanged: before === JSON.stringify(model.elements) };
    }, { model, id: diagram.id });
    assert.ok(result.directions.some(item => item.direction === 'in'));
    assert.ok(result.directions.some(item => item.direction === 'out'));
    assert.ok(result.directions.every(item => item.paths === (item.direction === 'inout' ? 2 : 1)));
    assert.equal(result.hiddenCount, 0);
    assert.equal(result.semanticsUnchanged, true);
    assert.deepEqual(errors, []);
    await page.setContent('<style>body{margin:0;background:#fff}svg{width:1500px;height:auto}</style>' + result.markup);
    await page.screenshot({ path: screenshot, fullPage: true });
    console.log(JSON.stringify({ status: 'PASS', flowPortGlyphs: result.directions.length,
      directions: result.directions.reduce((acc, item) => (acc[item.direction] = (acc[item.direction] || 0) + 1, acc), {}),
      respectsSourceVisibility: true, semanticModelUnchanged: true, screenshot, errors }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
