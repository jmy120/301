const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../main/resources/static/js');
let app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
app = app.slice(0, boundary) + 'globalThis.profile = { mdCompartments, shapeSvg, buildDiagramSvg, edgeOf, edgeStyle, edgeLabelGroup, mdSourcePinLabels, renderProps, mdFlowPortDirectionSvg, edgeLineSvg, refreshDiagramMarks, setSelection: s => { viewer.hl=s; }, setModel: m => { currentModel = m; } }; })();';
const stub = () => ({ style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, contains() { return false; } }, addEventListener() {}, insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() {} });
const storage = { getItem() { return null; }, setItem() {} };
const context = { console, document: { body: stub(), documentElement: stub(), getElementById() { return null; }, addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, createElement: stub }, localStorage: storage, sessionStorage: storage, navigator: { language: 'zh-CN' }, location: { pathname: '/index.html' }, setTimeout, clearTimeout, setInterval, clearInterval };
context.window = context; context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'common.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'diagram-layout.js'), 'utf8'), context);
vm.runInContext(app, context);
const P = context.profile;

test('pseudostate choice uses saved kind even with no incoming transitions and default initial needs no relation guess',()=>{
    const element={id:'pseudo',metaClass:'uml:Pseudostate',attributes:{kind:'choice'}};
    const view={id:'pseudo-view',kind:'PseudoState',modelElementId:'pseudo',bounds:'0,0,20,20',style:{}};
    P.setModel({elements:[element],relations:[{id:'exit',metaClass:'uml:Transition',sourceId:'pseudo',targetId:'next'}],diagrams:[],views:[view]});
    assert.match(P.shapeSvg(view),/data-pseudostate="choice"/);assert.doesNotMatch(P.shapeSvg(view),/<circle/);
    delete element.attributes.kind;
    P.setModel({elements:[element],relations:[],diagrams:[],views:[view]});
    assert.match(P.shapeSvg(view),/<circle[^>]+fill="#000000"/);
});

test('empty supported diagrams keep an empty canvas while unsupported tables retain their notice',()=>{
    const diagram={id:'empty-diagram',name:'Empty Activity',type:'SysML Activity Diagram'};
    P.setModel({elements:[],relations:[],diagrams:[diagram],views:[]});
    assert.doesNotMatch(P.buildDiagramSvg(diagram),/解析结果未提供可绘制|data-viewer-limitation/);
    const table={...diagram,id:'table',type:'Generic Table'};
    P.setModel({elements:[],relations:[],diagrams:[table],views:[]});
    assert.match(P.buildDiagramSvg(table),/data-viewer-limitation="unsupported-diagram"/);
});

test('explicit empty view stereotype lists suppress semantic fallback while absent lists remain compatible',()=>{
    const type={id:'type',name:'Platform',metaClass:'uml:Class',stereotypes:['Block']};
    const lifeline={id:'line',name:'instance',metaClass:'uml:Lifeline',attributes:{represents:'property'}};
    const property={id:'property',metaClass:'uml:Property',attributes:{type:'type'}};
    const view={id:'line-view',kind:'SequenceLifeline',modelElementId:'line',bounds:'0,0,140,70',style:{mdLifelineStereotypes:'[]'}};
    P.setModel({elements:[type,lifeline,property],relations:[],diagrams:[],views:[view]});
    assert.doesNotMatch(P.shapeSvg(view),/«block»/);
    delete view.style.mdLifelineStereotypes;assert.match(P.shapeSvg(view),/«block»/);
    view.kind='Class';view.modelElementId='type';view.style={mdSourceStereotypes:'[]'};
    assert.doesNotMatch(P.shapeSvg(view),/«block»/);
    delete view.style.mdSourceStereotypes;assert.match(P.shapeSvg(view),/«block»/);
});

test('signal actions distinguish outgoing pentagon from incoming notch and ordinary action', () => {
    const element={id:'signal',name:'Transmit Event',metaClass:'uml:SendSignalAction'};
    const view={id:'signal-view',kind:'SignalAction',modelElementId:'signal',bounds:'10,20,100,40',style:{}};
    P.setModel({elements:[element],relations:[],diagrams:[],views:[view]});
    assert.match(P.shapeSvg(view),/data-send-signal="true" d="M10,20H92L110,40L92,60H10Z"/);
    assert.match(P.shapeSvg(view),/>Transmit<\/text>/);assert.match(P.shapeSvg(view),/>Event<\/text>/);
    element.metaClass='uml:AcceptEventAction';
    assert.doesNotMatch(P.shapeSvg(view),/data-send-signal/);
    assert.match(P.shapeSvg(view),/L28,40Z/);
    element.metaClass='uml:OpaqueAction';view.kind='Action';
    assert.match(P.shapeSvg(view),/<rect[^>]+rx=/);
});

test('flow final is a crossed circle while activity final retains its target', () => {
    const element={id:'end',metaClass:'uml:FlowFinalNode'};
    const view={id:'end-view',kind:'PseudoNode',modelElementId:'end',bounds:'10,20,20,20',style:{}};
    P.setModel({elements:[element],relations:[],diagrams:[],views:[view]});
    const before=JSON.stringify(view),svg=P.shapeSvg(view);
    assert.match(svg,/data-flow-final="true"/);assert.match(svg,/<path d="M/);
    assert.equal((svg.match(/<circle /g)||[]).length,1);
    assert.equal(JSON.stringify(view),before);
    element.metaClass='uml:ActivityFinalNode';
    assert.doesNotMatch(P.shapeSvg(view),/data-flow-final/);
    assert.equal((P.shapeSvg(view).match(/<circle /g)||[]).length,2);
    P.setModel({elements:[],relations:[],diagrams:[],views:[view]});
    view.style.mdSourceMetaClass='uml:FlowFinalNode';
    assert.match(P.shapeSvg(view),/data-flow-final="true"/);
});

test('decision and merge have white interiors and preserve explicit color and no-fill settings', () => {
    for(const metaClass of ['uml:DecisionNode','uml:MergeNode']) {
        const element={id:'branch',metaClass},view={id:'branch-view',kind:'Decision',modelElementId:'branch',bounds:'0,0,20,20',style:{}};
        P.setModel({elements:[element],relations:[],diagrams:[],views:[view]});
        assert.match(P.shapeSvg(view),/<polygon[^>]+fill="#FFFFFF"/);
        view.style.mdDisplayProperties='{"FILL_COLOR":"-65536"}';
        assert.match(P.shapeSvg(view),/<polygon[^>]+fill="#ff0000"/);
        view.style.mdDisplayProperties='{"USE_FILL_COLOR":"false"}';
        assert.match(P.shapeSvg(view),/<polygon[^>]+fill="none"/);
    }
});

test('profile palettes apply to source-only classifiers and local color remains authoritative', () => {
    const view={id:'profile-view',kind:'Class',modelElementId:'missing',bounds:'0,0,100,50',style:{mdSourceStereotypes:'["Block"]'}};
    P.setModel({elements:[],relations:[],diagrams:[],views:[view]});
    assert.match(P.shapeSvg(view),/fill="#DDCD9E"/);
    view.style.mdSourceStereotypes='["Requirement"]';
    assert.match(P.shapeSvg(view),/fill="#FEEBE8"/);
    view.style.mdDisplayProperties='{"FILL_COLOR":"-65536"}';
    assert.match(P.shapeSvg(view),/fill="#ff0000"/);
    const plain={id:'missing',name:'Ordinary Class',metaClass:'uml:Class',stereotypes:[]};
    delete view.style.mdDisplayProperties;delete view.style.mdSourceStereotypes;
    P.setModel({elements:[plain],relations:[],diagrams:[],views:[view]});
    assert.match(P.shapeSvg(view),/fill="#FFCC99"/);
});

test('use case names wrap at eleven pixels before reducing font size', () => {
    const element={id:'case',name:'Maintain Orbital Communication',metaClass:'uml:UseCase'};
    const view={id:'case-view',kind:'UseCase',modelElementId:'case',bounds:'0,0,160,80',style:{}};
    P.setModel({elements:[element],relations:[],diagrams:[],views:[view]});
    const svg=P.shapeSvg(view),texts=[...svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)];
    assert.ok(texts.length>=2);assert.equal(texts.map(m=>m[2]).join(' '),element.name);
    texts.forEach(m=>assert.match(m[1],/font-size="11"/));
    view.bounds='0,0,60,20';assert.doesNotMatch(P.shapeSvg(view),/NaN/);
});

test('saved relation stereotype labels use the eleven pixel source default', () => {
    const view={id:'relation-view',kind:'Abstraction',modelElementId:'relation',style:{
        mdSourceLabels:JSON.stringify([{kind:'TextBoxWithIcon',text:'«include»',bounds:'20,30,62,14',nameVisible:'true'}])}};
    P.setModel({elements:[],relations:[],diagrams:[],views:[view]});
    const svg=P.edgeLabelGroup({v:view,label:'',kind:'Abstraction'});
    assert.match(svg,/font-size="11"/);assert.doesNotMatch(svg,/font-size="8"/);
});

test('package has an empty proportional tab and a bold body name without changing geometry', () => {
    const element={id:'package',name:'Orbital & Thermal Definitions',metaClass:'uml:Package'};
    const view={id:'package-view',kind:'Package',modelElementId:element.id,bounds:'10,20,150,80',style:{}};
    const model={elements:[element],relations:[],diagrams:[],views:[view]};
    P.setModel(model);const before=JSON.stringify(model),svg=P.shapeSvg(view);
    assert.match(svg, /x="10" y="20" width="52.5" height="15"/);
    assert.match(svg, /x="10" y="35" width="150" height="65"/);
    const names=[...svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)];
    assert.ok(names.length>=2);names.forEach(m=>{
        assert.match(m[1],/font-weight="bold"/);assert.match(m[1],/font-size="13"/);
        assert.ok(Number(m[1].match(/\by="([^"]+)"/)[1])>35);
    });
    assert.equal(JSON.stringify(model),before);
    view.style.mdDisplayProperties='{"FILL_COLOR":"-65536"}';
    assert.match(P.shapeSvg(view),/fill="#ff0000"/i);
});

test('classifier headers wrap at eleven pixels before shrinking a long name', () => {
    const owner={id:'owner',name:'Solar Sensor Specification',metaClass:'uml:Class',stereotypes:['Requirement']};
    const view={id:'header',kind:'Class',modelElementId:'owner',bounds:'10,20,114,58',
        style:{mdSemanticId:'owner',mdSourceStereotypes:'["Requirement"]',mdDisplayProperties:'{"TAGGED_VALUES_DISPLAY_MODE":"DO_NOT_DISPLAY"}'}};
    P.setModel({elements:[owner],relations:[],diagrams:[],views:[view]});
    const svg=P.shapeSvg(view);
    const names=[...svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)].filter(m=>!m[2].startsWith('«'));
    assert.equal(names.length,2);
    assert.equal(names.map(m=>m[2]).join(' '),owner.name);
    names.forEach(m=>assert.match(m[1],/font-size="11"/));
    view.bounds='10,20,114,25';
    const small=P.shapeSvg(view);
    assert.doesNotMatch(small,/NaN/);
    assert.match(small,/Solar/);
});

test('activity frames have rounded corners while internal block frames stay square', () => {
    for (const [type, radius] of [['SysML Activity Diagram',9],['SysML Internal Block Diagram',0]]) {
        const diagram={id:'d',name:'Detail',type,ownerId:'owner'};
        const frame={id:'frame',kind:'DiagramFrame',diagramId:'d',modelElementId:'d',bounds:'5,5,400,200'};
        P.setModel({elements:[{id:'owner',name:'Unit',metaClass:type.includes('Activity')?'uml:Activity':'uml:Class'}],relations:[],diagrams:[diagram],views:[frame]});
        assert.match(P.shapeSvg(frame),new RegExp('height="200" rx="'+radius+'" fill="none"'));
    }
});

test('source pin direction survives an unresolved semantic element without inventing one', () => {
    const view={id:'target-pin',kind:'Pin',diagramId:'d',modelElementId:'unparsed-target',bounds:'30,40,12,12',
        style:{mdPinDirection:'in',mdPinEdge:'3',mdPinConnected:'false',mdSourceLabels:'[]'}};
    const model={elements:[],relations:[],diagrams:[{id:'d'}],views:[view]};
    const before=JSON.stringify(model);P.setModel(model);
    assert.match(P.shapeSvg(view),/data-pin-direction="in" d="M30,46L42,46/);
    view.style.mdPinConnected='true';assert.doesNotMatch(P.shapeSvg(view),/data-pin-direction=/);
    view.style.mdPinConnected='false';view.style.mdPinDirection='out';
    assert.match(P.shapeSvg(view),/data-pin-direction="out" d="M42,46L30,46/);
    view.style.mdPinDirection='in';assert.equal(JSON.stringify(model),before);
});

test('association rows depend on visible associations in this diagram, including association classes', () => {
    const owner={id:'owner',metaClass:'uml:Class',stereotypes:['Block'],childrenIds:['linked','reference','participant','unnamed']};
    const elements=[owner,{id:'type',name:'Target',metaClass:'uml:Class'},
        {id:'linked',name:'linked',metaClass:'uml:Property',attributes:{association:'a',type:'type'}},
        {id:'reference',name:'reference',metaClass:'uml:Property',attributes:{association:'absent',type:'type'}},
        {id:'participant',name:'member',metaClass:'uml:Property',attributes:{type:'type'}},
        {id:'unnamed',name:'',metaClass:'uml:Property',attributes:{association:'ac',type:'type'}},
        {id:'ac',metaClass:'uml:AssociationClass',name:'Joint'}];
    const style={mdDisplayProperties:'{"SHOW_ASSOCIATION_ENDS_MODE":"WITHOUT_ASSOCIATION"}',mdReferencePropertyIds:'["reference","participant"]'};
    const views=[{id:'edge',diagramId:'drawn',kind:'Association',modelElementId:'a',bounds:'0,0;10,10',style:{mdSemanticId:'a'}},
        {id:'ac-view',diagramId:'drawn',kind:'Class',modelElementId:'ac',bounds:'0,0,100,100',style:{mdSemanticId:'ac'}}];
    const model={elements,relations:[{id:'a',kind:'Association'},{id:'absent',kind:'Association'}],diagrams:[{id:'drawn'},{id:'other'}],views};
    P.setModel(model);
    const read=(diagramId,extra={})=>JSON.parse(JSON.stringify(P.mdCompartments(owner,{diagramId,style:{...style,...extra}})));
    assert.deepEqual(read('drawn').parts,[]);
    assert.deepEqual(read('drawn').references,['reference : Target','member : Target']);
    assert.deepEqual(read('other').parts,['linked : Target',' : Target']);
    assert.equal(read('drawn',{mdDisplayProperties:'{"SHOW_ASSOCIATION_ENDS_MODE":"ALL"}'}).parts.length,2);
    assert.deepEqual(read('other',{mdDisplayProperties:'{"SHOW_ASSOCIATION_ENDS_MODE":"DO_NOT_DISPLAY"}'}).references,['member : Target']);
    P.setModel({...model,views:views.map(v=>({...v,style:{...v.style,mdVisible:'false'}}))});
    assert.equal(read('drawn').parts.length,2,'hidden source views do not suppress rows');
    P.setModel({...model,views:[{...views[0],modelElementId:'unknown',style:{}}]});
    assert.equal(read('drawn').parts.length,2,'unknown legacy references must not guess');
});

test('source attribute keywords and tag references honor separate view controls and escaping', () => {
    const owner={id:'owner',name:'Owner',metaClass:'uml:Class',stereotypes:['Block'],childrenIds:['p']};
    const child={id:'p',name:'member',metaClass:'uml:Property',attributes:{type:'t'}};
    const v={id:'v',kind:'Class',modelElementId:'owner',bounds:'0,0,600,180',style:{mdReferencePropertyIds:'["p"]',mdAttributeNotations:JSON.stringify({p:{keyword:'participant',tag:'end',value:''}})}};
    P.setModel({elements:[owner,child,{id:'t',name:'Target',metaClass:'uml:Class'}],relations:[],views:[v],diagrams:[]});
    assert.match(P.shapeSvg(v),/«participant» member : Target\{end = \}/);
    v.style.mdDisplayProperties='{"SHOW_ATTRIBUTES_STEREOTYPE":"false","SHOW_ATTRIBUTES_PROPERTIES":"false","SHOW_ATTRIBUTES_TYPE":"false"}';
    assert.doesNotMatch(P.shapeSvg(v),/participant|end =|Target/);
    v.style.mdDisplayProperties='{}';
    v.style.mdAttributeNotations=JSON.stringify({p:{keyword:'connector',tag:'connector',value:'A<&>'}});
    assert.match(P.shapeSvg(v),/«connector» member : Target\{connector = A&lt;&amp;&gt;\}/);
    v.style.mdAttributeNotations='null';assert.doesNotThrow(()=>P.shapeSvg(v));
    v.style.mdAttributeNotations='{invalid';assert.doesNotThrow(()=>P.shapeSvg(v));
});

test('classifier row sizing reserves the same padding as its truncation check', () => {
    P.setModel({elements:[
        {id:'box',metaClass:'uml:Class',name:'Arbitrary device',stereotypes:['Block'],childrenIds:['port']},
        {id:'port',metaClass:'uml:Port',name:'input',stereotypes:['ProxyPort'],attributes:{type:'type',isConjugated:'true'}},
        {id:'type',metaClass:'uml:Class',name:'Custom Power IB'}
    ],relations:[],diagrams:[],views:[]});
    const svg=P.shapeSvg({id:'v',kind:'Class',modelElementId:'box',bounds:'0,0,132,100',style:{}});
    assert.match(svg,/>input : ~Custom Power IB<\/text>/);
});

test('fractional classifier font sizes do not truncate rows at their exact width budget', () => {
    P.setModel({elements:[
        {id:'owner',metaClass:'uml:Class',name:'Owner',stereotypes:['Block'],childrenIds:['p']},
        {id:'p',metaClass:'uml:Property',name:'application',attributes:{association:'a',type:'t'}},
        {id:'t',metaClass:'uml:Class',name:'Custom Applicatioon'}
    ],relations:[],diagrams:[],views:[]});
    const svg=P.shapeSvg({id:'v',kind:'Class',modelElementId:'owner',bounds:'0,0,166,168',style:{}});
    assert.match(svg,/>application : Custom Applicatioon<\/text>/);
    assert.doesNotMatch(svg,/…/);
});

test('source action keywords, target names and calculation bodies render without changing semantics', () => {
    const el={id:'read',metaClass:'uml:ReadStructuralFeatureAction',attributes:{}};
    const v={id:'view',diagramId:'d',kind:'Action',modelElementId:'read',bounds:'0,0,180,50',style:{mdActionKeyword:'readStructuralFeature',mdActionName:'sensor<&>',mdDisplayProperties:'{"WRAP_WORDS":"true"}'}};
    const model={elements:[el],relations:[],diagrams:[],views:[v]}, before=JSON.stringify(model);
    P.setModel(model);
    assert.match(P.shapeSvg(v),/rx="8"/);assert.match(P.shapeSvg(v),/«readStructuralFeature»/);assert.match(P.shapeSvg(v),/sensor&lt;&amp;&gt;/);
    assert.equal(JSON.stringify(model),before);
    v.style.mdDisplayProperties='{"SYSML_ELEMENT_TYPE":"false"}';
    assert.doesNotMatch(P.shapeSvg(v),/«readStructuralFeature»/);
    const calc={...v,kind:'OpaqueAction',style:{mdActionName:'result = first + second',mdDisplayProperties:'{"WRAP_WORDS":"true"}'}};
    assert.match(P.shapeSvg(calc),/result = first \+ second/);
});

test('standalone source text boxes use safe rich text and wrapping, not raw HTML or note borders', () => {
    P.setModel({elements:[],relations:[],diagrams:[],views:[]});
    const v={id:'explanation',kind:'TextBox',bounds:'10,20,170,60',style:{mdSourceText:'<html><body><p>Independent model explanation across several lines.</p></body></html>'}};
    const svg=P.shapeSvg(v);
    assert.doesNotMatch(svg,/<rect|&lt;html/);assert.match(svg,/Independent/);
    assert.ok((svg.match(/<text /g)||[]).length>1);
});

test('part initial values and inline property rows follow source visibility without changing geometry', () => {
    P.setModel({elements:[{id:'part',name:'unit',metaClass:'uml:Property',attributes:{aggregation:'composite'}}],relations:[],diagrams:[],views:[]});
    const v={id:'view',kind:'Part',modelElementId:'part',bounds:'0,0,200,100',style:{
        mdInitialValues:JSON.stringify([{name:'serial',type:'Identifier',value:'"A&B"'}]),
        mdElementPropertyRows:'["Satisfies = Safety"]',
        mdDisplayProperties:'{"SUPPRESS_IBD_INITIALVALUES_COMPARTMENT":"false","SHOW_ELEMENT_PROPERTIES":"true"}'}};
    const svg=P.shapeSvg(v);
    assert.match(svg,/initial values/);assert.match(svg,/serial : Identifier = &quot;A&amp;B&quot;/);
    assert.match(svg,/Satisfies = Safety/);assert.match(svg,/width="200" height="100"/);
    v.style.mdDisplayProperties='{"SUPPRESS_IBD_INITIALVALUES_COMPARTMENT":"true","SHOW_ELEMENT_PROPERTIES":"false"}';
    assert.doesNotMatch(P.shapeSvg(v),/initial values|serial|Satisfies/);
    v.style.mdDisplayProperties='{"SUPPRESS_IBD_INITIALVALUES_COMPARTMENT":"false","SHOW_SLOT_TYPE_ON_PART":"SHOW_TYPE_MODE_NONE","SHOW_DEFAULT_VALUE_COMPARTMENT_NAME":"false"}';
    const hidden=P.shapeSvg(v);assert.doesNotMatch(hidden,/initial values|Identifier/);assert.match(hidden,/serial =/);
});

test('custom comment tags render with empty HTML body, escaping and per-view hiding', () => {
    P.setModel({elements:[{id:'c',metaClass:'uml:Comment',attributes:{body:'<html><p></p></html>'}}],relations:[],diagrams:[],views:[]});
    const v={id:'v',kind:'Comment',modelElementId:'c',bounds:'0,0,360,130',style:{
        mdSourceStereotypes:'["reviewSummary"]',mdCommentTags:JSON.stringify([
            {name:'detail',value:'Power & <drive>',propertyId:'detail'}, {name:'version',value:'0.1',propertyId:'version'}
        ])}};
    const svg=P.shapeSvg(v);
    assert.match(svg,/reviewSummary/);assert.match(svg,/detail = &quot;Power &amp; &lt;drive&gt;&quot;/);
    assert.match(svg,/version = &quot;0.1&quot;/);
    v.style.mdHiddenTagIds='["version"]';assert.doesNotMatch(P.shapeSvg(v),/version =/);
    v.style.mdDisplayProperties='{"TAGGED_VALUES_DISPLAY_MODE":"DO_NOT_DISPLAY"}';
    assert.doesNotMatch(P.shapeSvg(v),/detail =/);
});

test('activity pins show direction on all owner sides and actions preserve wrapped names', () => {
    const owner={id:'action',metaClass:'uml:CallBehaviorAction',name:'MeasureVehicleConditions',attributes:{behavior:'behavior'}};
    const box={id:'box',diagramId:'d',modelElementId:'action',kind:'CallBehaviorAction',bounds:'100,100,105,76',style:{mdDisplayProperties:'{"WRAP_WORDS":"true"}'}};
    const model={elements:[owner,{id:'behavior',name:'MeasureVehicleConditions',metaClass:'uml:Activity'}],relations:[],diagrams:[],views:[box]};
    P.setModel(model);
    const svg=P.shapeSvg(box);
    const texts=Array.from(svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g),m=>m[1]);
    assert.equal(texts.join(''), 'MeasureVehicleConditions :MeasureVehicleConditions');
    assert.ok(texts.length>=4);assert.doesNotMatch(svg,/…/);
    for(const meta of ['InputPin','OutputPin']) for(const bounds of ['110,88,12,12','110,176,12,12','88,110,12,12','205,110,12,12']) {
        const pin={id:'pin',metaClass:'uml:'+meta,ownerId:'action'};
        P.setModel({...model,elements:[...model.elements,pin]});
        const view={id:'pin-view',diagramId:'d',modelElementId:'pin',kind:'Pin',bounds,style:{mdSourceLabels:'[]'}};
        assert.match(P.shapeSvg(view),new RegExp('data-pin-direction="'+(meta==='InputPin'?'in':'out')+'"'));
    }
});

test('object node own continuous stereotype is displayed without changing its name', () => {
    P.setModel({elements:[{id:'object',metaClass:'uml:CentralBufferNode',name:'vehCond',stereotypes:['Continuous']}],relations:[],diagrams:[],views:[]});
    const svg=P.shapeSvg({id:'view',kind:'ObjectNode',modelElementId:'object',bounds:'0,0,86,36',style:{}});
    assert.match(svg,/«continuous»/);assert.match(svg,/>vehCond<\/text>/);
});

test('connected pins use the ObjectFlow arrow and keep unconnected directions on every side', () => {
    const action={id:'a',metaClass:'uml:OpaqueAction'}, pin={id:'p',metaClass:'uml:InputPin',ownerId:'a'};
    const box={id:'a-view',diagramId:'d',modelElementId:'a',kind:'OpaqueAction',bounds:'100,100,100,60'};
    const flow={id:'flow',metaClass:'uml:ObjectFlow',sourceId:'p',targetId:'q'};
    const edge={id:'f-view',diagramId:'d',modelElementId:'flow',kind:'ObjectFlow',bounds:'88,120;20,120;'};
    const view={id:'p-view',diagramId:'d',modelElementId:'p',kind:'Pin',bounds:'88,114,12,12',style:{mdSourceLabels:'[]'}};
    const model={elements:[action,pin],relations:[flow],diagrams:[],views:[box,edge,view]};
    P.setModel(model);
    assert.doesNotMatch(P.shapeSvg(view),/data-pin-direction/);
    edge.diagramId='other';
    assert.match(P.shapeSvg(view),/data-pin-direction="in"/,'a flow in another diagram cannot suppress this pin');
    view.style.mdPinConnected='true';
    assert.doesNotMatch(P.shapeSvg(view),/data-pin-direction/);
    view.style.mdPinConnected='false';edge.diagramId='d';
    assert.match(P.shapeSvg(view),/data-pin-direction="in"/,'exact source view linkage overrides semantic fallback');
    view.style.mdPinEdge='0';
    assert.match(P.shapeSvg(view),/d="M94,114L94,126/,'source host edge takes precedence over inferred side');
});

test('value typed activity parameters show the source V badge with reserved text space', () => {
    const el={id:'p',metaClass:'uml:ActivityParameterNode'};
    P.setModel({elements:[el],relations:[],diagrams:[],views:[]});
    const view={id:'p-view',modelElementId:'p',kind:'ObjectNode',bounds:'8,140,122,36',style:{mdObjectTypeName:'Arbitrary quantity',mdObjectTypeStereotypes:'["ValueType"]'}};
    const svg=P.shapeSvg(view);
    assert.match(svg,/data-value-type-icon="true" transform="translate\(108,145\)"/);
    assert.match(svg,/x="59"/);
    view.style.mdDisplayProperties='{"SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE":"DO_NOT_DISPLAY"}';
    assert.doesNotMatch(P.shapeSvg(view),/data-value-type-icon|«valueType»/);
    view.style.mdDisplayProperties='{"STEREOTYPES_DISPLAY_MODE":"STEREOTYPE_DISPLAY_MODE_TEXT"}';
    assert.doesNotMatch(P.shapeSvg(view),/data-value-type-icon/);
    assert.match(P.shapeSvg(view),/«valueType»/);
    view.style.mdDisplayProperties='{"STEREOTYPES_DISPLAY_MODE":"STEREOTYPE_DISPLAY_MODE_ICON"}';
    assert.match(P.shapeSvg(view),/data-value-type-icon/);
    assert.doesNotMatch(P.shapeSvg(view),/«valueType»/);
    delete view.style.mdDisplayProperties;view.style.mdObjectTypeStereotypes='["Block"]';
    assert.doesNotMatch(P.shapeSvg(view),/data-value-type-icon/);
});

test('composite swimlane title stays above its nested headers and source cells reach the bottom', () => {
    const parent={id:'parent',metaClass:'uml:ActivityPartition',name:'Assembly'};
    const child={id:'child',metaClass:'uml:ActivityPartition',ownerId:'parent',name:'Unit'};
    const v={id:'parent-view',diagramId:'d',modelElementId:'parent',kind:'SwimlaneHeader',bounds:'100,20,200,72',style:{mdSwimlaneCells:'["100,92,200,180"]'}};
    const c={id:'child-view',diagramId:'d',modelElementId:'child',kind:'SwimlaneHeader',bounds:'100,56,100,36',style:{}};
    P.setModel({elements:[parent,child],relations:[],diagrams:[],views:[v,c]});
    const svg=P.shapeSvg(v);
    assert.match(svg,/d="M100,92v180 M300,92v180"/);
    assert.match(svg,/stroke="#000000" stroke-width="2"/);
    const titleY=Number(svg.match(/<text[^>]* y="([\d.]+)"[^>]*>Assembly/)[1]);
    assert.ok(titleY<56,'parent title must stay in the band above child headers');
    assert.equal(v.bounds,'100,20,200,72');
});

test('allocated swimlane name stays at the top of a tall peer header', () => {
    const el={id:'lane',metaClass:'uml:ActivityPartition',name:'Subsystem',stereotypes:['AllocateActivityPartition']};
    const v={id:'header',kind:'SwimlaneHeader',modelElementId:'lane',bounds:'10,20,156,72'};
    P.setModel({elements:[el],relations:[],diagrams:[],views:[v]});
    const nameY=svg=>Number(svg.match(/<text[^>]* y="([\d.]+)"[^>]*>Subsystem/)[1]);
    const tall=nameY(P.shapeSvg(v));
    v.bounds='10,20,156,36';assert.equal(nameY(P.shapeSvg(v)),tall);
    assert.ok(tall<56);
});

test('edge label panels use the relation fill, saved box and source shadow switch', () => {
    P.setModel({elements:[],relations:[],diagrams:[],views:[]});
    const v={id:'flow',kind:'ObjectFlow',bounds:'0,50;100,50;',style:{mdSourceLabels:JSON.stringify([
        {text:'stream',bounds:'40,30,30,12',kind:'TextBox'}
    ]),mdDisplayProperties:JSON.stringify({USE_FILL_COLOR:'true',FILL_COLOR:'-1',USE_SHADOW_FOR_SHAPES:'true'})}};
    const render=()=>P.edgeLabelGroup({v,pts:[{x:0,y:50},{x:100,y:50}],es:{pen:'#000000'}});
    const svg=render();
    assert.match(svg,/data-edge-label-background="true" x="40" y="30" width="30" height="12" fill="#ffffff"/);
    assert.match(svg,/data-edge-label-shadow="true" x="43" y="33" width="30" height="12"/);
    assert.ok(svg.indexOf('data-edge-label-background')<svg.indexOf('<text'));
    v.style.mdDisplayProperties='{"USE_FILL_COLOR":"true","FILL_COLOR":"#ffcc00","USE_SHADOW_FOR_SHAPES":"false"}';
    assert.match(render(),/fill="#ffcc00"/);assert.doesNotMatch(render(),/data-edge-label-shadow/);
    for(const value of ['{"USE_FILL_COLOR":"false","FILL_COLOR":"-1"}','{}']) {
        v.style.mdDisplayProperties=value;assert.doesNotMatch(render(),/data-edge-label-background|data-edge-label-shadow/);
        assert.match(render(),/>stream<\/text>/);
    }
    assert.equal(v.bounds,'0,50;100,50;');
});

test('source pin labels stay below opaque relation panels without removing their text', () => {
    const d={id:'d',name:'Flow',type:'Activity Diagram'};
    const m={elements:[],relations:[],diagrams:[d],views:[
        {id:'pin',diagramId:'d',kind:'Pin',bounds:'20,20,10,10',style:{mdSourceLabels:'[{"text":"pin text","bounds":"20,35,40,12"}]'}},
        {id:'edge',diagramId:'d',kind:'ObjectFlow',bounds:'30,25;130,25;',style:{mdDisplayProperties:'{"USE_FILL_COLOR":"true","FILL_COLOR":"-1"}',mdSourceLabels:'[{"text":"flow text","bounds":"20,35,40,12"}]'}}
    ]};
    P.setModel(m);const before=JSON.stringify(m), svg=P.buildDiagramSvg(d);
    assert.ok(svg.indexOf('data-label-for="pin"')<svg.indexOf('data-edge-label-background'));
    assert.match(svg,/>pin text<\/text>/);assert.match(svg,/>flow text<\/text>/);
    assert.equal(JSON.stringify(m),before);
});

test('frame tabs show state machine and internal block context with source visibility', () => {
    for(const [type,meta,prefix,label] of [['State Machine Diagram','uml:StateMachine','stm','State Machine'],['Internal Block Diagram','uml:Class','ibd','Block']]) {
        const d={id:'d',name:'Detail',type,ownerId:'owner'};
        const frame={id:'f',diagramId:'d',kind:'DiagramFrame',modelElementId:'d',bounds:'5,5,700,300',style:{}};
        const m={elements:[{id:'owner',name:'System',metaClass:meta}],relations:[],diagrams:[d],views:[frame]};
        P.setModel(m);const before=JSON.stringify(m),svg=P.buildDiagramSvg(d);
        assert.ok(svg.replace(/<[^>]*>/g,'').includes(prefix+' ['+label+'] System [ Detail ]'));
        assert.ok(svg.includes('<tspan font-weight="bold">'+prefix+'</tspan>'));
        assert.match(svg,/data-diagram-tab="true" d="M5,5H[\d.]+V17L[\d.]+,23H5Z/);
        assert.match(svg,/<rect x="5" y="5" width="700" height="300"/);
        assert.equal(JSON.stringify(m),before);
        frame.style.mdDisplayProperties='{"SHOW_CONTEXT_TYPE":"false","SHOW_CONTEXT_NAME":"false","SHOW_DIAGRAM_TYPE":"false"}';
        P.setModel({...m});assert.match(P.buildDiagramSvg(d),/>\[ Detail \]<\/text>/);
        assert.doesNotMatch(P.buildDiagramSvg(d),/<tspan font-weight="bold">/);
        frame.style.mdDisplayProperties='{"SHOW_DIAGRAM_NAME":"false"}';
        P.setModel({...m});assert.doesNotMatch(P.buildDiagramSvg(d),/Detail/);
    }
});

test('object nodes display their type stereotype and states with the original rectangle', () => {
    const model={elements:[{id:'object',metaClass:'uml:CentralBufferNode',name:'cold',attributes:{type:'fluid'}},
        {id:'fluid',metaClass:'uml:Class',name:'Fluid',stereotypes:['Block']}],relations:[],diagrams:[],views:[]};
    P.setModel(model);const before=JSON.stringify(model);
    const view={id:'object-view',kind:'ObjectNode',modelElementId:'object',bounds:'10,20,140,55',style:{mdObjectStates:'["Liquid"]'}};
    const svg=P.shapeSvg(view);
    for(const text of ['«block»','cold : Fluid','[Liquid]'])assert.ok(svg.includes(text));
    assert.match(svg,/<rect x="10" y="20" width="140" height="55"/);
    view.style.mdDisplayProperties='{"SHOW_OBJECT_CLASS":"false","SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE":"DO_NOT_DISPLAY"}';
    assert.doesNotMatch(P.shapeSvg(view),/«block»| : Fluid/);
    assert.equal(JSON.stringify(model),before);
});

test('source operation rows fit compact classifiers and source metaclass controls pseudostate glyphs', () => {
    const model={elements:[{id:'classifier',metaClass:'uml:Class',name:'Tire',stereotypes:['Block'],childrenIds:['part','op']},
        {id:'part',metaClass:'uml:Property',name:'bead',attributes:{type:'kind'}},{id:'kind',metaClass:'uml:Class',name:'TireBead'},
        {id:'op',metaClass:'uml:Operation',name:'mountTire'}],relations:[],diagrams:[],views:[]};
    P.setModel(model);
    const box={id:'classifier-view',kind:'Class',modelElementId:'classifier',bounds:'245,314,102,66',style:{}};
    const svg=P.shapeSvg(box);
    assert.match(svg,/>mountTire\(\)<\/text>/);
    assert.doesNotMatch(svg,/>operations<\/text>/);
    P.setModel({elements:[{id:'pseudo',metaClass:'uml:Pseudostate'}],relations:[],diagrams:[],views:[]});
    const finalState=P.shapeSvg({id:'final-view',kind:'PseudoState',modelElementId:'pseudo',bounds:'10,10,18,18',style:{mdSourceMetaClass:'uml:FinalState'}});
    assert.match(finalState,/<circle/);
    assert.match(finalState,/r="5" fill="#000000"/);
});

test('flow connector letters come only from their own source text or label', () => {
    P.setModel({elements:[{id:'action',metaClass:'uml:CallBehaviorAction',name:'unrelated'}],relations:[],diagrams:[],views:[]});
    const view={id:'connector',kind:'FlowConnector',modelElementId:'action',bounds:'10,20,20,20',style:{mdSourceText:'B'}};
    assert.match(P.shapeSvg(view),/>B<\/text>/);assert.doesNotMatch(P.shapeSvg(view),/unrelated/);
    P.setModel({elements:[{id:'action',metaClass:'uml:CentralBufferNode',name:'recovered'}],relations:[],diagrams:[],views:[]});
    assert.match(P.shapeSvg(view),/<ellipse/);assert.doesNotMatch(P.shapeSvg(view),/<rect|recovered/);
    view.style.mdSourceText='';view.label='C';assert.doesNotMatch(P.shapeSvg(view),/<text/);delete view.label;
    delete view.style.mdSourceText;assert.doesNotMatch(P.shapeSvg(view),/<text/);
});

test('state actions and region names honor source visibility without moving the state', () => {
    P.setModel({elements:[{id:'state',metaClass:'uml:State',name:'Running'},{id:'region',metaClass:'uml:Region',name:'Hidden region'}],relations:[],diagrams:[],views:[]});
    const state={id:'sv',kind:'State',modelElementId:'state',bounds:'10,20,200,100',style:{mdStateActions:'["entry / start","do / run","exit / stop"]'}};
    const svg=P.shapeSvg(state);
    for(const text of ['entry / start','do / run','exit / stop'])assert.ok(svg.includes(text));
    assert.match(svg,/<rect x="10" y="20" width="200" height="100"/);
    state.style.mdDisplayProperties='{"SUPPRESS_STATE_ACTIONS":"true"}';assert.doesNotMatch(P.shapeSvg(state),/entry \/|do \/|exit \//);
    const region={id:'rv',kind:'Region',modelElementId:'region',bounds:'13,70,194,47',style:{mdStateRegion:'true',mdRegionShowName:'false',mdRegionSeparatorY:'68'}};
    const r=P.shapeSvg(region);assert.doesNotMatch(r,/<rect|Hidden region/);assert.match(r,/M13,68h194/);
    P.setModel({elements:[],relations:[],diagrams:[],views:[region]});
    assert.match(P.shapeSvg({...region,bounds:'43,110,194,47'}),/M43,108h194/,'saved separator follows temporary movement');
    assert.equal(region.bounds,'13,70,194,47');
});

test('saved edge label boxes wrap long text and preserve every word', () => {
    P.setModel({elements:[],relations:[],diagrams:[],views:[]});
    const text='when (temperature == 100 & latent heat of vaporization removed)';
    const v={id:'transition',bounds:'200,20;200,150;',style:{mdSourceLabels:JSON.stringify([{text,bounds:'210,70,170,48',kind:'TextBox'}])}};
    const svg=P.edgeLabelGroup({v,pts:[{x:200,y:20},{x:200,y:150}],es:{pen:'#000000'}});
    assert.ok((svg.match(/<text /g)||[]).length>1);
    assert.equal(svg.replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/\s/g,''),text.replace(/\s/g,''));
});

test('ItemFlow arrow follows explicit source direction through either rendered point order', () => {
    P.setModel({elements:[],relations:[],diagrams:[],views:[]});
    const v={id:'connector',kind:'Connector',bounds:'200,5;10,5;',style:{mdSourceLabels:'[]',mdItemFlowArrows:'[{"bounds":"80,-17,40,24","towardFirst":true}]'}};
    const points=[{x:10,y:5},{x:200,y:5}];
    const render=pts=>P.edgeLineSvg({v,pts,es:{pen:'#000000',dash:'',marker:'',tail:'',nonNavigableEnds:[],midArrow:false},jumps:[],tree:null,noteAnchor:false,paintTree:true});
    const right=render(points);assert.match(right,/data-item-flow-arrow="true" d="M109,5L102,8.5L102,1.5Z"/);
    assert.ok(right.indexOf('data-item-flow-arrow')>right.indexOf('data-edge-ink'), 'arrow paints above the connector stroke');
    assert.equal(render([...points].reverse()).match(/<path data-item-flow-arrow="true"[^>]+>/)[0],right.match(/<path data-item-flow-arrow="true"[^>]+>/)[0]);
    v.style.mdItemFlowArrows='[{"bounds":"80,-17,40,24","towardFirst":false}]';assert.match(render(points),/d="M101,5L108,1.5L108,8.5Z"/);
    v.style.mdItemFlowArrows='[{"towardFirst":true},{"towardFirst":false}]';
    assert.match(render(points),/d="M166,5L159,8.5L159,1.5Z/);assert.match(render(points),/d="M44,5L51,1.5L51,8.5Z/);
    delete v.style.mdItemFlowArrows;assert.doesNotMatch(render(points),/data-item-flow-arrow/);
});

test('allocation notes display explicit target metadata without using the flow name', () => {
    P.setModel({elements:[{id:'flow',name:'not the note body',metaClass:'uml:CentralBufferNode',stereotypes:['Continuous']}],relations:[],diagrams:[],views:[]});
    const view={id:'note',kind:'Note',modelElementId:'flow',bounds:'10,20,150,48',style:{mdPropertyCallout:'[{"id":"part","name":"pump","owner":"Plant","kind":"part"}]'}};
    const svg=P.shapeSvg(view);assert.match(svg,/>allocatedTo<\/text>/);assert.match(svg,/«part»Plant::pump/);assert.doesNotMatch(svg,/not the note body/);
});

test('query notes display their source heading even with no results and keep unnamed connectors unnamed', () => {
    P.setModel({elements:[{id:'c',name:'synthetic connector name',metaClass:'uml:Connector'}],relations:[],diagrams:[],views:[]});
    const view={id:'note',kind:'Note',modelElementId:'c',bounds:'0,0,240,60',style:{mdPropertyCalloutLabel:'allocatedFrom',mdPropertyCallout:'[]'}};
    assert.match(P.shapeSvg(view),/>allocatedFrom<\/text>/);
    view.style.mdPropertyCalloutLabel='allocatedTo';
    view.style.mdPropertyCallout='[{"id":"c","name":"","owner":"","kind":"connector"}]';
    const svg=P.shapeSvg(view);assert.match(svg,/«connector»/);assert.doesNotMatch(svg,/synthetic connector name/);
});

test('a source Note does not inherit the referenced classifier stereotype or name', () => {
    P.setModel({elements:[{id:'flow',name:'FS_TRSM',metaClass:'uml:Interface',stereotypes:['FlowSpecification']}],relations:[],diagrams:[],views:[]});
    const svg=P.shapeSvg({id:'note',kind:'Note',modelElementId:'flow',bounds:'0,0,240,80',style:{mdSourceText:'To be specified',mdSourceStereotypes:'["FlowSpecification"]'}});
    assert.match(svg,/To be specified/);assert.doesNotMatch(svg,/«flowSpecification»|FS_TRSM/);
});

test('source port labels render interface symbols and formatted text without HTML leakage', () => {
    const view={id:'port',kind:'Port',bounds:'100,100,15,15',style:{mdSourceLabels:JSON.stringify([
        {text:'<html><body><b>Power</b></body></html>',bounds:'130,50,40,29',interface:'provided'},
        {text:'Lamp',bounds:'130,140,40,29',interface:'required'}])}};
    const svg=P.mdSourcePinLabels(view);
    assert.match(svg,/data-port-interface="provided"/);assert.match(svg,/data-port-interface="required"/);
    assert.match(svg,/>Power<\/tspan>/);assert.doesNotMatch(svg,/&lt;html|&lt;body/);
});

test('plain comments preserve literal stereotypes and newlines without HTML parsing', () => {
    P.setModel({elements:[],relations:[],diagrams:[],views:[]});
    const view={id:'plain-note',kind:'Note',bounds:'10,20,280,100',style:{mdSourceText:'nodes <<block>> and <T>\nq < limit & rate > 0'}};
    const svg=P.shapeSvg(view);
    assert.match(svg,/nodes &lt;&lt;block&gt;&gt; and &lt;T&gt;/);
    assert.match(svg,/q &lt; limit &amp; rate &gt; 0/);
    assert.doesNotMatch(svg,/<block>|<T>/);
});

test('source border margin reserves only visible owned top ports and preserves geometry', () => {
    const diagram={id:'margin-diagram',name:'Generic parameter diagram',type:'Parametric Diagram'};
    const host={id:'host',diagramId:diagram.id,modelElementId:'property',kind:'Part',bounds:'100,100,200,100',
        style:{mdBorderPortIds:'["top","bottom","side","hidden"]',
            mdDisplayProperties:'{"BORDER_ELEMENT_MARGIN":"BORDER_ELEMENT_MARGIN_TOP"}'}};
    const port=(id,bounds,style={})=>({id,diagramId:diagram.id,kind:'Port',bounds,style});
    const model={elements:[{id:'property',name:'transfer',metaClass:'uml:Property',attributes:{type:'type'}},
        {id:'type',name:'Equation',metaClass:'uml:Class',stereotypes:['ConstraintBlock']}],relations:[],diagrams:[diagram],
        views:[host,port('top','180,100,12,12'),port('bottom','180,188,12,12'),port('side','100,140,12,12'),
            port('unrelated','230,100,20,20'),port('hidden','210,100,25,25',{mdVisible:'false'})]};
    const render=()=>{const input=JSON.parse(JSON.stringify(model));P.setModel(input);const svg=P.buildDiagramSvg(input.diagrams[0]);
        const start=svg.indexOf('data-vid="host"');return svg.slice(start,svg.indexOf('</g>',start));};
    const before=JSON.stringify(model);
    assert.match(render(),/y="124"[^>]*>«constraint»/);
    assert.equal(JSON.stringify(model),before);
    for(const margin of ['NONE','BOTTOM','LEFT_RIGHT']) {
        host.style.mdDisplayProperties=JSON.stringify({BORDER_ELEMENT_MARGIN:'BORDER_ELEMENT_MARGIN_'+margin});
        assert.match(render(),/y="112"[^>]*>«constraint»/);
    }
    host.style.mdDisplayProperties='{"BORDER_ELEMENT_MARGIN":"BORDER_ELEMENT_MARGIN_ALL"}';
    assert.match(render(),/y="124"[^>]*>«constraint»/);
    model.views=model.views.filter(v=>v.id!=='top');
    assert.match(render(),/y="112"[^>]*>«constraint»/);
    delete host.style.mdBorderPortIds;
    assert.match(render(),/y="112"[^>]*>«constraint»/);
});

test('parametric property views retain source-only external type names', () => {
    P.setModel({ elements: [{ id: 'p', metaClass: 'uml:Property', name: 'water temp', attributes: {} }], relations: [], diagrams: [], views: [] });
    const svg = P.shapeSvg({ id: 'v', modelElementId: 'p', kind: 'Part', bounds: '0,0,120,41', style: { mdSourceTypeName: '˚C' } });
    assert.match(svg, /water temp : ˚C/);
});

test('classifier compartments use exact source names for external ValueTypes', () => {
    P.setModel({ elements: [
        { id: 'b', metaClass: 'uml:Class', name: 'Model', stereotypes: ['Block'], childrenIds: ['p'], attributes: {} },
        { id: 'p', metaClass: 'uml:Property', name: 'water temp', ownerId: 'b', childrenIds: [], attributes: {} }
    ], relations: [], diagrams: [], views: [] });
    const svg = P.shapeSvg({ id: 'bv', modelElementId: 'b', kind: 'Class', bounds: '0,0,180,90', style: { mdExternalPropertyTypes: '{"p":"˚C"}' } });
    assert.match(svg, /water temp : ˚C/);
});

test('external typed parts show valueType without inventing a semantic type', () => {
    const model={elements:[{id:'p',metaClass:'uml:Property',name:'temperature',attributes:{}}],relations:[],diagrams:[],views:[]};
    const before=JSON.stringify(model);P.setModel(model);
    const v={id:'v',modelElementId:'p',kind:'Part',bounds:'0,0,120,41',style:{mdSourceTypeName:'˚C',mdPartTypeMetaClass:'DataType'}};
    assert.match(P.shapeSvg(v),/«valueType»/);
    v.style.mdDisplayProperties='{"SYSML_ELEMENT_TYPE":"false"}';
    assert.doesNotMatch(P.shapeSvg(v),/«valueType»/);
    assert.equal(JSON.stringify(model),before);
});

test('diagram grid follows source visibility and spacing without changing geometry', () => {
    P.setModel({elements:[],relations:[],diagrams:[],views:[]});
    const v={id:'frame',kind:'DiagramFrame',bounds:'5,5,300,200',style:{mdDisplayProperties:'{"SHOW_GRID":"true","GRID_SIZE":"7.0"}'}};
    assert.match(P.shapeSvg(v),/width="7" height="7" patternUnits="userSpaceOnUse"/);
    assert.match(P.shapeSvg(v),/data-source-grid="true"/);
    v.style.mdDisplayProperties='{"SHOW_GRID":"false"}';
    assert.doesNotMatch(P.shapeSvg(v),/data-source-grid/);
    assert.equal(v.bounds,'5,5,300,200');
});

test('note diagram badges require a real source hyperlink target', () => {
    P.setModel({elements:[{id:'note',metaClass:'uml:Comment'}],relations:[],diagrams:[{id:'target',name:'Target'}],views:[]});
    const v={id:'v',diagramId:'current',modelElementId:'note',kind:'Comment',bounds:'0,0,100,50',style:{mdNavigationDirection:'Next',mdHyperlinkDiagramId:'target'}};
    assert.match(P.shapeSvg(v),/data-navigation-arrow="Next"/);
    assert.doesNotMatch(P.shapeSvg(v),/data-diagram-link-badge/);
    v.style.mdNavigationDirection='';
    assert.match(P.shapeSvg(v),/data-diagram-link-badge="true"/);
    v.style.mdHyperlinkDiagramId='missing';
    assert.doesNotMatch(P.shapeSvg(v),/data-diagram-link-badge/);
});

test('navigation notes use filled directional arrows and keep their source bounds and target', () => {
    const model={elements:[{id:'note',metaClass:'uml:Comment'}],relations:[],diagrams:[{id:'target',name:'Target'}],views:[]};
    P.setModel(model);
    for (const direction of ['Next','Previous']) {
        const v={id:'v',diagramId:'current',modelElementId:'note',kind:'Comment',bounds:'30,50,100,50',style:{mdNavigationDirection:direction,mdHyperlinkDiagramId:'target'}};
        const before=JSON.stringify(v),svg=P.shapeSvg(v);
        assert.ok(svg.includes('data-navigation-arrow="'+direction+'"'));
        assert.match(svg,/fill="#a4ed27" stroke="#70bd37"/);
        assert.match(svg,/font-size="11"[^>]*>«(?:Next|Previous)»/);
        assert.match(svg,/data-diagram-id="target"/);
        assert.match(svg,/<polygon points="30,50 116,50 130,64 130,100 30,100"/);
        assert.equal(svg.includes('scale(-1,1)'),direction==='Previous');
        assert.equal(JSON.stringify(v),before);
    }
});

test('navigation notes retain HTML body, direction and hyperlink in the original rectangle', () => {
    P.setModel({elements:[],relations:[],diagrams:[{id:'target'}],views:[]});
    for (const direction of ['Next','Previous']) {
        const v={id:'nav',kind:'Note',bounds:'30,50,92,51',style:{mdNavigationDirection:direction,
            mdHyperlinkDiagramId:'target',mdSourceText:'<html><body><p>Figure B.32</p></body></html>'}};
        const before=JSON.stringify(v), svg=P.shapeSvg(v);
        assert.ok(svg.replace(/<[^>]*>/g,'').replace(/\s+/g,'').includes('FigureB.32'));
        assert.ok(svg.includes('«'+direction+'»'));
        assert.match(svg,/data-diagram-id="target"/);
        assert.doesNotMatch(svg,/&lt;html|&lt;p/);
        assert.equal(JSON.stringify(v),before);
    }
});

test('source-only images render at saved bounds, respect visibility and reject external content', () => {
    const d={id:'d',name:'Images'}, image={id:'image',kind:'ImageShape',bounds:'25,40,80,60',style:{mdImageData:'data:image/png;base64,iVBORw0KGgo='}};
    const frame={id:'frame',kind:'DiagramFrame',diagramId:'d',bounds:'0,0,200,200',style:{mdSourceImages:JSON.stringify([image,{...image,id:'hidden',style:{...image.style,mdVisible:'false'}}])}};
    const m={elements:[],relations:[],diagrams:[d],views:[frame]};
    P.setModel(m);const before=JSON.stringify(m), svg=P.buildDiagramSvg(d);
    assert.match(svg,/<image data-source-image="true" x="25" y="40" width="80" height="60" preserveAspectRatio="none" href="data:image\/png;base64,iVBORw0KGgo="/);
    assert.equal((svg.match(/data-source-image=/g)||[]).length,1);
    assert.doesNotMatch(svg,/data-vid="hidden"/);
    assert.equal(JSON.stringify(m),before);
    for(const data of ['https://example.test/image.png','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,AA==" onload="bad'])
        assert.equal(P.shapeSvg({...image,style:{mdImageData:data}}),'');
});

test('rectangle self transitions keep source loop route and label for each attachment side', () => {
    P.setModel({elements:[],relations:[],diagrams:[],views:[]});
    const expected=[[[10,60],[10,20],[40,20],[40,60]],[[10,20],[40,20],[40,60],[10,60]],
        [[40,20],[40,60],[10,60],[10,20]],[[40,60],[10,60],[10,20],[40,20]]];
    for(let side=0;side<4;side++) {
        const v={id:'loop',kind:'TransitionToSelf',bounds:'10,20,30,40',style:{mdSelfTransitionSide:String(side),
            mdSourceLabels:'[{"text":"at (dt s)","bounds":"0,2,50,12","kind":"TextBox"}]'}};
        const before=JSON.stringify(v), edge=P.edgeOf(v,new Map());
        assert.deepEqual(JSON.parse(JSON.stringify(edge.pts.map(p=>[p.x,p.y]))),expected[side]);
        assert.equal(edge.es.marker,'mdArrowOpen');
        assert.match(P.edgeLabelGroup(edge),/at \(dt s\)/);
        assert.equal(JSON.stringify(v),before);
    }
    assert.equal(P.edgeOf({id:'missing',kind:'TransitionToSelf',bounds:'10,20,30,40'},new Map()),null);
});

test('relation labels default to black and honor an explicit source text color', () => {
    const p={v:{id:'edge',style:{}},pts:[{x:0,y:0},{x:100,y:0}],stereo:'equal'};
    assert.match(P.edgeLabelGroup(p),/fill="#000000"[^>]*>«equal»/);
    p.v.style={mdDisplayProperties:'{"TEXT_COLOR":"-65536"}',mdSourceLabels:'[{"text":"«equal»","bounds":"0,0,40,15","kind":"TextBox"}]'};
    assert.match(P.edgeLabelGroup(p),/fill="#ff0000"[^>]*>«equal»/);
});

test('parametric diagram recognition does not replace original geometry', () => {
    const diagram = { id: 'd', name: 'compsition of equations', type: 'SysML Parametric Diagram' };
    const view = { id: 'v', diagramId: 'd', modelElementId: 'p', kind: 'Part', bounds: '70,133,98,41' };
    P.setModel({ elements: [{ id: 'p', metaClass: 'uml:Property', name: 'water temp', attributes: {} }], relations: [], diagrams: [diagram], views: [view] });
    const svg = P.buildDiagramSvg(diagram);
    assert.match(svg, /water temp/);
    assert.equal(view.bounds, '70,133,98,41');
});


test('block part titles do not inherit classifier keywords and stay above nested values', () => {
    const diagram={id:'d',name:'parameter',type:'Parametric Diagram'};
    const views=[{id:'outer',diagramId:'d',modelElementId:'p',kind:'Part',bounds:'0,0,220,140',style:{}},
        {id:'inner',diagramId:'d',modelElementId:'value',kind:'Part',bounds:'15,50,180,41',style:{}}];
    const model={elements:[{id:'p',metaClass:'uml:Property',name:'main2',attributes:{type:'block',aggregation:'composite'}},
        {id:'block',metaClass:'uml:Class',name:'H2O',stereotypes:['Block']},
        {id:'value',metaClass:'uml:Property',name:'mass flow rate',attributes:{type:'unit',aggregation:'composite'}},
        {id:'unit',metaClass:'uml:DataType',name:'gm/sec',stereotypes:['ValueType']}],relations:[],diagrams:[diagram],views};
    const before=JSON.stringify(model);P.setModel(model);
    const svg=P.buildDiagramSvg(diagram);
    assert.doesNotMatch(svg,/«block»/);assert.match(svg,/«valueType»/);
    assert.match(svg,/y="13"[^>]*>main2 : H2O/);
    assert.match(svg,/y1="18"/,'single-row Part header uses natural height above the saved child');
    assert.equal(JSON.stringify(model),before);
});

test('constraint properties wrap complete titles and show source formula with local visibility', () => {
    P.setModel({elements:[{id:'p',metaClass:'uml:Property',name:'condensing',attributes:{type:'t'}},
        {id:'t',metaClass:'uml:Class',name:'Phase Change Heat Xfer Equation',stereotypes:['ConstraintBlock']}],relations:[],diagrams:[],views:[]});
    const v={id:'v',modelElementId:'p',kind:'Part',bounds:'0,0,196,91',style:{mdPartConstraintRows:'["{q rate=m rate*l heat}"]'}};
    const svg=P.shapeSvg(v);
    assert.match(svg,/«constraint»/);assert.match(svg,/{q rate=m rate\*l heat}/);
    assert.doesNotMatch(svg,/…/);assert.match(svg,/rx="5"/);
    v.style.mdDisplayProperties='{"SHOW_CONSTRAINTS":"false","STEREOTYPES_DISPLAY_MODE":"STEREOTYPE_DISPLAY_MODE_ICON"}';
    assert.doesNotMatch(P.shapeSvg(v),/«constraint»|q rate=m rate/);
});

test('Connector notation never infers arrows from a conflicting semantic label', () => {
    for(const semantic of ['Dependency','ControlFlow','Generalization']){
        const edge=P.edgeStyle(semantic,'Connector',{});
        assert.equal(edge.marker,'',semantic);
        assert.equal(edge.tail,'',semantic);
        assert.equal(edge.midArrow,false,semantic);
    }
});


test('real Distiller parameter diagram: all connectors, container headers and constraint formulas',
    {skip:!process.env.DISTILLER_PRESENTATION_FIXTURE}, () => {
    const model=JSON.parse(fs.readFileSync(process.env.DISTILLER_PRESENTATION_FIXTURE,'utf8'));
    const diagram=model.diagrams.find(d=>d.name==='compsition of equations');
    assert.ok(diagram);
    const before=JSON.stringify(model);P.setModel(model);
    const svg=P.buildDiagramSvg(diagram);
    const views=model.views.filter(v=>v.diagramId===diagram.id);
    const edges=views.filter(v=>v.kind==='Connector');
    assert.equal(edges.length,12,'covers every source Connector view in this diagram');
    const extraArrowViews=new Set([
        '_14_0_1_32d0110_1205615352705_564575_11577',
        '_14_0_1_32d0110_1205615396986_980227_11624'
    ]);
    assert.deepEqual(new Set(edges.filter(view=>extraArrowViews.has(view.id)).map(view=>view.id)),extraArrowViews,
        'the two vertical self-connectors highlighted in the source screenshot remain in the regression');
    for(const view of edges){
        const start=svg.indexOf('data-vid="'+view.id+'"');
        assert.ok(start>=0,view.id);
        const group=svg.slice(start,svg.indexOf('</g>',start));
        assert.doesNotMatch(group,/marker-end=|marker-start=|rotate\(/,view.id);
        const edge=P.edgeOf(view,[]);
        assert.ok(edge,view.id);
        assert.equal(edge.es.marker,'',view.id+' has no source arrowhead');
        assert.equal(edge.es.tail,'',view.id+' has no source tail marker');
        assert.equal(edge.es.midArrow,false,view.id+' has no inferred midpoint arrow');
    }
    for(const name of ['main1 : H2O','main2 : H2O','main3 : H2O','main4 : H2O','q1 : Heat'])
        assert.ok(svg.includes(name),name);
    assert.equal((svg.match(/«constraint»/g)||[]).length,3);
    assert.equal((svg.match(/«valueType»/g)||[]).length,9);
    assert.equal((svg.match(/q rate=m rate\*l heat/g)||[]).length,2);
    assert.match(svg,/q rate=\(th-tc\)\*m rate\/s heat/);
    assert.doesNotMatch(svg,/condensing[^<]*…/);
    assert.equal(JSON.stringify(model),before);
});


test('ValueType tags honor the source hidden-tag list and keep constraints inline', () => {
    const element={id:'value',metaClass:'uml:DataType',name:'flow',stereotypes:['ValueType'],childrenIds:[]};
    P.setModel({elements:[element],relations:[],diagrams:[],views:[]});
    const v={id:'v',modelElementId:'value',kind:'DataType',bounds:'0,0,200,90',style:{
        mdHiddenTagIds:'["quantity"]',
        mdValueTypeTags:JSON.stringify([{name:'unit',value:'grams per second',propertyId:'unit'},
            {name:'quantityKind',value:'mass flow',propertyId:'quantity'}]),
        mdConstraintRows:'["{0<=n<=1}"]'}};
    const svg=P.shapeSvg(v);
    assert.match(svg,/unit = /);assert.match(svg,/grams per second/);
    assert.match(svg,/data-unit-icon/);assert.doesNotMatch(svg,/mass flow|>constraints</);
    assert.match(svg,/{0&lt;=n&lt;=1}/);
    v.style.mdHiddenTagIds='["unit","quantity"]';
    v.style.mdDisplayProperties='{"SHOW_CONSTRAINTS":"false","USE_FILL_COLOR":"false"}';
    const hidden=P.shapeSvg(v);assert.doesNotMatch(hidden,/unit =|0&lt;/);
    assert.match(hidden,/fill="none"/);
});

test('external ValueType stereotypes require explicit source evidence and respect hiding', () => {
    P.setModel({elements:[],relations:[],diagrams:[],views:[]});
    const v={id:'external',modelElementId:'legacy-token',kind:'DataType',bounds:'0,0,160,87',style:{mdReferenceName:'Temperature',mdSourceStereotypes:'["ValueType"]'}};
    assert.match(P.shapeSvg(v),/«valueType»/);
    delete v.style.mdSourceStereotypes;assert.doesNotMatch(P.shapeSvg(v),/«valueType»/);
    v.style.mdSourceStereotypes='["ValueType"]';v.style.mdDisplayProperties='{"STEREOTYPES_DISPLAY_MODE":"STEREOTYPE_DISPLAY_MODE_DO_NOT_DISPLAY_STEREOTYPES"}';
    assert.doesNotMatch(P.shapeSvg(v),/«valueType»/);
});

test('mouse selection isolates a view even when two views share a legacy semantic token', () => {
    const views=['a','b'].map((id,i)=>({id,modelElementId:'same',diagramId:'d',kind:'DataType',bounds:String(i*200)+',0,160,87'}));
    P.setModel({elements:[],relations:[],diagrams:[{id:'d'}],views});
    const create=()=>({children:[],setAttribute(){},appendChild(n){this.children.push(n);}});
    const groups=views.map(v=>({children:[{localName:'rect',hasAttribute:()=>false,getBBox:()=>({x:0,y:0,width:160,height:87})}],
        getAttribute:k=>({'data-eid':'same','data-vid':v.id,'data-kind':'element'}[k]||null),appendChild(n){this.mark=n;}}));
    const doc=context.document,oldQuery=doc.querySelector,oldCreate=doc.createElementNS;
    doc.querySelector=()=>({querySelectorAll:q=>q==='.diagram-status-mark'?[]:groups});
    doc.createElementNS=create;
    try {
        for (const id of ['a','b']) {
            groups.forEach(g=>delete g.mark);P.setSelection({kind:'element',id:'same',viewId:id});P.refreshDiagramMarks();
            assert.deepEqual(groups.filter(g=>g.mark).map(g=>g.getAttribute('data-vid')),[id]);
        }
    } finally { doc.querySelector=oldQuery;doc.createElementNS=oldCreate;P.setSelection(null); }
});

test('real Distiller ValueType diagram retains units, explicit external stereotypes and source frame',
    {skip:!process.env.DISTILLER_PRESENTATION_FIXTURE}, () => {
    const model=JSON.parse(fs.readFileSync(process.env.DISTILLER_PRESENTATION_FIXTURE,'utf8'));
    const diagram=model.diagrams.find(d=>d.name==='value types for distiller');assert.ok(diagram);
    P.setModel(model);const before=JSON.stringify(model),svg=P.buildDiagramSvg(diagram);
    for(const unit of ['grams per second','calories per second','calories per gram degree celsius','calories per gram'])assert.ok(svg.includes(unit),unit);
    const views=model.views.filter(v=>v.diagramId===diagram.id);
    for(const name of ['˚C','Pa','Real']){
        const v=views.find(v=>(v.style||{}).mdReferenceName===name);assert.ok(v,name);
        assert.match(P.shapeSvg(v),/«valueType»/,name);
    }
    assert.match(svg.replace(/<[^>]*>/g,''),/bdd \[Package\] Value Types/);
    assert.match(svg,/data-source-grid/);assert.equal((svg.match(/data-unit-icon/g)||[]).length,4);
    assert.doesNotMatch(svg,/>constraints</);assert.equal(JSON.stringify(model),before);
});


test('external view property panels use the source identity rather than the shared legacy token', () => {
    const views=['a','b'].map((id,i)=>({id,modelElementId:'same',modelElementScope:'external',kind:'DataType',
        style:{mdReferenceName:i?'Pressure':'Temperature',mdReferenceHref:'lib#'+id}}));
    P.setModel({elements:[],relations:[],diagrams:[],views});
    const panel={innerHTML:''},oldQuery=context.document.querySelector;
    context.document.querySelector=key=>key==='#rtab-props'?panel:null;
    try {
        P.renderProps('element','a');assert.match(panel.innerHTML,/Temperature/);assert.match(panel.innerHTML,/lib#a/);assert.doesNotMatch(panel.innerHTML,/Pressure/);
        P.renderProps('element','b');assert.match(panel.innerHTML,/Pressure/);assert.match(panel.innerHTML,/lib#b/);assert.doesNotMatch(panel.innerHTML,/Temperature/);
    } finally {context.document.querySelector=oldQuery;}
});


test('source-only Notes render with source coordinates, visibility and no duplicate views', () => {
    const diagram={id:'notes',name:'Notes',type:'Class Diagram',ownerId:'pkg'};
    const note={id:'free-note',kind:'Note',bounds:'220,170,128,95',style:{mdSourceText:'ALT SELECT - select all'}};
    const hidden={id:'hidden-note',kind:'Note',bounds:'0,0,100,100',style:{mdSourceText:'HIDDEN BODY',mdVisible:'false'}};
    const frame={id:'frame',kind:'DiagramFrame',diagramId:'notes',modelElementId:'notes',bounds:'5,5,588,835',style:{mdSourceNotes:JSON.stringify([note,hidden])}};
    const model={elements:[{id:'pkg',name:'Example',metaClass:'uml:Package'}],relations:[],diagrams:[diagram],views:[frame]};
    const before=JSON.stringify(model);P.setModel(model);
    let svg=P.buildDiagramSvg(diagram);
    const plain=svg=>svg.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
    assert.match(plain(svg),/ALT SELECT - select all/);assert.match(svg,/220,170/);
    assert.doesNotMatch(svg,/HIDDEN BODY/);assert.match(svg.replace(/<[^>]+>/g,''),/package Example \[ Notes \]/);
    assert.equal(JSON.stringify(model),before);
    model.views.push({...note,diagramId:'notes'});P.setModel({...model});
    svg=P.buildDiagramSvg(diagram);assert.equal((plain(svg).match(/ALT SELECT - select all/g)||[]).length,1);
});

test('Comment source body preserves Problem stereotype and respects source text/icon modes', () => {
    P.setModel({elements:[{id:'comment',metaClass:'uml:Comment',stereotypes:['Problem']}],relations:[],diagrams:[],views:[]});
    const v={id:'v',kind:'Comment',modelElementId:'comment',bounds:'0,0,200,100',style:{mdSourceText:'Original body',mdDisplayProperties:'{"STEREOTYPES_DISPLAY_MODE":"STEREOTYPE_DISPLAY_MODE_TEXT_AND_ICON"}'}};
    let svg=P.shapeSvg(v);assert.match(svg,/«problem»/);assert.match(svg,/data-comment-stereotype-icon/);assert.match(svg,/Original body/);
    v.style.mdDisplayProperties='{"STEREOTYPES_DISPLAY_MODE":"STEREOTYPE_DISPLAY_MODE_DO_NOT_DISPLAY_STEREOTYPES"}';
    svg=P.shapeSvg(v);assert.doesNotMatch(svg,/«problem»|data-comment-stereotype-icon/);assert.match(svg,/Original body/);
});


test('real Tips diagram retains both source Notes and six Problem headers',
    {skip:!process.env.DISTILLER_PRESENTATION_FIXTURE}, () => {
    const model=JSON.parse(fs.readFileSync(process.env.DISTILLER_PRESENTATION_FIXTURE,'utf8'));
    const diagram=model.diagrams.find(d=>d.name==='Tips & Techniques');
    const before=JSON.stringify(model);P.setModel(model);const svg=P.buildDiagramSvg(diagram);
    assert.match(svg,/ALT SELECT/);assert.match(svg,/12\/16\/07 issues for Alan/);assert.match(svg,/&lt;&lt;block&gt;&gt;/);
    assert.equal((svg.match(/data-comment-stereotype-icon=/g)||[]).length,6);
    assert.equal((svg.match(/«problem»/g)||[]).length,6);
    assert.equal((svg.match(/data-vid=/g)||[]).length,9);
    assert.match(svg,/package Distiller/);assert.equal(JSON.stringify(model),before);
});


test('diagram references honor overview and name settings without changing bounds', () => {
    const diagram={id:'index',name:'Directory',metaClass:'uml:Diagram'};
    const target={id:'target',name:'Activity name',type:'Activity Diagram',metaClass:'uml:Diagram'};
    const v={id:'ref',kind:'DiagramShape',diagramId:'index',modelElementId:'target',bounds:'100,100,150,46',style:{mdDisplayProperties:'{"SHOW_DIAGRAM_OVERVIEW_CONTENT":"false"}'}};
    const m={elements:[],relations:[],diagrams:[diagram,target],views:[v]};P.setModel(m);
    let svg=P.buildDiagramSvg(diagram);assert.match(svg,/data-diagram-reference-icon/);assert.match(svg,/font-size="11"[^>]*font-weight="bold"[^>]*>Activity name/);
    assert.doesNotMatch(svg,/clip-path=/);assert.match(svg,/data-diagram-id="target"/);assert.equal(v.bounds,'100,100,150,46');
    v.style.mdDisplayProperties='{"SHOW_DIAGRAM_OVERVIEW_CONTENT":"false","SHOW_DIAGRAM_NAME":"false"}';P.setModel({...m});
    svg=P.buildDiagramSvg(diagram);assert.doesNotMatch(svg,/>Activity name<\/text>/);
    delete v.style.mdDisplayProperties;P.setModel({...m});assert.match(P.buildDiagramSvg(diagram),/data-diagram-reference-icon/);
    v.style.mdDisplayProperties='{"SHOW_DIAGRAM_OVERVIEW_CONTENT":"true"}';P.setModel({...m});
    assert.doesNotMatch(P.buildDiagramSvg(diagram),/data-diagram-reference-icon/);
});


test('real content Index uses all 28 source icon references instead of thumbnails',
    {skip:!process.env.DISTILLER_PRESENTATION_FIXTURE}, () => {
    const m=JSON.parse(fs.readFileSync(process.env.DISTILLER_PRESENTATION_FIXTURE,'utf8'));
    const d=m.diagrams.find(d=>d.qualifiedName==='Distiller_Example::Index');P.setModel(m);
    const views=m.views.filter(v=>v.diagramId===d.id&&v.kind==='DiagramShape');
    assert.equal(views.length,28);
    const before=JSON.stringify(m);const svg=P.buildDiagramSvg(d);
    assert.equal((svg.match(/data-diagram-reference-icon=/g)||[]).length,28);
    for(const v of views)assert.ok(svg.includes('data-diagram-id="'+v.modelElementId+'"'));
    assert.doesNotMatch(svg,/clip-path=/);assert.equal(JSON.stringify(m),before);
});

test('inout flow-port uses a clear opposing-arrow glyph', () => {
    const port={style:{mdFlowPortDirection:'inout',mdFlowPortDirectionVisible:'true',mdDisplayProperties:'{"SHOW_PORT_DIRECTION":"true"}',mdPortFrameBounds:'0,0,100,100'}};
    const svg=P.mdFlowPortDirectionSvg(port,10,0,15,15);
    assert.equal((svg.match(/<path /g)||[]).length,1);
    assert.match(svg,/data-flow-port-direction="inout"/);
    // Native SysML bidirectional ports have two open V heads, with separate short shafts.
    assert.doesNotMatch(svg,/Z/);
    assert.match(svg,/fill="none"/);
    assert.match(svg,/M15,6L17,2L19,6M19,9L17,13L15,9/);
});

test('flow-port glyph requires source qualification, with safe legacy SysML fallback', () => {
    const element={id:'arbitrary-port',metaClass:'uml:Port',stereotypes:[]};
    const port={modelElementId:element.id,style:{mdFlowPortDirection:'in',mdPortFrameBounds:'0,0,100,100',mdDisplayProperties:'{"SHOW_PORT_DIRECTION":"true"}'}};
    const model={elements:[element],relations:[],views:[],diagrams:[]};P.setModel(model);
    assert.equal(P.mdFlowPortDirectionSvg(port,0,10,15,15),'','unqualified old direction text must not create ink');
    element.stereotypes=['FlowPort'];P.setModel({...model});
    assert.match(P.mdFlowPortDirectionSvg(port,0,10,15,15),/data-flow-port-direction="in"/,'legacy SysML stays visible');
    port.style.mdFlowPortDirectionVisible='false';
    assert.equal(P.mdFlowPortDirectionSvg(port,0,10,15,15),'','source qualification overrides legacy name');
    element.stereotypes=[];P.setModel({...model});port.style.mdFlowPortDirectionVisible='true';
    for (const direction of ['in','out','inout']) for (const [x,y] of [[0,30],[90,30],[30,0],[30,90]]) {
        port.style.mdFlowPortDirection=direction;
        assert.match(P.mdFlowPortDirectionSvg(port,x,y,15,15),new RegExp('data-flow-port-direction="'+direction+'"'));
    }
    port.style.mdDisplayProperties='{"SHOW_PORT_DIRECTION":"false"}';
    assert.equal(P.mdFlowPortDirectionSvg(port,0,10,15,15),'','explicit visibility switch still wins');
    port.style.mdDisplayProperties='{}';port.style.mdFlowPortDirection='unknown';
    assert.equal(P.mdFlowPortDirectionSvg(port,0,10,15,15),'');
});
