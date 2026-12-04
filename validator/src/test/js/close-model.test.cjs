const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../main/resources/static/js/app.js'), 'utf8');
const start = source.indexOf('    async function closeCurrentModel()');
const end = source.indexOf('    function loadModelFromText', start);
assert.ok(start >= 0 && end > start);

function fixture() {
    const nodes = new Map();
    const storage = new Map();
    const context = {
        currentModel: { id: 'model-1' }, currentIssues: [{ code: 'issue' }], modelOperations: 0,
        viewer: { hl: 'element-1' }, shownDiagramId: 'diagram-1', importFile: 'model.xml', logs: ['log'],
        confirm: true, confirmCalls: 0, resetCalls: 0, resetIssueFilterCalls: 0, clearCurrentCalls: 0,
        Store: {
            KEY_MODEL: 'model', KEY_RESULT: 'result', KEY_RESULT_TIME: 'time',
            KEY_SELECTION: 'selection', KEY_OPEN_DOCS: 'docs',
            save(key, value) { storage.set(key, value); }
        },
        $(selector) {
            if (!nodes.has(selector)) nodes.set(selector, { value: 'old', innerHTML: 'old', textContent: 'old', classList: { contains() { return false; } } });
            return nodes.get(selector);
        },
        async askConfirm() { context.confirmCalls++; return context.confirm; },
        ModelLibrary: { clearCurrent() { context.clearCurrentCalls++; return Promise.resolve(); } },
        resetDocs() { context.resetCalls++; },
        resetIssueFilter() { context.resetIssueFilterCalls++; },
        showDiagram() {}, renderTree() {}, renderModelInfo() {}, renderModelStats() {}, renderStatusbar() {},
        clearProps() {}, renderIssuesEmpty() {}, renderLog() {}, switchLeftTab() {}, switchRightTab() {}, showToast() {}
    };
    storage.set('layout', { leftWidth: 268 });
    vm.createContext(context);
    vm.runInContext(source.slice(start, end), context);
    return { context, nodes, storage };
}

(async () => {
    const closed = fixture();
    await closed.context.closeCurrentModel();
    assert.equal(closed.context.currentModel, null);
    assert.equal(closed.context.currentIssues.length, 0);
    assert.equal(closed.context.viewer.hl, null);
    assert.equal(closed.context.shownDiagramId, null);
    assert.equal(closed.context.logs.length, 0);
    assert.equal(closed.context.resetCalls, 1);
    assert.equal(closed.context.resetIssueFilterCalls, 1);
    assert.equal(closed.context.clearCurrentCalls, 1);
    assert.equal(closed.nodes.get('#json-input').value, '');
    assert.equal(closed.nodes.get('#viewer-stage').innerHTML, '');
    for (const key of ['result', 'time', 'selection', 'docs']) assert.equal(closed.storage.get(key), null);
    assert.equal(closed.storage.get('layout').leftWidth, 268);

    const cancelled = fixture();
    cancelled.context.confirm = false;
    await cancelled.context.closeCurrentModel();
    assert.equal(cancelled.context.currentModel.id, 'model-1');
    assert.equal(cancelled.context.resetCalls, 0);
    assert.equal(cancelled.context.resetIssueFilterCalls, 0);
    assert.equal(cancelled.context.clearCurrentCalls, 0);

    const busy = fixture();
    busy.context.modelOperations = 1;
    await busy.context.closeCurrentModel();
    assert.equal(busy.context.currentModel.id, 'model-1');
    assert.equal(busy.context.confirmCalls, 0);

    const changed = fixture();
    changed.context.askConfirm = async () => { changed.context.currentModel = { id: 'model-2' }; return true; };
    await changed.context.closeCurrentModel();
    assert.equal(changed.context.currentModel.id, 'model-2');
    console.log('close-model: reset, cache, cancel, busy, model-change checks passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
