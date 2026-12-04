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


function renderParts(stereo = [], props = {}, child = true) {
    return renderPartsCase({ stereo, props, child, childBounds: '30,58,170,24' });
}
/** Same shape as renderParts but configurable for the branches real data does not cover. */
function renderPartsCase({ stereo = [], props = {}, style = {}, child = true, childBounds = '30,90,170,24', portBounds = null, label = null } = {}) {
    const outerStyle = Object.assign({ mdDisplayProperties: JSON.stringify(props) }, style);
    const outer = { id:'outer',diagramId:'d',kind:'Part',modelElementId:'host',bounds:'20,30,200,140' };
    if (label != null) outer.label = label;
    outer.style = outerStyle;
    const model = {elements:[
        {id:'unit',metaClass:'uml:Class',name:'Unit',stereotypes:stereo},
        {id:'host',metaClass:'uml:Property',name:'outer',attributes:{type:'unit'}},
        {id:'member',metaClass:'uml:Property',name:'inner',attributes:{type:'unit'}}
    ],relations:[],diagrams:[{id:'d',name:'Example',type:'Internal Block Diagram'}],views:[
        outer,
        ...(portBounds ? [{id:'port',diagramId:'d',kind:'Port',modelElementId:'host',bounds:portBounds,style:{}}] : []),
        ...(child ? [{id:'inner',diagramId:'d',kind:'Part',modelElementId:'member',bounds:childBounds,style:{}}] : [])
    ]};
    P.setModel(model); const before=JSON.stringify(model);
    const svg=P.buildDiagramSvg(model.diagrams[0],model.views,null,0);
    assert.equal(JSON.stringify(model),before,'saved geometry and semantics remain unchanged');
    return svg;
}
function partGroup(svg) {
    const start = svg.indexOf('data-vid="outer"');
    assert.ok(start > 0, 'outer Part must be rendered');
    const gStart = svg.lastIndexOf('<g ', start);
    let i = gStart, depth = 0;
    while (i < svg.length) {
        const no = svg.indexOf('<g ', i), nc = svg.indexOf('</g>', i);
        if (no < 0 && nc < 0) break;
        if (no >= 0 && (nc < 0 || no < nc)) { depth++; i = no + 3; }
        else { depth--; i = nc + 4; if (depth === 0) return svg.slice(gStart, i); }
    }
    return '';
}
/** All full-width horizontal separators/dividers drawn inside the outer Part group. */
function partLines(svg) {
    const lines = [];
    for (const m of partGroup(svg).matchAll(/<line\s+([^>]*?)\/?>/g)) {
        const a = {};
        for (const kv of m[1].matchAll(/([a-zA-Z][a-zA-Z0-9-]*)="([^"]*)"/g)) a[kv[1]] = kv[2];
        if (a.y1 === a.y2 && +a.x1 === 20 && +a.x2 === 220) lines.push(+a.y1);
    }
    return lines;
}

test('container Part header follows its single title row instead of imposing 30px',()=>{
    const svg=renderParts();
    assert.match(svg,/<line x1="20" y1="48" x2="220" y2="48"/);
    assert.doesNotMatch(svg,/<line x1="20" y1="60"/,'separator must not cross child starting at 58');
    assert.match(svg,/<rect[^>]*x="30"[^>]*y="58"[^>]*width="170"[^>]*height="24"/);
});

test('leaf Part retains saved box and no structural separator',()=>{
    const svg=renderParts([],{},false);
    assert.doesNotMatch(svg,/<line x1="20"/);
    assert.match(svg,/<rect[^>]*x="20"[^>]*y="30"[^>]*width="200"[^>]*height="140"/);
});

test('real reported parent: separator matches native structure top without moving primary or backup',{skip:!fs.existsSync(path.resolve(__dirname,'../../../../_work/spacecraft-20261202/full-08/final-16-ui-live-response.json')) && 'optional external model fixture is not available'},()=>{
    const raw=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../../../_work/spacecraft-20261202/full-08/final-16-ui-live-response.json'),'utf8'));
    const model=raw.data||raw, diagram=model.diagrams.find(d=>d.id==='_18_1_ae502ce_1424638886382_180461_55807');
    P.setModel(model);const before=JSON.stringify(model);
    const svg=P.buildDiagramSvg(diagram,model.views.filter(v=>v.diagramId===diagram.id),null,0);
    assert.match(svg,/<line x1="56" y1="53" x2="255" y2="53"/);
    assert.match(svg,/<rect[^>]*x="70"[^>]*y="63"[^>]*width="171"[^>]*height="24"/);
    assert.match(svg,/<rect[^>]*x="70"[^>]*y="105"[^>]*width="168"[^>]*height="24"/);
    assert.equal(JSON.stringify(model),before);
});

// Synthetic branches not exercised by the 238 real source PartHeaders:
// every generated separator/divider must stay above the first member at y=90.
test('multi-line container: every separator stays above the first member',()=>{
    const svg=renderPartsCase({ props:{WRAP_WORDS:'true'}, label:'Outer unit with a deliberately long wrapped header title' });
    assert.ok((partGroup(svg).match(/<text /g)||[]).length >= 2,'title really wrapped into multiple rows');
    const lines=partLines(svg);
    assert.equal(lines.length,1,'one structural separator');
    assert.ok(lines[0] > 30 && lines[0] < 90, 'separator '+lines[0]+' must sit between box top and first member');
    assert.match(svg,/<rect[^>]*x="30"[^>]*y="90"[^>]*width="170"[^>]*height="24"/);
});

test('stereotyped container with top port: header budget includes stereotype and inset',()=>{
    const svg=renderPartsCase({
        stereo:['ConstraintBlock','CustomTag'],
        props:{BORDER_ELEMENT_MARGIN:'BORDER_ELEMENT_MARGIN_TOP'},
        style:{mdBorderPortIds:JSON.stringify(['port'])},
        portBounds:'60,25,20,10'
    });
    assert.match(svg,/«constraint»/);
    assert.match(svg,/«CustomTag»/);
    const lines=partLines(svg);
    assert.equal(lines.length,1,'one structural separator');
    // inset 5 + stereotype 2*13 + title row 13 + 5 = 49; box top 30 -> 79
    assert.equal(lines[0],79);
    assert.ok(lines[0] < 90,'separator must not cross first member');
});

test('explicit compartment container: dividers stay above the first member',()=>{
    const svg=renderPartsCase({
        props:{SHOW_ELEMENT_PROPERTIES:'true'},
        style:{mdElementPropertyRows:JSON.stringify(['row A'])}
    });
    const lines=partLines(svg);
    assert.ok(lines.length >= 1,'at least one compartment divider');
    for (const y of lines) assert.ok(y < 90,'divider '+y+' must not cross first member');
    assert.match(svg,/row A/);
    assert.match(svg,/<rect[^>]*x="30"[^>]*y="90"[^>]*width="170"[^>]*height="24"/);
});
