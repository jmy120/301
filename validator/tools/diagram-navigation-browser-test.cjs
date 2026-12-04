const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');

const input = process.argv[2];
if (!input) throw new Error('Usage: node diagram-navigation-browser-test.cjs <ParsedModel.json>');
const model = JSON.parse(fs.readFileSync(input, 'utf8'));
const root = path.resolve(__dirname, '../src/main/resources/static');
let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + `
window.navigationTest = {
    load(model) { currentModel = model; initViewer(); renderTree(); },
    open(id) { openDiagram(findDiagram(id)); },
    state() { return { id: shownDiagramId, zoom: viewer.zoom, tx: viewer.tx, ty: viewer.ty, tabs: DOCS.tabs.length }; }
};
})();`;
const ids = new Set(model.diagrams.map(d => d.id));
const references = model.views.filter(v => v.presentationKind === 'graphic' &&
    ['Note', 'DiagramShape'].includes(v.kind) && ids.has(v.modelElementId) && v.modelElementId !== v.diagramId);
const groups = new Map();
for (const view of references) {
    if (!groups.has(view.diagramId)) groups.set(view.diagramId, []);
    groups.get(view.diagramId).push(view);
}
const [sourceId, views] = [...groups].sort((a, b) => b[1].length - a[1].length)[0];

(async () => {
    const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1760, height: 1050 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('http://navigation.test/**', async route => {
            const pathname = new URL(route.request().url()).pathname;
            if (pathname === '/js/app.js') return route.fulfill({ contentType: 'text/javascript', body: app });
            const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
            if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
            let body = fs.readFileSync(file);
            if (pathname === '/') body = body.toString('utf8').replace('<script src="js/workspace.js"></script>', '');
            return route.fulfill({ contentType: pathname.endsWith('.js') ? 'text/javascript' : pathname.endsWith('.css') ? 'text/css' : 'text/html', body });
        });
        await page.goto('http://navigation.test/');
        await page.evaluate(m => window.navigationTest.load(m), model);
        await page.evaluate(id => window.navigationTest.open(id), sourceId);
        assert.equal(await page.locator('#viewer-stage g[data-diagram-id]').count() >= views.length, true);
        for (const kind of ['Note', 'DiagramShape']) {
            const view = views.find(v => v.kind === kind);
            assert.ok(view, `fixture needs ${kind}`);
            await page.evaluate(id => window.navigationTest.open(id), sourceId);
            const link = page.locator(`#viewer-stage g[data-vid="${view.id}"]`).first();
            const rect = await link.locator(':scope > rect, :scope > path, :scope > polygon').first().boundingBox();
            assert.ok(rect);
            await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
            const state = await page.evaluate(() => window.navigationTest.state());
            assert.equal(state.id, view.modelElementId, `${kind} 真实鼠标点击应打开其目标图`);
            console.log(`PASS ${kind}: ${model.diagrams.find(d => d.id === state.id).name}`);
        }
        const requirementDiagram = model.diagrams.find(d => d.name === 'Example of requirements traceability');
        assert.ok(requirementDiagram);
        await page.evaluate(id => window.navigationTest.open(id), requirementDiagram.id);
        const compartmentViews = model.views.filter(v => v.diagramId === requirementDiagram.id &&
            /COMPARTMENT_ID_VALUES_compartmentChildren/.test(v.sourceXPath || ''));
        assert.equal(compartmentViews.length, 10);
        for (const v of compartmentViews) {
            assert.equal(await page.locator(`#viewer-stage g[data-vid="${v.id}"]`).count(), 0,
                `hidden compartment proxy ${v.id} must not be drawn as a separate shape`);
        }
        const scanner = model.elements.find(e => e.name === 'Mid-Range IR Scanner');
        const scannerView = model.views.find(v => v.diagramId === requirementDiagram.id && v.modelElementId === scanner.id && v.kind === 'Class');
        const scannerGroup = page.locator(`#viewer-stage g[data-vid="${scannerView.id}"]`);
        const scannerSvg = await scannerGroup.innerHTML();
        for (const name of ['data rate', 'spectral range']) {
            assert.ok(scannerSvg.includes(name), `classifier compartment should retain ${name}`);
        }
        const requirementSvg = await page.locator('#viewer-svg').innerHTML();
        assert.ok(requirementSvg.includes('sense thermal emissions'), 'operation compartment should render as text');
        console.log('PASS requirements diagram: hidden compartment overlays removed; classifier attributes retained');
        const requirementScreenshot = path.resolve(__dirname, '../../_work/requirements-diagram-fixed.png');
        await page.screenshot({ path: requirementScreenshot });
        await page.evaluate(id => window.navigationTest.open(id), sourceId);
        const view = views.find(v => v.kind === 'DiagramShape');
        const rect = await page.locator(`#viewer-stage g[data-vid="${view.id}"] > rect`).first().boundingBox();
        const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
        await page.mouse.move(x, y); await page.mouse.down();
        await page.mouse.move(x + 24, y + 10, { steps: 5 }); await page.mouse.up();
        assert.equal((await page.evaluate(() => window.navigationTest.state())).id, sourceId);
        assert.deepEqual(errors, []);
        console.log(`PASS 拖动不误跳、浏览器无 JS 异常；修复后需求图截图 ${requirementScreenshot}`);
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
