const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '../src/main/resources/static');
let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + 'window.fitTest = { resetViewer }; })();';
(async () => {
    const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1760, height: 950 } });
        await page.route('http://viewer.test/**', async route => {
            const pathname = new URL(route.request().url()).pathname;
            if (pathname === '/js/app.js') return route.fulfill({ contentType: 'text/javascript', body: app });
            const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
            if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
            let body = fs.readFileSync(file);
            if (pathname === '/') body = body.toString('utf8').replace('<script src="js/workspace.js"></script>', '');
            return route.fulfill({ contentType: pathname.endsWith('.js') ? 'text/javascript' : pathname.endsWith('.css') ? 'text/css' : 'text/html', body });
        });
        await page.goto('http://viewer.test/');
        const measure = () => page.evaluate(() => {
            const stage = document.querySelector('#viewer-stage');
            stage.style.display = 'flex';
            document.querySelector('#viewer-empty').style.display = 'none';
            stage.innerHTML = '<svg id="viewer-svg" width="20000" height="10000" viewBox="0 0 20000 10000"><rect width="20000" height="10000" fill="orange"/></svg>';
            window.fitTest.resetViewer();
            const s = stage.getBoundingClientRect();
            const b = document.querySelector('#viewer-svg').getBoundingClientRect();
            return { width: b.width, height: b.height, stage: s.width, zoom: document.querySelector('#zoom-info').textContent };
        });
        const oldStyle = await page.addStyleTag({ content: '.viewer-stage svg { flex: 0 1 auto; }' });
        const before = await measure();
        await oldStyle.evaluate(el => el.remove());
        const after = await measure();
        assert.ok(before.width < before.stage * 0.15, JSON.stringify(before));
        assert.ok(after.width > after.stage * 0.85, JSON.stringify(after));
        assert.ok(after.height > 300, JSON.stringify(after));
        await page.reload();
        const reopened = await measure();
        assert.equal(reopened.width, after.width, 'reopening must retain correct fit geometry');
        const output = path.resolve(__dirname, '../../_work/viewer-fit-fixed.png');
        await page.screenshot({ path: output });
        console.log(JSON.stringify({ before, after, reopened, screenshot: output }, null, 2));
        console.log('PASS large SVG fit: reproduced double shrinking, fixed and verified after reload');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
