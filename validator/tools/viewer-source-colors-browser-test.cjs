const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');

const root = path.resolve(__dirname, '../src/main/resources/static');
let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + `window.colorAudit = {
  render(model, diagramId) { currentModel = model; return buildDiagramSvg(model.diagrams.find(d => d.id === diagramId)); },
  edgeStyle
}; })();`;

const fixture = {
  id: 'source-color-fixture',
  elements: [
    { id: 'red', metaClass: 'uml:Class', name: 'Red', stereotypes: ['Block'], childrenIds: [] },
    { id: 'green', metaClass: 'uml:CallBehaviorAction', name: 'Green', attributes: {}, childrenIds: [] },
    { id: 'note', metaClass: 'uml:Comment', name: 'Note', attributes: {}, childrenIds: [] },
    { id: 'no-fill', metaClass: 'uml:NamedElement', name: 'No fill', attributes: {}, childrenIds: [] },
    { id: 'fallback', metaClass: 'uml:NamedElement', name: 'Fallback', attributes: {}, childrenIds: [] }
  ],
  relations: [{ id: 'edge', metaClass: 'uml:ControlFlow', sourceId: 'red', targetId: 'green' }],
  diagrams: [{ id: 'd', name: 'Colors', type: 'Activity Diagram' }],
  views: [
    { id: 'red-v', diagramId: 'd', kind: 'Class', modelElementId: 'red', bounds: '10,10,90,50', style: { mdDisplayProperties: JSON.stringify({ FILL_COLOR: '-65536', USE_FILL_COLOR: 'true', PEN_COLOR: '-16776961' }) } },
    { id: 'green-v', diagramId: 'd', kind: 'CallBehaviorAction', modelElementId: 'green', bounds: '150,10,90,50', style: { mdDisplayProperties: JSON.stringify({ FILL_COLOR: '-16711936', USE_FILL_COLOR: 'true', PEN_COLOR: '-16777216' }) } },
    { id: 'note-v', diagramId: 'd', kind: 'Comment', modelElementId: 'note', bounds: '250,10,70,50', style: { mdDisplayProperties: JSON.stringify({ FILL_COLOR: '-16711681', USE_FILL_COLOR: 'true', PEN_COLOR: '-65281' }) } },
    { id: 'no-fill-v', diagramId: 'd', kind: 'NamedElement', modelElementId: 'no-fill', bounds: '330,10,70,50', style: { mdDisplayProperties: JSON.stringify({ FILL_COLOR: '-16711936', USE_FILL_COLOR: 'false', PEN_COLOR: '-16777216' }) } },
    { id: 'fallback-v', diagramId: 'd', kind: 'NamedElement', modelElementId: 'fallback', bounds: '410,10,90,50', style: {} },
    { id: 'edge-v', diagramId: 'd', kind: 'ControlFlow', modelElementId: 'edge', bounds: '100,35;150,35;', style: { mdDisplayProperties: JSON.stringify({ PEN_COLOR: '-65536' }) } }
  ]
};

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('http://colors.test/**', route => {
      const name = new URL(route.request().url()).pathname;
      if (name.startsWith('/api/')) return route.fulfill({ json: { data: [] } });
      const file = path.join(root, name === '/' ? 'index.html' : name);
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      let body = name === '/js/app.js' ? app : fs.readFileSync(file, 'utf8');
      if (name === '/') body = body.replace('<script src="js/workspace.js"></script>', '');
      return route.fulfill({ contentType: name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html', body });
    });
    await page.goto('http://colors.test/');
    const report = await page.evaluate(model => {
      const svg = new DOMParser().parseFromString(colorAudit.render(model, 'd'), 'image/svg+xml');
      if (svg.querySelector('parsererror')) throw Error('invalid generated SVG');
      const group = id => svg.querySelector('[data-vid="' + id + '"]');
      const paint = node => {
        const value = node.getAttribute('fill');
        const match = value && value.match(/^url\(#(.+)\)$/);
        return match ? svg.querySelector('#' + match[1] + ' stop').getAttribute('stop-color') : value;
      };
      return {
        redFill: paint(group('red-v').querySelector(':scope > rect')),
        redPen: group('red-v').querySelector(':scope > rect').getAttribute('stroke'),
        greenFill: paint(group('green-v').querySelector(':scope > rect')),
        greenPen: group('green-v').querySelector(':scope > rect').getAttribute('stroke'),
        noteFill: paint(group('note-v').querySelector(':scope > polygon')),
        notePen: group('note-v').querySelector(':scope > polygon').getAttribute('stroke'),
        noFill: group('no-fill-v').querySelector(':scope > rect').getAttribute('fill'),
        fallbackFill: paint(group('fallback-v').querySelector(':scope > rect')),
        fallbackPen: group('fallback-v').querySelector(':scope > rect').getAttribute('stroke'),
        edgePen: group('edge-v').querySelector('[data-edge-ink]').getAttribute('stroke'),
        edgeStylePen: colorAudit.edgeStyle('uml:ControlFlow', 'ControlFlow', model.views.find(v => v.id === 'edge-v').style).pen
      };
    }, fixture);
    assert.deepEqual(report, {
      redFill: '#ff0000', redPen: '#0000ff',
      greenFill: '#00ff00', greenPen: '#000000',
      noteFill: '#00ffff', notePen: '#ff00ff', noFill: 'none',
      fallbackFill: '#FFFFCC', fallbackPen: '#424242',
      edgePen: '#ff0000', edgeStylePen: '#ff0000'
    });
    const markerColorPixels = await page.evaluate(async () => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="40"><defs><marker id="m" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="12" markerHeight="12" orient="auto"><path d="M0,0L11,6L0,12z" fill="context-stroke"/></marker></defs><path d="M10,20L75,20" fill="none" stroke="#ff0000" stroke-width="1.2" marker-end="url(#m)"/></svg>`;
      const image = new Image(); image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = 90; canvas.height = 40;
      const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(66, 10, 20, 20).data; let red = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 150 && pixels[i + 1] < 100 && pixels[i + 2] < 100 && pixels[i + 3] > 0) red++;
      return red;
    });
    assert.ok(markerColorPixels > 0, 'arrowhead marker must inherit its relation color');
    assert.deepEqual(errors, []);
    console.log('PASS source fills and pens override defaults across shape types; missing source colors retain defaults; relation pen uses source color');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
