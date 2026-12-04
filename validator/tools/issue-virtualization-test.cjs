const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require("node:path").join(__dirname, "../src/main/resources/static/js/app.js"), "utf8");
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

const body = { innerHTML: "", closest: () => wrap };
const wrap = { clientHeight: 640, scrollTop: 0 };
const hits = Array.from({ length: 4785 }, (_, idx) => ({ idx, issue: { id: idx } }));
const sandbox = {
    $: selector => selector === "#issues-body" ? body : { getBoundingClientRect: () => ({ height: 30 }) },
    hasResult: true, issueHits: hits, issueTier: { cols: ["msg", "el"] }, ISSUE_ROW_HEIGHT: 64,
    ISSUE_OVERSCAN: 8, issueWindowKey: "", currentIssues: hits,
    issueRow: (_, idx) => `<tr data-idx='${idx}'></tr>`
};
vm.createContext(sandbox);
vm.runInContext(extract("paintIssueWindow"), sandbox);
sandbox.paintIssueWindow();
assert.ok((body.innerHTML.match(/<tr data-idx=/g) || []).length <= 20, "initial DOM is bounded to viewport plus overscan");
assert.match(body.innerHTML, /data-idx='0'/, "first visible hit retains its original issue index");
assert.match(body.innerHTML, /height:305088px/, "bottom spacer represents all offscreen issues");

wrap.scrollTop = 640 * 400;
sandbox.issueWindowKey = "";
sandbox.paintIssueWindow();
assert.match(body.innerHTML, /height:255424px/, "scrolling creates a correctly sized leading spacer");
assert.match(body.innerHTML, /data-idx='3991'/, "scrolled rows keep their original issue indexes");
assert.ok((body.innerHTML.match(/<tr data-idx=/g) || []).length <= 40, "scrolling never grows the DOM with model size");

const css = fs.readFileSync(require("node:path").join(__dirname, "../src/main/resources/static/css/style.css"), "utf8");
assert.match(css, /tr\[data-idx\]\s*\{height:64px\}/, "rendered row height agrees with virtualization geometry");
assert.match(css, /issue-spacer td\{padding:0;border:0/, "spacer rows do not acquire normal row padding or borders");
console.log("issue-virtualization-test: 8 checks passed");
