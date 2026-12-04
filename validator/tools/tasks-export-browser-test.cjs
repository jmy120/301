const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '../src/main/resources/static');

(async () => {
    const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(() => {
            const listeners = [];
            window.__posted = null;
            Object.defineProperty(window, 'chrome', { value: { webview: {
                postMessage: raw => { window.__posted = JSON.parse(raw); },
                addEventListener: (name, callback) => { if (name === 'message') listeners.push(callback); },
                __reply: data => listeners.forEach(callback => callback({ data }))
            } } });
        });
        await page.route('http://tasks.test/**', async route => {
            const url = new URL(route.request().url());
            if (url.pathname === '/api/tasks') return route.fulfill({ json: { success: true, data: { items: [{ id: 41, taskName: '导出回归', status: 'SUCCESS', issueCount: 0 }], total: 1 } } });
            if (url.pathname === '/api/tasks/41') return route.fulfill({ json: { success: true, data: { id: 41, taskName: '导出回归', status: 'SUCCESS', issueCount: 0, severityCounts: {}, result: { issues: [] } } } });
            const file = path.join(root, url.pathname === '/' ? 'tasks.html' : url.pathname);
            if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
            return route.fulfill({ contentType: url.pathname.endsWith('.js') ? 'text/javascript' : url.pathname.endsWith('.css') ? 'text/css' : 'text/html', body: fs.readFileSync(file) });
        });
        await page.goto('http://tasks.test/tasks.html');
        await page.locator('#task-body [data-act=detail]').click();
        await page.locator('#detail-modal.show').waitFor();
        for (const [button, format] of [['#report-word', 'docx'], ['#report-json', 'json']]) {
            await page.locator(button).click();
            await page.waitForFunction(() => !!window.__posted);
            const request = await page.evaluate(() => { const r = window.__posted; window.__posted = null; return r; });
            assert.equal(request.t, 'saveFile');
            assert.equal(request.url, `/api/tasks/41/report?format=${format}`);
            assert.equal(await page.locator(button).isDisabled(), true);
            await page.evaluate(r => window.chrome.webview.__reply({ t: 'saveFileResult', token: r.token, ok: true, path: 'report.' + (r.filter.includes('Word') ? 'docx' : 'json') }), request);
            await page.waitForFunction(selector => !document.querySelector(selector).disabled, button);
        }
        assert.deepEqual(errors, []);
        console.log('PASS: Word and JSON export buttons send shell save requests, show busy state, and recover on receipt');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
