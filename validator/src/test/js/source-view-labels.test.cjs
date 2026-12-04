const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../main/resources/static/js');
let app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + 'globalThis.profile = { shapeSvg, mdSourcePinLabels, contentRect, diagramSupportNotice, previewTemporaryDrag, edgeOf, edgePoints, temporaryViews, temporaryLayout, buildDiagramSvg, setModel: m => { currentModel = m; } }; })();';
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

test('external names are source view metadata and preserve different names for one legacy token', () => {
    P.setModel({elements:[], relations:[], diagrams:[], views:[]});
    for (const name of ['Real', '˚C', 'Pa']) {
        const view = {id:name, modelElementId:'SI', kind:'DataType', bounds:'0,0,120,50', style:{mdReferenceName:name}};
        assert.ok(P.shapeSvg(view).includes('>'+name+'</text>'));
        assert.doesNotMatch(P.shapeSvg(view), /未命名/);
    }
    P.setModel({elements:[{id:'local',metaClass:'uml:DataType',name:'Local'}], relations:[], diagrams:[], views:[]});
    const svg=P.shapeSvg({id:'v',modelElementId:'local',kind:'DataType',bounds:'0,0,120,50',style:{mdReferenceName:'Fallback'}});
    assert.match(svg, />Local<\/text>/); assert.doesNotMatch(svg, /Fallback/);
});

test('interface classifiers show the source symbol and preserve full source operation signatures', () => {
    const operation = {id:'op', metaClass:'uml:Operation', name:'getRPM'};
    P.setModel({elements:[
        {id:'iface',metaClass:'uml:Interface',name:'I_ICEData',childrenIds:['op']}, operation
    ],relations:[],diagrams:[],views:[]});
    const svg=P.shapeSvg({id:'iv',modelElementId:'iface',kind:'Interface',bounds:'0,0,141,67',style:{
        mdSourceOperations:JSON.stringify(['getRPM() : Integer'])
    }});
    assert.match(svg,/data-interface-mark="true"/);
    assert.match(svg,/getRPM\(\) : Integer/);
    assert.doesNotMatch(svg,/getRPM\(\)<\/text>/);
});

test('flow specifications use a titled flow-properties compartment and source flow directions', () => {
    P.setModel({elements:[
        {id:'flow',metaClass:'uml:Interface',name:'FuelFlow',stereotypes:['FlowSpecification'],childrenIds:['supply','return']},
        {id:'supply',metaClass:'uml:Property',name:'wrongSourceFallback',stereotypes:['FlowProperty'],attributes:{type:'fuel',isReadOnly:'true'}},
        {id:'return',metaClass:'uml:Property',name:'fuelReturn',stereotypes:['FlowProperty'],attributes:{type:'fuel',isReadOnly:'true'}},
        {id:'fuel',metaClass:'uml:Class',name:'Fuel'}
    ],relations:[],diagrams:[],views:[]});
    const svg=P.shapeSvg({id:'fv',modelElementId:'flow',kind:'Interface',bounds:'0,0,207,82',style:{
        mdSourceOperations:'[]', mdFlowProperties:JSON.stringify([
            {name:'fuelSupply',direction:'out',type:'Fuel',readOnly:'true'},
            {name:'fuelReturn',direction:'in',type:'Fuel',readOnly:'true'}
        ])
    }});
    assert.match(svg,/flow properties/);
    assert.match(svg,/out fuelSupply : Fuel\{readOnly\}/);
    assert.match(svg,/in fuelReturn : Fuel\{readOnly\}/);
    assert.doesNotMatch(svg,/data-interface-mark/);
    const hidden=P.shapeSvg({id:'hidden-flow',modelElementId:'flow',kind:'Interface',bounds:'0,0,207,82',style:{
        mdFlowProperties:JSON.stringify([{name:'fuelSupply',direction:'out',type:'Fuel',readOnly:'true'}]),
        mdDisplayProperties:JSON.stringify({SHOW_ATTRIBUTES_PROPERTIES:'false'})
    }});
    assert.match(hidden,/out fuelSupply : Fuel/);
    assert.doesNotMatch(hidden,/readOnly/);
});

test('port labels use source text, translate with temporary geometry, and hidden names stay hidden', () => {
    P.setModel({elements:[{id:'p',name:'Semantic name',metaClass:'uml:Port'}],relations:[],diagrams:[],views:[]});
    const view={id:'pv',modelElementId:'p',kind:'Port',bounds:'255,274,15,15',style:{
        mdSourceBounds:'255,274,15,15', mdSourceLabels:JSON.stringify([
            {text:'high pressure : Fluid',bounds:'266,309,99,12'},
            {text:'«FlowPort»',bounds:'266,296,56,12'}])}};
    const before=JSON.stringify(view);
    assert.doesNotMatch(P.shapeSvg(view), /Semantic name/);
    assert.match(P.mdSourcePinLabels(view), /x="315.5" y="319"/);
    assert.match(P.mdSourcePinLabels(view), /«FlowPort»/);
    const moved={...view,bounds:'275,284,15,15'};
    assert.match(P.mdSourcePinLabels(moved), /x="335.5" y="329"/);
    assert.equal(JSON.stringify(view),before);
    assert.doesNotMatch(P.shapeSvg({...view,style:{mdSourceLabels:'[]'}}), /Semantic name/);
    assert.equal(P.mdSourcePinLabels({...view,style:{mdSourceLabels:'[]'}}),'');
    const rect=P.contentRect([{...view,style:{...view.style,mdSourceLabels:JSON.stringify([{text:'far',bounds:'900,800,99,12'}])}}],0);
    assert.equal(rect.x+rect.w,999);assert.equal(rect.y+rect.h,812);
});

test('owner path under a classifier name follows source QNAME_DISPLAY_MODE, not name uniqueness', () => {
    const model={elements:[
        {id:'root',metaClass:'uml:Model',name:'Root',qualifiedName:'Root'},
        {id:'pkg',metaClass:'uml:Package',name:'Behavior',qualifiedName:'Root::Sub::Behavior'},
        {id:'a1',metaClass:'uml:Activity',name:'Boil Water',ownerId:'pkg'},
        {id:'a2',metaClass:'uml:Activity',name:'Boil Water',ownerId:'pkg'},
        {id:'unique',metaClass:'uml:Activity',name:'Generate Power',ownerId:'pkg'}
    ],relations:[],diagrams:[],views:[]};
    P.setModel(model);
    const mk=(id,mode)=>({id:'v-'+id,modelElementId:id,kind:'Class',bounds:'0,0,219,66',
        style:mode?{mdDisplayProperties:JSON.stringify({QNAME_DISPLAY_MODE:mode})}:{}});
    const below='QNAME_DISPLAY_MODE_BELOW_NAME', hidden='QNAME_DISPLAY_MODE_DO_NOT_DISPLAY';
    assert.match(P.shapeSvg(mk('a1',below)),/>\(Sub\.Behavior\)<\/text>/);
    // Unique name with the source switch on still shows the path.
    assert.match(P.shapeSvg(mk('unique',below)),/>\(Sub\.Behavior\)<\/text>/);
    // Duplicate name with the switch off, or absent, shows nothing.
    assert.doesNotMatch(P.shapeSvg(mk('a1',hidden)),/Sub\.Behavior/);
    assert.doesNotMatch(P.shapeSvg(mk('a1',null)),/Sub\.Behavior/);
    // Other modes have no verified layout reference and are not drawn.
    assert.doesNotMatch(P.shapeSvg(mk('a1','QNAME_DISPLAY_MODE_ABOVE_NAME')),/Sub\.Behavior/);
});

test('live dragging translates all source port labels with their symbol', () => {
    const attrs={}; const label={getAttribute:()=>'',setAttribute:(k,v)=>attrs[k]=v};
    const originalQuery=context.document.querySelector;
    context.document.querySelector=selector=>selector==='#viewer-svg'?{}:null;
    try {
        const diagram={id:'drag',type:'Internal Block Diagram'};
        const view={id:'pv',diagramId:'drag',modelElementId:'p',kind:'Port',bounds:'0,0,15,15'};
        P.setModel({elements:[{id:'p',metaClass:'uml:Port'}],relations:[],diagrams:[diagram],views:[view]});
        const state=P.temporaryLayout('drag');state.offsets.set('pv',{x:20,y:10});state.revision++;
        P.previewTemporaryDrag({diagram,views:[view],ids:new Set(['pv']),state,
            before:{offsets:new Map()},preview:{nodes:new Map(),edges:new Map(),labels:new Map(),info:new Map(),
                sourceLabels:new Map([['pv',[{node:label,transform:''}]]])}});
        assert.equal(attrs.transform,'translate(20,10) ');
    } finally {context.document.querySelector=originalQuery;}
});

test('matrix and table diagrams explicitly disclose unsupported content in exported SVG', () => {
    for(const type of ['Dependency Matrix','Blackbox ICD Table','Whitebox ICD Table','Requirement Table']) {
        const diagram={id:type,type};
        P.setModel({elements:[],relations:[],diagrams:[diagram],views:[]});
        assert.match(P.buildDiagramSvg(diagram), /data-viewer-limitation="unsupported-diagram"/);
        assert.match(P.buildDiagramSvg(diagram), /MagicDraw/);
    }
    assert.equal(P.diagramSupportNotice({type:'Block Definition Diagram'}),'');
});

test('equality connector rendering resolves the semantic stereotype from diagram links', () => {
    const relation = {id:'binding', metaClass:'uml:Connector', kind:'uml:Connector',
        relationOrigin:'semantic', stereotypes:['BindingConnector']};
    const link = {id:'diagram-link:binding-view', metaClass:'uml:Connector', kind:'uml:Connector',
        relationOrigin:'diagram', stereotypes:[]};
    const view = {id:'binding-view', modelElementId:link.id, kind:'Connector', bounds:'0,0;100,0;',
        style:{mdSemanticId:relation.id}};
    const model = {elements:[], relations:[relation,link], diagrams:[], views:[view]};
    const before = JSON.stringify(model);
    P.setModel(model);
    const edge = P.edgeOf(view,new Map());
    assert.equal(edge.es.marker,'');
    assert.equal(edge.es.midArrow,false);
    assert.equal(JSON.stringify(model),before);
    relation.stereotypes=[];
    P.setModel(model);
    assert.equal(P.edgeOf(view,new Map()).es.midArrow,false);
});
