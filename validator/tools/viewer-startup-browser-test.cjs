const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const input = process.argv[2];
if (!input) throw new Error('Usage: node viewer-startup-browser-test.cjs <ParsedModel.json>');
const model = JSON.parse(fs.readFileSync(input, 'utf8'));
const diagram = model.diagrams.find(d => d.id === '_2026x_4680178_1784728351609_830359_3162') || model.diagrams[0];
const root = path.resolve(__dirname, '../src/main/resources/static');
(async () => {
    const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
    try {
        for (const fixed of [false, true]) {
            const page = await browser.newPage({ viewport: { width: 580, height: 380 } });
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.addInitScript(({ model, diagram }) => {
                if (location.hostname !== 'startup.test' || localStorage.getItem('seeded')) return;
                localStorage.setItem('seeded', '1');
                localStorage.setItem('sysml.currentModel', JSON.stringify(model));
                localStorage.setItem('sysml.openDocs', JSON.stringify({ tabs: [{ id: diagram.id, name: diagram.name }], active: diagram.id }));
            }, { model, diagram });
            await page.route('http://startup.test/**', route => {
                const pathname = new URL(route.request().url()).pathname;
                if (pathname.startsWith('/api/')) return route.fulfill({ json: { data: [] } });
                const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
                if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
                let body = fs.readFileSync(file, 'utf8');
                if (!fixed && pathname === '/js/app.js') body = body.replace('if (viewer.autoFit && $("#viewer-svg")) resetViewer();', '/* simulate previous version: no canvas resize refit */');
                return route.fulfill({ contentType: file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html', body });
            });
            const measure = () => page.evaluate(() => {
                const svg = document.querySelector('#viewer-svg');
                return { zoom: document.querySelector('#zoom-info').textContent, width: svg.getBoundingClientRect().width, transform: svg.style.transform };
            });
            await page.goto('http://startup.test/');
            await page.waitForSelector('#viewer-svg');
            const small = await measure();
            await page.setViewportSize({ width: 1766, height: 950 });
            if (fixed) await page.waitForFunction(() => document.querySelector('#viewer-svg').getBoundingClientRect().width > 700);
            else await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            const expanded = await measure();
            if (!fixed) {
                assert.equal(expanded.zoom, small.zoom);
                assert.ok(expanded.width < 100, JSON.stringify(expanded));
            } else {
                assert.ok(parseInt(expanded.zoom) > parseInt(small.zoom), 'expanded window must refit original diagram frame');
                assert.ok(expanded.width > 700);
                await page.locator('#btn-zoom-in').click();
                const manual = await measure();
                await page.setViewportSize({ width: 1600, height: 900 });
                await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
                assert.deepEqual(await measure(), manual, 'resize must preserve manual zoom');
                await page.locator('#btn-zoom-fit').click();
                await page.setViewportSize({ width: 1000, height: 700 });
                await page.waitForFunction(zoom => document.querySelector('#zoom-info').textContent !== zoom, expanded.zoom);
                await page.setViewportSize({ width: 580, height: 380 });
                await page.reload();
                await page.waitForSelector('#viewer-svg');
                await page.setViewportSize({ width: 1766, height: 950 });
                await page.waitForFunction(() => document.querySelector('#viewer-svg').getBoundingClientRect().width > 700);
                await page.screenshot({ path: path.resolve(__dirname, '../../_work/viewer-startup-fixed.png') });
                assert.deepEqual(errors, []);
            }
            console.log(JSON.stringify({ fixed, small, expanded }));
            await page.close();
        }
        console.log('PASS real model session restore: splash expansion, reload, manual zoom and fit mode');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
