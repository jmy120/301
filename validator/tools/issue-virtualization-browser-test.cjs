const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");

const appPath = path.join(__dirname, "../src/main/resources/static/js/app.js");
const source = fs.readFileSync(appPath, "utf8");
function extract(name) {
    const start = source.indexOf("function " + name + "(");
    assert.ok(start >= 0, "missing " + name);
    let depth = 0;
    for (let i = source.indexOf("{", start); i < source.length; i++) {
        if (source[i] === "{") depth++;
        else if (source[i] === "}" && --depth === 0) return source.slice(start, i + 1);
    }
    throw new Error("unterminated " + name);
}

(async () => {
    const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 420, height: 520 } });
        await page.setContent(`<style>
            *{box-sizing:border-box}body{margin:0;font:12px Arial}.table-wrap{height:420px;overflow:auto;overflow-anchor:none}
            table{width:100%;table-layout:fixed;border-collapse:collapse}thead th{height:30px;position:sticky;top:0;background:white}
            tbody tr[data-idx]{height:64px}tbody tr[data-idx] td{height:64px;padding:5px;box-sizing:border-box}
            .issue-cell{max-height:53px;overflow:hidden}.issue-spacer{cursor:default}.issue-spacer td{padding:0;border:0}
        </style><div class="table-wrap"><table><thead id="issues-head"><tr><th>问题</th><th>元素</th></tr></thead><tbody id="issues-body"></tbody></table></div>`);
        await page.evaluate(sourceFns => {
            const ISSUE_ROW_HEIGHT = 64, ISSUE_OVERSCAN = 8;
            let hasResult = true, issueHits = Array.from({ length: 4785 }, (_, idx) => ({ idx, issue: { id: idx } }));
            let issueTier = { cols: ["msg", "el"] }, issueWindowKey = "";
            const $ = selector => document.querySelector(selector);
            const issueRow = (_, idx) => `<tr data-idx="${idx}"><td><div class="issue-cell">Row ${idx}</div></td><td><div class="issue-cell">Element</div></td></tr>`;
            const paintIssueWindow = eval("(" + sourceFns + ")");
            paintIssueWindow();
            window.testWindow = paintIssueWindow;
        }, `(${extract("paintIssueWindow")})`);

        const initial = await page.evaluate(() => ({ rows: document.querySelectorAll("tr[data-idx]").length, height: document.querySelector(".table-wrap").scrollHeight, last: document.querySelector("tr[data-idx]")?.dataset.idx }));
        assert.ok(initial.rows <= 20, `initial DOM bounded, got ${initial.rows}`);
        assert.ok(initial.height > 300000, `scrollbar represents the full result set, got ${initial.height}`);
        await page.locator(".table-wrap").evaluate(el => { el.scrollTop = 210000; el.dispatchEvent(new Event("scroll")); });
        await page.evaluate(() => window.testWindow());
        const scrolled = await page.evaluate(() => ({ rows: document.querySelectorAll("tr[data-idx]").length, first: Number(document.querySelector("tr[data-idx]")?.dataset.idx), top: document.querySelector(".table-wrap").scrollTop }));
        assert.ok(scrolled.rows <= 40, `scrolled DOM remains bounded, got ${scrolled.rows}`);
        assert.ok(scrolled.first > 3000, `scroll reaches the corresponding result range, got ${scrolled.first}`);
        assert.equal(scrolled.top, 210000, "scroll position stays stable while recycling rows");
        console.log(JSON.stringify({ initial, scrolled, status: "PASS" }, null, 2));
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
