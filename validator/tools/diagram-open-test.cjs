const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require("node:path").join(__dirname, "../src/main/resources/static/js/app.js"), "utf8");
const start = source.indexOf("function openDiagram(diagram)");
if (start < 0) throw new Error("app.js is missing openDiagram()");

const openBrace = source.indexOf("{", start);
let depth = 0;
let end = openBrace;
for (; end < source.length; end++) {
    if (source[end] === "{") depth++;
    else if (source[end] === "}" && --depth === 0) { end++; break; }
}
const openDiagram = source.slice(start, end);

let renders = 0;
let activations = 0;
const sandbox = {
    DOCS: { tabs: [], active: null },
    shownDiagramId: null,
    shownDiagramHighlight: "null",
    viewer: { zoom: 1, tx: 0, ty: 0 },
    docTabOf: null,
    rememberView() {},
    refreshDiagramMarks() {},
    showDiagram: null,
    renderDocTabs() {},
    saveDocs() {},
    activateDoc() { activations++; }
};
sandbox.docTabOf = id => sandbox.DOCS.tabs.find(tab => tab.id === id);
sandbox.showDiagram = diagram => {
    renders++;
    sandbox.shownDiagramId = String(diagram.id);
    sandbox.shownDiagramHighlight = JSON.stringify(sandbox.viewer.hl || null);
};
sandbox.openDiagram = vm.runInNewContext(`(${openDiagram})`, sandbox);

const diagram = { id: "chapter-figures", name: "Chapter Figures & Tables" };
sandbox.openDiagram(diagram);
sandbox.openDiagram(diagram);
assert.equal(renders, 1, "reopening the already active diagram must not rerender it");
assert.equal(activations, 0);

sandbox.viewer.hl = { kind: "element", id: "selected-element" };
sandbox.openDiagram(diagram);
assert.equal(activations, 0, "selection overlays must not reactivate or reset the active diagram");
sandbox.shownDiagramHighlight = JSON.stringify(sandbox.viewer.hl);
sandbox.viewer.hl = null;
sandbox.openDiagram(diagram);
assert.equal(activations, 0, "clearing selection must preserve the camera");

sandbox.DOCS.tabs.push({ id: "another", name: "Another", view: null });
sandbox.DOCS.active = "another";
sandbox.shownDiagramId = "another";
sandbox.openDiagram(diagram);
assert.equal(activations, 1, "switching back to an inactive diagram tab must still activate it");

console.log("diagram-open-test: 4 checks passed");

// Exercise the actual nested renderer with multiple references sharing a budget.
const nestedStart = source.indexOf("function nestedShapeSvg(v, hl, depth)");
const nestedEnd = source.indexOf("function buildDiagramSvg(diagram)", nestedStart);
assert.ok(nestedStart >= 0 && nestedEnd > nestedStart);
const nested = {
    MD_NESTED_VIEW_BUDGET: 600,
    MD_FRAME_RE: /DiagramFrame/,
    MD_CLIPS: [],
    parseBounds: () => ({ x: 0, y: 0, w: 200, h: 150 }),
    refOf: () => ({ name: "Nested diagram", metaClass: "uml:Diagram" }),
    diagramViews: () => Array.from({ length: 400 }, () => ({ kind: "Class" })),
    isEndpointGlyph: () => false,
    isHiddenClassifierAttributeView: () => false,
    esc: value => String(value), mdPaint: value => value,
    diagramLinkAttrs: () => "",
    labelFont: () => 12, mdFit: value => value, mdText: () => "label",
    contentRect: () => ({ x: 0, y: 0, w: 100, h: 100 }),
    mdStatePush: () => ({}), mdStatePop() {}, mdTab: () => "tab",
    diagramBody: () => "nested-content"
};
const nestedShapeSvg = vm.runInNewContext(`(${source.slice(nestedStart, nestedEnd).trim()})`, nested);
assert.ok(nestedShapeSvg({}, null, 0).includes("nested-content"));
assert.equal(nested.MD_NESTED_VIEW_BUDGET, 200);
const fallback = nestedShapeSvg({}, null, 0);
assert.ok(fallback.includes("label") && !fallback.includes("nested-content"));
assert.equal(nested.MD_NESTED_VIEW_BUDGET, 200, "an oversized thumbnail must not consume the remaining budget");
assert.ok(!nestedShapeSvg({}, null, 1).includes("nested-content"), "nested diagrams must not recurse indefinitely");
console.log("nested-diagram-test: 5 checks passed");
