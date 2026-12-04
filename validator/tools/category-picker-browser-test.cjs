const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");

const root = path.join(__dirname, "../src/main/resources/static");
const screenshotDir = path.join(__dirname, "_preview");
const app = fs.readFileSync(path.join(root, "js/app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "css/style.css"), "utf8");
function extractFunction(name) {
    const start = app.indexOf("function " + name + "(");
    assert.ok(start >= 0, "missing " + name);
    let depth = 0;
    for (let i = app.indexOf("{", start); i < app.length; i++) {
        if (app[i] === "{") depth++;
        else if (app[i] === "}" && --depth === 0) return app.slice(app.slice(start - 6, start) === "async " ? start - 6 : start, i + 1);
    }
    throw new Error("unterminated " + name);
}

(async () => {
    const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 536, height: 452 } });
        const modalStart = html.indexOf('<div class="modal-mask" id="validation-category-modal">');
        const modalEnd = html.indexOf("<!-- 导入解析结果弹窗 -->", modalStart);
        const modal = modalStart >= 0 && modalEnd > modalStart ? html.slice(modalStart, modalEnd).trim() : null;
        assert.ok(modal, "category modal exists in the workbench HTML");
        await page.setContent(`<style>${css}</style><div style="height:100vh;display:grid;place-items:center;background:#EDEEEB">${modal.replace("class=\"modal-mask\"", "class=\"modal-mask show\"")}</div>`);
        await page.locator("#validation-category-list").evaluate(el => {
            const categories = ["ACT", "BDD", "GEN", "IBD", "INT", "PAR", "PKG", "REQ", "SEQ", "STM", "STR", "USE"];
            const names = ["活动图", "块定义图", "通用规则", "内部块图", "端口与接口", "参数图", "包图", "需求图", "顺序图", "状态机图", "结构关系", "用例图"];
            el.innerHTML = categories.map((code, i) => `<label class="category-option"><input type="checkbox" value="${code}"><span>${names[i]}</span></label>`).join("");
        });
        await page.evaluate((functions) => {
            window.$ = selector => document.querySelector(selector);
            window.updateValidationCategorySelection = eval("(" + functions.update + ")");
            window.selectAll = eval("(" + functions.all + ")");
            window.clearAll = eval("(" + functions.clear + ")");
            document.querySelector("#validation-category-modal").addEventListener("change", window.updateValidationCategorySelection);
        }, { update: extractFunction("updateValidationCategorySelection"), all: extractFunction("selectAllValidationCategories"), clear: extractFunction("clearValidationCategories") });

        const desktop = await page.evaluate(() => {
            const modal = document.querySelector(".modal-category").getBoundingClientRect();
            return { width: modal.width, height: modal.height, right: modal.right, bottom: modal.bottom, visibleOptions: document.querySelectorAll(".category-option").length, columns: getComputedStyle(document.querySelector("#validation-category-list")).gridTemplateColumns, headerBackground: getComputedStyle(document.querySelector(".modal-category > header")).backgroundColor, headerColor: getComputedStyle(document.querySelector(".modal-category > header")).color };
        });
        assert.equal(desktop.visibleOptions, 13);
        assert.equal(await page.locator("#validation-category-list .category-option").count(), 12);
        assert.ok(desktop.width >= 480 && desktop.width <= 520, `dialog width ${desktop.width}`);
        assert.ok(desktop.right <= 536 && desktop.bottom <= 452, "dialog stays inside the reference viewport");
        assert.equal(desktop.columns.trim().split(/\s+/).length, 2, "two-column selection grid at desktop width");
        fs.mkdirSync(screenshotDir, { recursive: true });
        await page.screenshot({ path: path.join(screenshotDir, "category-picker-desktop.png") });

        await page.evaluate(() => window.selectAll());
        assert.equal(await page.locator("#validation-category-list input:checked").count(), 12, "select all chooses rule categories only");
        assert.equal(await page.locator("#validation-category-run").isDisabled(), false);
        await page.evaluate(() => window.clearAll());
        assert.equal(await page.locator("#validation-category-run").isDisabled(), true, "clearing selections disables run");
        await page.locator("input[value='__builtin__']").check();
        assert.equal(await page.locator("input:not([value='__builtin__']):not(:disabled)").count(), 0, "structure-only mode excludes rule categories");
        assert.match(await page.locator("#validation-category-count").textContent(), /仅结构完整性检查/);
        await page.evaluate(async (source) => {
            let validationCategoryBusy = false;
            const calls = [];
            const runValidate = async (builtin, categories, scope) => { calls.push({ builtin, categories, scope }); return true; };
            const validationElementScopePayload = () => ({ mode: "exclude", ids: ["omit-1"] });
            const setBusy = () => {};
            const Modal = { close() {} };
            const submit = eval("(" + source + ")");
            await submit();
            window.selectAll();
            await submit();
            window.clearAll();
            await submit();
            window.validationCalls = calls;
        }, extractFunction("startSelectedValidation"));
        const calls = await page.evaluate(() => window.validationCalls);
        assert.equal(calls.length, 2, "empty selection does not run validation");
        assert.deepEqual(calls[0].categories, [], "structure-only submits no rule categories");
        assert.equal(calls[1].categories.length, 12, "select all submits all rule categories");
        assert.deepEqual(calls[0].scope, { mode: "exclude", ids: ["omit-1"] }, "element scope is submitted with selected categories");

        await page.setViewportSize({ width: 390, height: 700 });
        const mobile = await page.evaluate(() => {
            const modal = document.querySelector(".modal-category").getBoundingClientRect();
            return { width: modal.width, right: modal.right, bottom: modal.bottom, options: getComputedStyle(document.querySelector("#validation-category-list")).gridTemplateColumns };
        });
        assert.ok(mobile.right <= 390 && mobile.bottom <= 700, "dialog stays inside a narrow viewport");
        assert.equal(mobile.options.trim().split(/\s+/).length, 1, "category options become a single column on narrow screens");
        await page.screenshot({ path: path.join(screenshotDir, "category-picker-mobile.png") });
        console.log(JSON.stringify({ desktop, mobile, selectionTests: 7, status: "PASS" }, null, 2));
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
