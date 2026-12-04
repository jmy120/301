const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');

const root = path.resolve(__dirname, '../src/main/resources/static');
const fixture = process.argv[2] || path.resolve(__dirname, '../../_work/values-compartment-20261119/distiller.live.json.enriched.json.requirement-enriched.json');
const model = JSON.parse(fs.readFileSync(fixture, 'utf8'));
const diagramId = '_12_1_32d0110_1176298881656_143640_2253';
const out = path.resolve(__dirname, '../../_work/requirement-diagram-20261121');
fs.mkdirSync(out, { recursive: true });

let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + `window.requirementAudit={render(model,id){currentModel=model;return buildDiagramSvg(model.diagrams.find(d=>d.id===id));}};\n` + app.slice(boundary);

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1050 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('http://requirement.test/**', route => {
      const name = new URL(route.request().url()).pathname;
      if (name.startsWith('/api/')) return route.fulfill({ json: { data: [] } });
      const file = path.join(root, name === '/' ? 'index.html' : name);
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      let body = name === '/js/app.js' ? app : fs.readFileSync(file, 'utf8');
      if (name === '/') body = body.replace('<script src="js/workspace.js"></script>', '');
      return route.fulfill({ contentType: name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html', body });
    });
    await page.goto('http://requirement.test/');
    const result = await page.evaluate(({ model, diagramId }) => {
      const before = JSON.stringify(model);
      const markup = requirementAudit.render(model, diagramId);
      const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
      if (parsed.querySelector('parsererror')) throw new Error('invalid SVG');
      const svg = parsed.documentElement;
      const group = id => svg.querySelector('[data-vid="' + id + '"]');
      const noteIds = ['_12_1_32d0110_1176300426328_708816_2664', '_12_1_32d0110_1176300431031_101967_2665'];
      const noteDashes = noteIds.map(id => group(id)?.querySelector('[data-edge-ink]')?.getAttribute('stroke-dasharray'));
      const requirementGroups = Array.from(svg.querySelectorAll('g[data-kind="element"][data-vid]'))
        .filter(g => g.textContent.includes('Id = "') && g.textContent.includes('Text = "'));
      const rationaleGroup = group('_12_1_32d0110_1176300399375_628489_2656');
      const rationale = rationaleGroup ? Array.from(rationaleGroup.querySelectorAll('text')).map(node => node.textContent).join(' ').replace(/\s+/g, ' ') : '';
      const nav = ['_16_8beta_2104050f_1268367991561_564754_11515', '_16_8beta_2104050f_1268367991566_337034_11523']
        .map(id => ({ text: group(id)?.textContent || '', target: group(id)?.getAttribute('data-diagram-id') || '' }));
      return {
        markup,
        noteDashes,
        containment: (() => {
          const ink = group('_12_1_32d0110_1176299254734_159958_2371')?.querySelector('[data-edge-ink]');
          return { path: ink?.getAttribute('d'), marker: ink?.getAttribute('marker-start') };
        })(),
        requirementCount: requirementGroups.length,
        requirementDividers: svg.querySelectorAll('[data-requirement-divider]').length,
        deriveLabels: Array.from(svg.querySelectorAll('[data-edge-label] text')).filter(t => t.textContent === '«deriveReqt»').map(t => ({ x: Number(t.getAttribute('x')), y: Number(t.getAttribute('y')) })),
        hasOriginalId: requirementGroups.some(g => g.textContent.includes('S0.0')),
        hasOriginalText: requirementGroups.some(g => g.textContent.includes('Describe a system for purifying dirty water.')),
        hasDeriveLabel: Array.from(svg.querySelectorAll('[data-edge-label]')).some(g => g.textContent.includes('«deriveReqt»')),
        packageText: group('_12_1_32d0110_1176298966640_589525_2277')?.textContent || '',
        rationale,
        nav,
        indexIconPaths: group('_16_8beta_2104050f_1268367985289_230596_11493')?.querySelectorAll('path').length || 0,
        tableIconPaths: group('_16_8beta_2104050f_1268368022136_231483_11644')?.querySelectorAll('path').length || 0,
        modelUnchanged: before === JSON.stringify(model)
      };
    }, { model, diagramId });
    assert.deepEqual(result.noteDashes, ['6 4', '6 4']);
    assert.deepEqual(result.containment, { path: 'M81,204L81,249L98,249', marker: 'url(#mdContainment)' });
    assert.equal(result.requirementCount, 8);
    assert.equal(result.requirementDividers, 8);
    assert.deepEqual(result.deriveLabels, [{ x: 74.5, y: 435 }]);
    assert.ok(result.hasOriginalId && result.hasOriginalText);
    assert.ok(result.hasDeriveLabel);
    assert.ok(result.packageText.includes('Source_Requirements'));
    assert.ok(result.packageText.includes('(Distiller.Distiller Requirements)'));
    assert.ok(result.rationale.includes('the water must be purified by distillation'));
    assert.ok(!result.rationale.includes('…'));
    assert.deepEqual(result.nav.map(item => item.text.includes('«') && item.target.length > 0), [true, true]);
    assert.ok(result.indexIconPaths >= 2 && result.tableIconPaths >= 2);
    assert.equal(result.modelUnchanged, true);
    assert.deepEqual(errors, []);

    await page.setContent('<style>body{margin:0;background:#fff}svg{width:100%;height:auto}</style>' + result.markup);
    await page.screenshot({ path: path.join(out, 'top-level-requirements.png'), fullPage: true });
    console.log(JSON.stringify({ status: 'PASS', requirements: result.requirementCount, noteAnchorDash: result.noteDashes, deriveReqtLabel: result.hasDeriveLabel, packageHeader: true, rationaleText: true, navigationIcons: result.nav.length, embeddedDiagramIcons: true, geometryAndSemanticsUnchanged: result.modelUnchanged, screenshot: path.join(out, 'top-level-requirements.png') }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
