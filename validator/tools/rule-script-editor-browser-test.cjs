const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const root = path.resolve(__dirname, "../src/main/resources/static");
const rules = [{ id: 1, ruleCode: "GEN-001", ruleName: "Block名称不能为空", targetType: "Block", severity: "ERROR", enabled: true, script: "function main(element) {\n    if (!ruleIsType(element, \"Block\")) return true;\n    return element.name != null && (\"\" + element.name).trim() !== \"\";\n}" }];
const exportedScript = "function ruleIsType(o, type) { return o.metaClass === type; }\n" + rules[0].script;
let saved;
let dryRunPayload;
const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) {
        let data = [];
        if (req.method === "POST" && url.pathname === "/api/rules/dry-run") { let body = ""; for await (const chunk of req) body += chunk; dryRunPayload = JSON.parse(body); data = dryRunPayload.rule.script.includes("syntax-probe") ? { candidates: 2, hits: 0, passes: 0, scriptErrors: 2, elapsedMs: 3, samples: [], errorSamples: [{ elementId: "e1", message: "规则脚本执行失败 [DEMO-002]: SyntaxError: rule-DEMO-002.js:13:1 Expected ; but found ) }() ^ rule-DEMO-002.js:13:4 Expected } but found eof }() ^" }] } : { candidates: 2, hits: 1, passes: 1, scriptErrors: 0, elapsedMs: 3, samples: [{ elementId: "e1", xpath: "/model/e1", message: "试跑命中" }], errorSamples: [] }; }
        else if (req.method === "PUT" || req.method === "POST") { let body = ""; for await (const chunk of req) body += chunk; saved = JSON.parse(body); data = { ...saved, id: 1 }; rules[0] = data; }
        else if (url.pathname === "/api/rules/1/script") data = exportedScript;
        else if (url.pathname === "/api/rules/target-types") data = ["Block"];
        else if (url.pathname === "/api/rules/severities") data = [{ code: "ERROR", label: "错误" }];
        else if (url.pathname === "/api/rules") data = { content: rules, totalPages: 1, totalElements: rules.length };
        res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ success: true, data })); return;
    }
    const file = path.resolve(root, "." + decodeURIComponent(url.pathname));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; res.end(); return; }
    let body = fs.readFileSync(file);
    if (url.pathname === "/rule.html") body = body.toString().replace(/<script src="js\/workspace.js"><\/script>/, "");
    res.setHeader("Content-Type", file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : file.endsWith(".ttf") ? "font/ttf" : "text/html"); res.end(body);
});
(async () => {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const browser = await chromium.launch({ executablePath: process.env.EDITOR_TEST_BROWSER || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
        const errors = [], remote = [];
        page.on("pageerror", e => errors.push(e.message));
        page.on("request", req => { if (!req.url().startsWith("http://127.0.0.1") && !req.url().startsWith("data:") && !req.url().startsWith("blob:")) remote.push(req.url()); });
        const base = "http://127.0.0.1:" + server.address().port;
        await page.goto(base + "/rule.html");
        await page.evaluate(() => { window.copyText = text => { window.__copiedRule = text; }; });
        await page.locator(".rule-item-row").first().click({ button: "right" });
        await page.getByText("复制求解脚本", { exact: true }).click();
        await page.waitForFunction(() => !!window.__copiedRule);
        assert.equal(await page.evaluate(() => window.__copiedRule), exportedScript);
        await page.locator(".rule-item-row").first().click();
        await page.locator("#btn-edit").click();
        await page.waitForFunction(() => window.monaco && !document.getElementById("rule-monaco").hidden);
        assert.equal(await page.evaluate(() => RuleScriptEditor.getValue()), rules[0].script);
        const lintChecks = await page.evaluate(() => ({
            missingMain: RuleScriptEditor.lint("return true;").some(item => item.id === "main"),
            typoSuggestion: RuleScriptEditor.lint("function main(element, context) { return context.diagramsByI; }").some(item => item.id === "context" && item.message.includes("diagramsById")),
            commentsIgnored: RuleScriptEditor.lint("/* context.unknown */ function main(element, context) { return true; }").length === 0
        }));
        assert.deepEqual(lintChecks, { missingMain: true, typoSuggestion: true, commentsIgnored: true });
        await page.evaluate(() => RuleScriptEditor.setValue("function main(element, context) { return context.diagramsByI; }"));
        await page.waitForTimeout(500);
        const warningMarkers = await page.evaluate(() => monaco.editor.getModelMarkers({ owner: "rule-script-lint" }).length);
        assert.ok(warningMarkers > 0, "lint warnings appear as Monaco markers");
        await page.evaluate(() => { window.SysMLWorkspace = { loadCurrentModel: async () => ({ id: "preview-model", elements: [
            { id: "e1", name: "错误匹配元素", metaClass: "uml:Port", stereotypes: ["Port"], sourceXPath: "/model/other" },
            { id: "e1", name: "电池输出端口", metaClass: "uml:Port", stereotypes: ["Port"], sourceXPath: "/model/e1" }
        ] }) }; });
        await page.locator("#btn-rule-dry-run").click();
        await page.waitForSelector("#rule-dry-run-result .dry-run-metrics");
        assert.match(await page.locator("#rule-dry-run-result .dry-run-sample-title").first().innerText(), /电池输出端口\s+Port/);
        assert.doesNotMatch(await page.locator("#rule-dry-run-result .dry-run-sample-title").first().innerText(), /错误匹配元素/);
        assert.match(await page.locator("#rule-dry-run-result .dry-run-sample-meta").first().innerText(), /ID：e1.*\/model\/e1/);
        assert.equal(dryRunPayload.model.id, "preview-model");
        assert.equal(dryRunPayload.rule.script, "function main(element, context) { return context.diagramsByI; }");
        assert.equal(saved, undefined, "trial does not persist the rule");
        await page.evaluate(() => RuleScriptEditor.setValue("// syntax-probe"));
        await page.locator("#btn-rule-dry-run").click();
        await page.waitForFunction(() => document.querySelector("#rule-dry-run-result .dry-run-errors li"));
        const translatedError = await page.locator("#rule-dry-run-result .dry-run-errors").innerText();
        assert.match(translatedError, /语法错误/);
        assert.match(translatedError, /第 13 行第 1 列：应为 分号（;），实际遇到 右括号（\)）/);
        assert.match(translatedError, /第 13 行第 4 列：应为 右花括号（\}），实际遇到 代码结束/);
        await page.evaluate(() => RuleScriptEditor.setValue("function main(element, context) { return context.diagramsByI; }"));
        await page.screenshot({ path: path.resolve(__dirname, "../../_work/builtin-compact-editor-20261116.png") });
        await page.locator("#script-expand").click();
        const size = await page.locator("#rule-monaco").boundingBox(); assert.ok(size.height > 600);
        const workerResult = await page.evaluate(async () => {
            const model = monaco.editor.getModels().find(m => m.uri.toString() === "file:///rule.js");
            const factory = await monaco.languages.typescript.getJavaScriptWorker();
            const worker = await factory(model.uri);
            RuleScriptEditor.setValue("function main(element) { return ruleIsType(element, 'Block'); }");
            const semantic = await worker.getSemanticDiagnostics(model.uri.toString());
            const helperKnown = !semantic.some(d => d.code === 2304 && String(d.messageText).includes('ruleIsType'));
            RuleScriptEditor.setValue("const value = context.elementsById[String(element.id)] || [];\nvalue.map(item => item.name);\nreturn true;");
            const syntax = await worker.getSyntacticDiagnostics(model.uri.toString());
            const completion = await worker.getCompletionsAtPosition(model.uri.toString(), model.getValue().indexOf("elementsById") + 2);
            RuleScriptEditor.setValue("function main(element, context) {\n    const broken = ;\n}");
            const invalid = await worker.getSyntacticDiagnostics(model.uri.toString());
            return { helperKnown, syntax: syntax.map(d => d.code), completion: !!completion, invalid: invalid.map(d => d.code) };
        });
        assert.ok(workerResult.completion, "JS worker supports completion");
        assert.ok(workerResult.helperKnown, "runtime helper is declared in the editor");
        assert.ok(workerResult.invalid.length > 0, "JS worker diagnoses syntax errors");
        await page.evaluate(() => RuleScriptEditor.setValue("function main(element, context) {\n    return context.\n}"));
        await page.evaluate(() => { const e = monaco.editor.getEditors()[0]; e.setPosition({ lineNumber: 2, column: 20 }); e.focus(); e.trigger("test", "editor.action.triggerSuggest", {}); });
        await page.waitForFunction(() => document.querySelector(".suggest-widget.visible"));
        assert.match(await page.locator(".suggest-widget.visible").innerText(), /childrenByOwner|diagramsById/);
        await page.evaluate(() => monaco.editor.getEditors()[0].trigger("test", "hideSuggestWidget", {}));
        const editorDiagnostics = await page.evaluate(async () => {
            const model = monaco.editor.getModels().find(m => m.uri.toString() === "file:///rule.js");
            const diagnostics = async script => {
                model.setValue(script);
                await new Promise(resolve => setTimeout(resolve, 700));
                return monaco.editor.getModelMarkers({ resource: model.uri }).map(marker => ({ code: marker.code, message: marker.message, owner: marker.owner }));
            };
            const syntax = await diagnostics("function main(element, context) { return true;");
            const semantic = await diagnostics("function main(element, context) { return notDeclaredAnywhere; }");
            const unknownContext = await diagnostics("function main(element, context) { return context.notARealField; }");
            const valid = await diagnostics("function main(element, context) { return ruleIsType(element, 'Block') && context.elementsById[String(element.id)]; }");
            return { syntax, semantic, unknownContext, valid };
        });
        assert.ok(editorDiagnostics.syntax.length > 0, "syntax errors appear in the editor");
        assert.ok(editorDiagnostics.semantic.some(marker => /notDeclaredAnywhere/.test(marker.message)), "undefined variables appear as semantic diagnostics");
        assert.ok(editorDiagnostics.unknownContext.some(marker => /notARealField/.test(marker.message)), "unknown context fields appear as lint markers");
        assert.deepEqual(editorDiagnostics.valid, [], "valid helper and context API produce no diagnostics");
        await page.locator("#script-find").click();
        await page.waitForFunction(() => document.querySelector(".find-widget.visible"));
        await page.screenshot({ path: path.join(__dirname, "_preview/rule-editor-expanded.png") });
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
        assert.equal(await page.evaluate(() => RuleScriptEditor.isExpanded()), false);
        assert.equal(await page.locator("#rule-modal").evaluate(el => el.classList.contains("show")), true);
        await page.evaluate(() => RuleScriptEditor.setValue("function main(element, context) { return true; }"));
        await page.locator("#script-template").selectOption("duplicate"); await page.locator("#script-template-apply").click();
        await page.locator("[data-ask=ok]").click();
        assert.match(await page.evaluate(() => RuleScriptEditor.getValue()), /siblingNameCount/);
        await page.evaluate(() => monaco.editor.getEditors()[0].trigger("test", "undo", {}));
        assert.equal(await page.evaluate(() => RuleScriptEditor.getValue()), "function main(element, context) { return true; }");
        await page.evaluate(() => { const e = monaco.editor.getEditors()[0]; e.setPosition({ lineNumber: 1, column: 1 }); e.focus(); });
        await page.evaluate(() => window.__sysmlPasteText("// shell paste\n"));
        assert.match(await page.evaluate(() => RuleScriptEditor.getValue()), /^\/\/ shell paste/);
        await page.keyboard.type("// saved edit\n");
        const expected = await page.evaluate(() => RuleScriptEditor.getValue());
        await page.keyboard.press("Control+s"); await page.waitForFunction(() => !document.getElementById("rule-modal").classList.contains("show"));
        assert.equal(saved.script, expected);
        await page.locator("#btn-edit").click();
        assert.equal(await page.evaluate(() => monaco.editor.getModels()[0].getValue()), expected);
        await page.locator("#btn-modal-cancel").click();
        await page.locator("#btn-add").click(); await page.locator("[data-definition-mode=script]").click();
        assert.equal(await page.evaluate(() => monaco.editor.getModels()[0].getValue()), "");
        await page.setViewportSize({ width: 390, height: 700 }); await page.locator("#script-expand").click();
        const narrow = await page.locator("#script-rule-editor").boundingBox(); assert.ok(narrow.x >= 0 && narrow.x + narrow.width <= 390);
        await page.screenshot({ path: path.join(__dirname, "_preview/rule-editor-narrow.png") });
        assert.deepEqual(errors, []); assert.deepEqual(remote, []);
        const fallback = await browser.newPage();
        await fallback.route("**/vendor/monaco/vs/loader.js", route => route.abort());
        await fallback.goto(base + "/rule.html");
        await fallback.locator(".rule-item-row").first().click(); await fallback.locator("#btn-edit").click();
        await fallback.waitForFunction(() => document.getElementById("script-editor-status").textContent.includes("加载失败"));
        assert.equal(await fallback.locator("#f-script").isVisible(), true);
        await fallback.locator("#f-script").fill("return false;"); await fallback.locator("#btn-modal-save").click();
        await fallback.waitForFunction(() => !document.getElementById("rule-modal").classList.contains("show"));
        assert.equal(saved.script, "return false;"); await fallback.close();
        console.log(JSON.stringify({ status: "PASS", workerResult, expanded: size, narrow, savedRoundTrip: true, errors, remote }, null, 2));
    } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); server.close(); process.exitCode = 1; });
