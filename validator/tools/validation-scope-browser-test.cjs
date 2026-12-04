const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");

const root = path.join(__dirname, "../src/main/resources/static");
const app = fs.readFileSync(path.join(root, "js/app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "css/style.css"), "utf8");
function extractFunction(name) {
    const start = app.indexOf("function " + name + "(");
    assert.ok(start >= 0, "missing " + name);
    let depth = 0;
    for (let i = app.indexOf("{", start); i < app.length; i++) {
        if (app[i] === "{") depth++;
        else if (app[i] === "}" && --depth === 0) return app.slice(start, i + 1);
    }
    throw new Error("unterminated " + name);
}

(async () => {
    const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
        const start = html.indexOf('<div class="modal-mask" id="validation-scope-modal">');
        const end = html.indexOf('<div class="modal-mask" id="validation-category-modal">', start);
        assert.ok(start >= 0 && end > start, "scope modal exists");
        const modal = html.slice(start, end).replace('class="modal-mask"', 'class="modal-mask show"');
        await page.setContent(`<style>${css}</style>${modal}`);
        const functions = Object.fromEntries(["validationScopeSelectedCount", "updateValidationScopeCount", "validationScopeRow", "appendValidationScopeRows", "filterValidationScope", "validationElementScopePayload"].map(name => [name, extractFunction(name)]));
        await page.evaluate(sources => {
            window.$ = selector => document.querySelector(selector);
            window.esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
            window.currentModel = { elements: Array.from({ length: 520 }, (_, i) => ({ id: "element-" + i, name: i === 519 ? "Target Element" : "Element " + i, qualifiedName: "Model::Package::Element " + i, metaClass: "uml:Class" })) };
            window.validationScopeElements = window.currentModel.elements;
            window.validationScopeMode = "exclude";
            window.validationScopeIds = new Set();
            window.validationScopeMatches = [];
            window.validationScopeRendered = 0;
            for (const [name, source] of Object.entries(sources)) window[name] = eval("(" + source + ")");
            window.updateValidationScopeCount();
            window.filterValidationScope();
        }, functions);
        const first = await page.evaluate(() => ({ count: document.querySelectorAll(".scope-element").length, summary: document.querySelector("#validation-scope-count").textContent, moreHidden: document.querySelector("#validation-scope-more").hidden, box: (() => { const r = document.querySelector(".modal-scope").getBoundingClientRect(); return { width: r.width, right: r.right, bottom: r.bottom }; })() }));
        assert.equal(first.count, 160, "initial element rows are bounded");
        assert.match(first.summary, /已选 520 \/ 520/);
        assert.equal(first.moreHidden, false);
        await page.locator("#validation-scope-list").evaluate(el => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event("scroll")); });
        await page.evaluate(() => window.appendValidationScopeRows(false));
        assert.equal(await page.locator(".scope-element").count(), 320, "one additional page appends 160 rows");
        await page.locator("#validation-scope-search").fill("Target Element");
        await page.evaluate(() => window.filterValidationScope());
        assert.equal(await page.locator(".scope-element").count(), 1, "search narrows to matching model element");
        assert.deepEqual(await page.evaluate(() => window.validationElementScopePayload()), { mode: "exclude", ids: [] });
        await page.screenshot({ path: path.join(__dirname, "_preview", "validation-scope-desktop.png") });
        await page.setViewportSize({ width: 390, height: 720 });
        await page.locator("#validation-scope-search").fill("");
        await page.evaluate(() => window.filterValidationScope());
        const mobile = await page.evaluate(() => { const r = document.querySelector(".modal-scope").getBoundingClientRect(); return { width: r.width, right: r.right, bottom: r.bottom }; });
        assert.ok(mobile.right <= 390 && mobile.bottom <= 720, "scope dialog fits a phone viewport");
        await page.screenshot({ path: path.join(__dirname, "_preview", "validation-scope-mobile.png") });
        console.log(JSON.stringify({ first, mobile, status: "PASS" }, null, 2));
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
