const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../main/resources/static/js');
let app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + 'globalThis.profile = { shapeSvg, edgeOf, edgePoints, temporaryViews, temporaryLayout, buildDiagramSvg, setModel: m => { currentModel = m; } }; })();';
const stub = () => ({ style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, contains() { return false; } },
    addEventListener() {}, insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() {} });
const storage = { getItem() { return null; }, setItem() {} };
const context = { console, document: { body: stub(), documentElement: stub(), getElementById() { return null; }, addEventListener() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, createElement: tag => tag === "canvas" ? { getContext: () => ({ font: "", measureText(text) { const size=Number(/([0-9.]+)px/.exec(this.font)[1]); return {width: String(text).length * size * 14/13}; } }) } : stub() }, localStorage: storage, sessionStorage: storage,
    navigator: { language: 'zh-CN' }, location: { pathname: '/index.html' }, setTimeout, clearTimeout, setInterval, clearInterval };
context.window = context; context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'common.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'diagram-layout.js'), 'utf8'), context);
vm.runInContext(app, context);
const P = context.profile;

const render = (name,width,props={}) => {
    const model={elements:[{id:'pkg',name,metaClass:'uml:Package',attributes:{}}],relations:[],diagrams:[],views:[]};
    P.setModel(model); const before=JSON.stringify(model);
    const svg=P.shapeSvg({id:'pkg-view',kind:'Package',modelElementId:'pkg',bounds:`0,0,${width},80`,style:{mdDisplayProperties:JSON.stringify(props)}});
    assert.equal(JSON.stringify(model),before);
    return [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(m=>({tag:m[0],text:m[1]}));
};
test('package names that fit the native 3px margins stay whole at source font size',()=>{
    // Width 56 fits the native 59px text area of a 65px package, but not the former 53px area.
    const rows=render('ABCD',65);
    assert.equal(rows.length,1); assert.equal(rows[0].text,'ABCD');
    assert.match(rows[0].tag,/font-size="13"/);
});
test('genuinely narrow package names still wrap and explicit no-wrap shrinks the complete name',()=>{
    const rows=render('ABCD',50); assert.ok(rows.length>1);
    assert.equal(rows.map(x=>x.text).join(''),'ABCD');
    const single=render('ABCD',50,{WRAP_WORDS:'false'});
    assert.equal(single.length,1); assert.equal(single[0].text,'ABCD');
});
