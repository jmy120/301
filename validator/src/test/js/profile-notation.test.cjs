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
    querySelectorAll() { return []; }, createElement: stub }, localStorage: storage, sessionStorage: storage,
    navigator: { language: 'zh-CN' }, location: { pathname: '/index.html' }, setTimeout, clearTimeout, setInterval, clearInterval };
context.window = context; context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'common.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'diagram-layout.js'), 'utf8'), context);
vm.runInContext(app, context);
const P = context.profile;

test('existing semantic extension properties supply base-metaclass labels without XML or a model mutation', () => {
    const model = { elements: [
        { id: 's', name: 'Custom', metaClass: 'uml:Stereotype', childrenIds: ['base', 'ordinary'] },
        { id: 'base', name: 'base_Property', metaClass: 'uml:Property', attributes: { association: 'extension' } },
        { id: 'ordinary', name: 'base_Fake', metaClass: 'uml:Property', attributes: {} }
    ], relations: [], diagrams: [], views: [] };
    P.setModel(model);
    const before = JSON.stringify(model);
    const svg = P.shapeSvg({ id: 'v', kind: 'Stereotype', modelElementId: 's', bounds: '0,0,80,48' });
    assert.match(svg, /\[Property\]/);
    assert.doesNotMatch(svg, /Fake/);
    assert.equal(JSON.stringify(model), before);
});

test('external source notation renders its exact name and bases without creating an external semantic element', () => {
    P.setModel({ elements: [], relations: [], diagrams: [], views: [] });
    const svg = P.shapeSvg({ id: 'external-view', kind: 'Stereotype', modelElementId: 'external', bounds: '100,0,105,48',
        style: { mdStereotypeName: 'ExternalBase', mdStereotypeBases: 'Class, NamedElement' } });
    assert.match(svg, /ExternalBase/);
    assert.match(svg, /\[Class, NamedElement\]/);
    assert.match(svg, /stereotype/);
    assert.doesNotMatch(svg, /未命名/);
});

test('state-machine final states render the UML bullseye instead of a generic node', () => {
    P.setModel({ elements: [{id:'final',metaClass:'uml:FinalState',name:'',stereotypes:[],childrenIds:[],attributes:{}}], relations:[], diagrams:[], views:[] });
    const svg = P.shapeSvg({id:'final-view',kind:'PseudoState',modelElementId:'final',bounds:'10,20,18,18'});
    assert.match(svg, /<circle[^>]*r="9"[^>]*fill="none"/);
    assert.match(svg, /<circle[^>]*r="5"[^>]*fill="#000000"/);
    assert.doesNotMatch(svg, /<rect/);
});

test('source pseudostates with outgoing and no incoming transitions render as initial dots', () => {
    P.setModel({
        elements: [{id:'initial',metaClass:'uml:Pseudostate',name:'',stereotypes:[],childrenIds:[],attributes:{}}],
        relations: [{metaClass:'uml:Transition',sourceId:'initial',targetId:'state'}], diagrams:[], views:[]
    });
    const svg = P.shapeSvg({id:'initial-view',kind:'PseudoState',modelElementId:'initial',bounds:'10,20,18,18'});
    assert.match(svg, /<circle[^>]*r="9"[^>]*fill="#000000"/);
});

test('stereotypes retain visible custom attributes alongside the base-metaclass label', () => {
    P.setModel({ elements: [
        {id:'custom',metaClass:'uml:Stereotype',name:'Custom',childrenIds:['base','tag']},
        {id:'base',metaClass:'uml:Property',name:'base_Property',attributes:{association:'ext'}},
        {id:'tag',metaClass:'uml:Property',name:'tagValue',attributes:{type:'string'}},
        {id:'string',metaClass:'uml:PrimitiveType',name:'String'}
    ], relations:[], diagrams:[], views:[] });
    const svg = P.shapeSvg({id:'v',kind:'Stereotype',modelElementId:'custom',bounds:'0,0,160,140'});
    assert.match(svg, /\[Property\]/);
    assert.match(svg, /tagValue : String/);
    assert.doesNotMatch(svg, /base_Property/);
});

test('source Tree supplies its recorded shared bar and stem, with the triangle on the parent', () => {
    P.setModel({ elements: [], relations: [], diagrams: [], views: [] });
    const view = { id: 'v', kind: 'Generalization', bounds: '65,119;65,133;', style: { mdGeneralizationTree: JSON.stringify({
        id: 'tree', baseViewId: 'parent', baseBounds: '119,56,105,48', verticalBarX: '52', verticalBarY: '104',
        horizontalBarLeft: '65', horizontalBarRight: '275', horizontalBarY: '119'
    }) } };
    const before = JSON.stringify(view);
    const edge = P.edgeOf(view, new Map());
    assert.deepEqual(JSON.parse(JSON.stringify(edge.pts)), [{x:65,y:133},{x:65,y:119},{x:171,y:119},{x:171,y:104}]);
    assert.equal(edge.es.marker, 'mdTriangle');
    assert.equal(edge.es.tail, '');
    assert.deepEqual(JSON.parse(JSON.stringify(P.edgePoints(view))), JSON.parse(JSON.stringify(edge.pts)));
    const adjusted = P.edgeOf({...view, waypoints: '65,143;65,119;181,119;181,104;'}, new Map());
    assert.deepEqual(JSON.parse(JSON.stringify(adjusted.pts.at(-1))), {x:181,y:104});
    assert.equal(adjusted.es.marker, 'mdTriangle');
    assert.equal(JSON.stringify(view), before);
    const malformed = P.edgeOf({...view, style: {mdGeneralizationTree: '{broken'}}, new Map());
    assert.equal(malformed.pts.length, 2);
});

test('containment trees use source branch points and one shared parent symbol', () => {
    const tree = { id:'shared-tree', baseViewId:'parent', baseBounds:'100,20,100,40', verticalBarX:'50', verticalBarY:'60',
        horizontalBarLeft:'80', horizontalBarRight:'240', horizontalBarY:'100', visible:'true', kind:'ContainmentLink' };
    const model = {elements:[], relations:[], diagrams:[{id:'d',name:'Tree',type:'Requirement Diagram'}], views:[
        {id:'a',diagramId:'d',kind:'ContainmentLink',bounds:'80,100;80,140;',style:{mdConnectorTree:JSON.stringify(tree)}},
        {id:'b',diagramId:'d',kind:'ContainmentLink',bounds:'240,100;240,160;',style:{mdConnectorTree:JSON.stringify(tree)}}
    ]};
    const before=JSON.stringify(model);
    P.setModel(model);
    const edge=P.edgeOf(model.views[0],new Map());
    assert.deepEqual(JSON.parse(JSON.stringify(edge.pts)),[{x:80,y:140},{x:80,y:100},{x:150,y:100},{x:150,y:60}]);
    assert.equal(edge.es.marker,'mdContainment');
    assert.equal(edge.es.tail,'');
    const svg=P.buildDiagramSvg(model.diagrams[0]);
    assert.equal((svg.match(/data-source-tree="shared-tree"/g)||[]).length,1);
    assert.equal((svg.match(/data-tree-decoration="ContainmentLink"/g)||[]).length,1);
    assert.match(svg,/<circle[^>]*cx="150"[^>]*cy="64"[^>]*r="4"/);
    assert.match(svg,/data-tree-stem="true"[^>]*d="M150,68L150,100"/);
    assert.match(svg,/data-tree-bar="true"[^>]*d="M80,100L240,100"/);
    assert.doesNotMatch(svg,/marker-(start|end)="url\(#mdContainment\)"/);
    assert.equal(JSON.stringify(model),before);
});

test('generalization trees share the native 8 by 7 triangle and never fabricate hidden-tree ink', () => {
    const tree={id:'g-tree',baseViewId:'parent',baseBounds:'100,20,100,40',verticalBarX:'50',verticalBarY:'60',
        horizontalBarLeft:'80',horizontalBarRight:'240',horizontalBarY:'100',kind:'Generalization'};
    const make=extra=>({elements:[],relations:[],diagrams:[{id:'d',name:'Tree',type:'Block Definition Diagram'}],views:[
        {id:'a',diagramId:'d',kind:'Generalization',bounds:'80,100;80,140;',style:{mdConnectorTree:JSON.stringify({...tree,...extra})}},
        {id:'b',diagramId:'d',kind:'Generalization',bounds:'240,100;240,160;',style:{mdConnectorTree:JSON.stringify({...tree,...extra})}}
    ]});
    let model=make({}); P.setModel(model);
    let svg=P.buildDiagramSvg(model.diagrams[0]);
    assert.equal((svg.match(/data-source-tree="g-tree"/g)||[]).length,1);
    assert.match(svg,/data-tree-decoration="Generalization"[^>]*points="154,67 150,60 146,67"/);
    assert.match(svg,/data-tree-stem="true"[^>]*d="M150,67L150,100"/);
    model=make({visible:'false'}); P.setModel(model); svg=P.buildDiagramSvg(model.diagrams[0]);
    assert.doesNotMatch(svg,/data-source-tree|data-tree-decoration|marker-end="url\(#mdTriangle\)"/);
    assert.match(svg,/data-edge-ink="true" d="M80,140L80,100"/);
    model=make({displayProperties:'null'}); P.setModel(model); svg=P.buildDiagramSvg(model.diagrams[0]);
    assert.match(svg,/data-source-tree="g-tree"/);
    model=make({verticalBarX:'NaN'}); P.setModel(model); svg=P.buildDiagramSvg(model.diagrams[0]);
    assert.doesNotMatch(svg,/data-source-tree|NaN/);
});

test('shared bars follow visible branch endpoints instead of stale saved extents', () => {
    const tree={id:'visible-tree',baseBounds:'100,160,100,40',verticalBarX:'50',verticalBarY:'160',
        horizontalBarLeft:'20',horizontalBarRight:'300',horizontalBarY:'100',kind:'Generalization'};
    const branch=(id,bounds,hidden)=>({id,diagramId:'d',kind:'Generalization',bounds,
        style:{mdConnectorTree:JSON.stringify(tree),...(hidden?{mdVisible:'false'}:{})}});
    const model={elements:[],relations:[],diagrams:[{id:'d',name:'Visible tree'}],views:[
        branch('left','80,20;80,100;'),branch('middle','180,100;180,20;'),branch('right','300,100;300,20;',true)
    ]};
    const before=JSON.stringify(model); P.setModel(model);
    let svg=P.buildDiagramSvg(model.diagrams[0]);
    assert.match(svg,/data-tree-bar="true"[^>]*d="M80,100L180,100"/);
    assert.match(svg,/data-tree-stem="true"[^>]*d="M150,153L150,100"/);
    assert.match(svg,/data-tree-decoration="Generalization"[^>]*points="154,153 150,160 146,153"/);
    assert.doesNotMatch(svg,/data-vid="right"/);
    assert.equal(JSON.stringify(model),before);
    const hidden=JSON.parse(before); hidden.views.forEach(v=>{v.style.mdVisible='false';});
    P.setModel(hidden); svg=P.buildDiagramSvg(hidden.diagrams[0]);
    assert.doesNotMatch(svg,/data-source-tree/);
});

test('ordinary relations jump over shared trees regardless of saved view order', () => {
    const tree={id:'crossed-tree',baseBounds:'100,20,100,40',verticalBarX:'50',verticalBarY:'60',
        horizontalBarLeft:'80',horizontalBarRight:'240',horizontalBarY:'100',kind:'ContainmentLink'};
    const branches=[80,240].map(x=>({id:'branch'+x,diagramId:'d',kind:'ContainmentLink',bounds:x+',100;'+x+',180;',
        style:{mdConnectorTree:JSON.stringify(tree)}}));
    const crossing={id:'crossing',diagramId:'d',kind:'Dependency',bounds:'20,140;280,140;'};
    for(const views of [[crossing,...branches],[...branches,crossing]]) {
        const model={elements:[],relations:[],diagrams:[{id:'d',name:'Crossed tree'}],views}; P.setModel(model);
        const svg=P.buildDiagramSvg(model.diagrams[0]);
        const ink=id=>svg.match(new RegExp('data-vid="'+id+'"[^>]*><path data-edge-ink="true" d="([^"]+)"'))[1];
        assert.match(ink('crossing'),/A/);
        for(const branch of branches) assert.doesNotMatch(ink(branch.id),/A/);
    }
});

if (process.env.PROFILE_FIXTURE) test('real Profile diagram renders all four base labels and complete parent routes', () => {
    const model = JSON.parse(fs.readFileSync(process.env.PROFILE_FIXTURE, 'utf8'));
    const before = JSON.stringify(model);
    P.setModel(model);
    const diagram = model.diagrams.find(d => d.type === 'Profile Diagram' && d.name === '元模型');
    const svg = P.buildDiagramSvg(diagram);
    assert.equal((svg.match(/>\[Property\]<\/text>/g) || []).length, 4);
    assert.match(svg, />ValueProperty<\/text>/);
    assert.match(svg, /171,119 171,104/);
    assert.doesNotMatch(svg, />未命名<\/text>/);
    assert.equal(JSON.stringify(model), before);
    if (process.env.PROFILE_SVG) fs.writeFileSync(process.env.PROFILE_SVG, svg);
    const parent = model.views.find(v => v.diagramId === diagram.id && v.kind === 'Stereotype' && v.style.mdStereotypeName === 'ValueProperty');
    const state = P.temporaryLayout(diagram.id);
    state.offsets.set(parent.id, {x:20,y:10});
    state.revision++;
    const moved = P.temporaryViews(diagram).filter(v => v.kind === 'Generalization');
    assert.equal(moved.length, 3);
    for (const v of moved) {
        const edge = P.edgeOf(v, new Map());
        assert.deepEqual(JSON.parse(JSON.stringify(edge.pts.at(-1))), {x:191,y:114});
        assert.equal(edge.es.marker, 'mdTriangle');
    }
    state.offsets.clear(); state.revision++;
    assert.equal(P.buildDiagramSvg(diagram), svg);
    assert.equal(JSON.stringify(model), before);
});
