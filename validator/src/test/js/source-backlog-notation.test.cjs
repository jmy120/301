const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'../../main/resources/static/js');
let app = fs.readFileSync(path.join(root,'app.js'),'utf8');
app = app.slice(0,app.lastIndexOf('if (document.readyState === "loading")')) +
    'globalThis.P={shapeSvg,nestedShapeSvg,edgeStyle,diagramViews,mdCompartments,buildDiagramSvg,setModel:m=>{currentModel=m;}};})();';
const stub = () => ({style:{},dataset:{},children:[],classList:{add(){},remove(){},contains(){return false;}},
    addEventListener(){},insertAdjacentHTML(){},querySelector(){return null;},querySelectorAll(){return [];},setAttribute(){}});
const storage={getItem(){return null;},setItem(){}};
const c={console,document:{body:stub(),documentElement:stub(),getElementById(){return null;},addEventListener(){},
    querySelector(){return null;},querySelectorAll(){return [];},createElement:stub},localStorage:storage,sessionStorage:storage,
    navigator:{language:'zh-CN'},location:{pathname:'/index.html'},setTimeout,clearTimeout,setInterval,clearInterval};
c.window=c;c.globalThis=c;vm.createContext(c);
for(const f of ['common.js','diagram-layout.js']) vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),c);
vm.runInContext(app,c);
const P=c.P;
const textOf=s=>s.replace(/<[^>]*>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
const element={id:'e',name:'Widget',metaClass:'uml:Class',childrenIds:[]};
const view=(style={})=>({id:'v',diagramId:'d',modelElementId:'e',kind:'Class',bounds:'10,20,310,180',style});

test('plain note blank lines take part in the same height budget as painted body rows and tags',()=>{
    P.setModel({elements:[{...element,metaClass:'uml:Comment'}],relations:[],diagrams:[],views:[]});
    const body='Alpha\n\nBeta\n\nGamma\n\nDelta';
    const v={...view({mdSourceText:body,mdCommentTags:'[{"name":"owner","value":"Team","kind":"reference"}]'}),kind:'Note',bounds:'10,20,150,75'};
    const svg=P.shapeSvg(v),rows=[...svg.matchAll(/<text x="[^"]+" y="([^"]+)" (?:text-anchor="[^"]+" )?font-size="([^"]+)"[^>]*>(.*?)<\/text>/g)];
    assert.equal(rows.length,8);assert.equal(rows.filter(r=>!textOf(r[3]).trim()).length,3);
    for(const row of rows)assert.ok(Number(row[1])+Number(row[2])*.25<=91,'body descent must stay above note bottom padding');
    for(const word of ['Alpha','Beta','Gamma','Delta','owner = Team'])assert.ok(textOf(svg).includes(word));
    assert.ok(Number(rows[0][2])<11);
});

test('allocated partitions resolve represented elements through the shared display-name function',()=>{
    const represented={id:'resource',metaClass:'uml:Class',name:'Arbitrary Resource'};
    const partition={id:'lane',metaClass:'uml:ActivityPartition',stereotypes:['AllocateActivityPartition'],attributes:{represents:'resource'}};
    P.setModel({elements:[represented,partition],relations:[],diagrams:[],views:[]});
    const v={...view(),kind:'SwimlaneHeader',modelElementId:'lane',bounds:'10,20,200,36'};
    const text=textOf(P.shapeSvg(v));
    assert.ok(text.includes('«allocate»')); assert.ok(text.includes('Arbitrary Resource'));
    assert.ok(!text.includes('««'));
    v.style={mdDisplayProperties:'{"SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE":"DO_NOT_DISPLAY"}'};
    assert.ok(!textOf(P.shapeSvg(v)).includes('«allocate»'));
});

test('interaction uses draw ref and the referred interaction without substituting an owner name',()=>{
    const interaction={id:'timeline',metaClass:'uml:Interaction',name:'Custom Timeline'};
    const use={id:'use',metaClass:'uml:InteractionUse',attributes:{refersTo:'timeline'}};
    P.setModel({elements:[interaction,use],relations:[],diagrams:[],views:[]});
    const v={...view(),kind:'InteractionUse',modelElementId:'use'};
    const text=textOf(P.shapeSvg(v)); assert.ok(text.includes('ref')); assert.ok(text.includes('Custom Timeline'));
    use.attributes.refersTo='missing';
    assert.ok(!textOf(P.shapeSvg(v)).includes('Custom Timeline'));
});

test('default action wrapping retains a full arbitrary behavior name in a narrow source rectangle',()=>{
    const action={id:'e',metaClass:'uml:CallBehaviorAction',attributes:{},name:'Keep Complete Behavior Words'};
    P.setModel({elements:[action],relations:[],diagrams:[],views:[]});
    const svg=P.shapeSvg({...view(),kind:'CallBehaviorAction',bounds:'10,20,100,50'});
    assert.ok(textOf(svg).replace(/\s/g,'').includes(action.name.replace(/\s/g,'')));
    assert.ok(!textOf(svg).includes('…'));
});

test('diagram overview fallbacks retain wrapped long names and escape markup',()=>{
    const diagram={id:'target',metaClass:'uml:Diagram',name:'Arbitrary <long> reference & title',type:'Block Definition Diagram'};
    P.setModel({elements:[],relations:[],diagrams:[diagram],views:[]});
    const v={...view({mdDisplayProperties:'{"WRAP_WORDS":"true"}'}),modelElementId:'target',kind:'DiagramShape',bounds:'10,20,100,57'};
    const svg=P.nestedShapeSvg(v,null,1);
    assert.ok(textOf(svg).replace(/\s/g,'').includes(diagram.name.replace(/\s/g,'')));
    assert.ok(!svg.includes('<long>')); assert.ok(!textOf(svg).includes('…'));
});

test('a symbol local hiding or fill setting never becomes a peer symbol default',()=>{
    const a={...element,id:'a',name:'First'},b={...element,id:'b',name:'Second'};
    const diagram={id:'d',name:'No frame settings',type:'Block Definition Diagram'};
    const first={...view({mdSourceStereotypes:'["Custom"]'}),id:'a-view',modelElementId:'a',bounds:'10,20,130,60'};
    const second={...view({mdDisplayProperties:'{"STEREOTYPES_DISPLAY_MODE":"STEREOTYPE_DISPLAY_MODE_DO_NOT_DISPLAY_STEREOTYPES","USE_FILL_COLOR":"false"}'}),id:'b-view',modelElementId:'b',bounds:'180,20,130,60'};
    const model={elements:[a,b],relations:[],diagrams:[diagram],views:[first,second]};
    P.setModel(model);
    const svg=P.buildDiagramSvg(diagram);
    const group=svg.slice(svg.indexOf('data-vid="a-view"'),svg.indexOf('</g>',svg.indexOf('data-vid="a-view"')));
    assert.ok(textOf(group).includes('«Custom»'));
    assert.ok(!group.includes('fill="none"'));
});

test('source multiplicity and conjugation survive part notation without changing source bounds',()=>{
    const type={id:'type',name:'Boundary Interface',metaClass:'uml:Class'};
    const part={id:'e',metaClass:'uml:Property',name:'channel',attributes:{type:'type',isConjugated:'true'}};
    P.setModel({elements:[part,type],relations:[],diagrams:[],views:[]});
    const v={...view({mdMultiplicity:'0..*'}),kind:'Part'};
    const before=JSON.stringify(v),text=textOf(P.shapeSvg(v));
    assert.ok(text.includes('channel : ~Boundary Interface [0..*]'));
    assert.equal(JSON.stringify(v),before);
});

test('state invariant and accept event use explicit source text and escape markup',()=>{
    const invariant={id:'e',metaClass:'uml:StateInvariant',childrenIds:[]};
    P.setModel({elements:[invariant],relations:[],diagrams:[],views:[]});
    const svg=P.shapeSvg({...view({mdSourceText:'temperature < limit'}),kind:'StateInvariant',bounds:'10,20,120,36'});
    assert.ok(textOf(svg).replace(/\s/g,'').includes('temperature<limit')); assert.match(svg,/data-state-invariant="true"/);
    const action={id:'event',metaClass:'uml:AcceptEventAction',childrenIds:[]};
    P.setModel({elements:[action],relations:[],diagrams:[],views:[]});
    const event=P.shapeSvg({...view({mdActionName:'Arbitrary Signal'}),modelElementId:'event',kind:'SignalAction',bounds:'10,20,100,30'});
    assert.ok(textOf(event).replace(/\s/g,'').includes('ArbitrarySignal'));
});

test('role-owned source labels remain visible above relation hit areas',()=>{
    const diagram={id:'d',name:'Relationships',type:'Block Definition Diagram'};
    const role={id:'end',metaClass:'uml:Property',attributes:{association:'association'}};
    const glyph={...view({mdSourceLabels:JSON.stringify([{text:'0..* «custom & label»',bounds:'20,30,100,14',kind:'TextBox'}])}),id:'role',kind:'Role',modelElementId:'end',bounds:'10,20,10,10'};
    const edge={id:'edge',diagramId:'d',kind:'Association',bounds:'10,20;100,20;',style:{mdAssociationEnds:JSON.stringify([{id:'end',at:'start',type:'left'},{id:'other',at:'end',type:'right'}])}};
    P.setModel({elements:[role],relations:[],diagrams:[diagram],views:[glyph,edge]});
    const svg=P.buildDiagramSvg(diagram);
    assert.ok(textOf(svg).includes('0..* «custom & label»')); assert.ok(svg.includes('data-label-for="role"'));
    assert.ok(!svg.includes('custom & label'));
});

test('a role label saved both as an independent TextBox and owner metadata paints once',()=>{
    const diagram={id:'d',name:'Relationships',type:'Block Definition Diagram'};
    const label={text:'reserve & spare',bounds:'20,30,100,14',kind:'TextBox'};
    const role={id:'role',diagramId:'d',modelElementId:'end',kind:'Role',bounds:'10,20,10,10',
        style:{mdSourceLabels:JSON.stringify([label])}};
    const child={id:'label',diagramId:'d',modelElementId:'end',kind:'TextBox',bounds:'20, 30, 100, 14',
        style:{mdSourceText:label.text}};
    const model={elements:[{id:'end',metaClass:'uml:Property'}],relations:[],diagrams:[diagram],views:[role,child]};
    const before=JSON.stringify(model);
    P.setModel(model);
    const svg=P.buildDiagramSvg(diagram);
    const rows=[...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(m=>textOf(m[1]));
    assert.equal(rows.filter(text=>text===label.text).length,1);
    assert.match(svg, /data-label-for="role"><g[^>]*data-eid="end"[^>]*data-vid="label"/);
    assert.match(svg, /data-association-role-hit="true"/);
    assert.equal(JSON.stringify(model),before);
});

test('role labels with a different owner, position, text or diagram are never removed as duplicates',()=>{
    const diagram={id:'d',name:'Relationships',type:'Block Definition Diagram'};
    for(const change of [{modelElementId:'other'},{bounds:'21,30,100,14'},{style:{mdSourceText:'another label'}},{diagramId:'other-diagram'}]){
        const label={text:'owner label',bounds:'20,30,100,14',kind:'TextBox'};
        const role={id:'role',diagramId:'d',modelElementId:'end',kind:'Role',bounds:'10,20,10,10',
            style:{mdSourceLabels:JSON.stringify([label])}};
        const child={id:'label',diagramId:'d',modelElementId:'end',kind:'TextBox',bounds:label.bounds,
            style:{mdSourceText:label.text},...change};
        P.setModel({elements:[{id:'end',metaClass:'uml:Property'}],relations:[],diagrams:[diagram],views:[role,child]});
        const svg=P.buildDiagramSvg(diagram);
        assert.match(svg, /data-label-for="role"><text/);
        assert.ok(textOf(svg).includes(label.text));
    }
});

test('compact classifiers and use cases keep complete long source names',()=>{
    const e={...element,name:'Complete Arbitrary Requirement Name',stereotypes:['Requirement']};
    P.setModel({elements:[e],relations:[],diagrams:[],views:[]});
    for(const kind of ['Class','UseCase']){
        const svg=P.shapeSvg({...view(),kind,bounds:'10,20,85,45'});
        assert.ok(textOf(svg).replace(/\s/g,'').includes(e.name.replace(/\s/g,'')));
        assert.ok(!textOf(svg).includes('…'));
    }
});

test('classifier behavior uses the exact source classifierBehavior reference and hide switch',()=>{
    const e={...element,attributes:{classifierBehavior:'owned'}};
    const v=view({mdOwnedBehavior:JSON.stringify([{id:'owned',name:'My Lifecycle',kind:'statemachine'},{id:'other',name:'Other Behavior',kind:'activity'}])});
    P.setModel({elements:[e],relations:[],diagrams:[],views:[]});
    const text=textOf(P.shapeSvg(v));
    assert.ok(text.includes('classifier behavior')); assert.ok(text.includes('«statemachine»My Lifecycle')); assert.ok(!text.includes('Other Behavior'));
    v.style.mdDisplayProperties='{"SUPPRESS_BEHAVIORS":"true"}';
    assert.ok(!textOf(P.shapeSvg(v)).includes('My Lifecycle'));
});

test('actor source stereotypes use standard display names and honor hiding',()=>{
    const actor={...element,metaClass:'uml:Actor',name:'Operator',stereotypes:['Stakeholder']};
    P.setModel({elements:[actor],relations:[],diagrams:[],views:[]});
    const v={...view({mdSourceStereotypes:'["Stakeholder"]'}),kind:'Actor',bounds:'10,20,100,60'};
    assert.ok(textOf(P.shapeSvg(v)).includes('«stakeholder»'));
    v.style.mdDisplayProperties='{"STEREOTYPES_DISPLAY_MODE":"STEREOTYPE_DISPLAY_MODE_DO_NOT_DISPLAY_STEREOTYPES"}';
    assert.ok(!textOf(P.shapeSvg(v)).includes('«stakeholder»'));
});

test('public source stereotype tags preserve custom case and literal false, and escape markup',()=>{
    P.setModel({elements:[element],relations:[],diagrams:[],views:[]});
    const v=view({mdSourceStereotypes:'["DisplayThing"]',mdElementTags:JSON.stringify([
        {name:'Inactive',value:'false',propertyId:'a'},{name:'Text',value:'"<one>&two"',propertyId:'b'}])});
    const svg=P.shapeSvg(v);
    assert.ok(textOf(svg).includes('«DisplayThing»'));
    assert.ok(textOf(svg).includes('{Inactive = false, Text = "<one>&two"}'));
    assert.ok(!svg.includes('<one>'));
    v.style.mdHiddenTagIds='["b"]';
    assert.ok(!textOf(P.shapeSvg(v)).includes('<one>'));
    v.style.mdDisplayProperties='{"SHOW_TAGGED_VALUES":"false"}';
    assert.ok(!textOf(P.shapeSvg(v)).includes('Inactive'));
});

test('requirements keep all fields and derived relation rows within the same compartment',()=>{
    const req={...element,stereotypes:['Requirement']};
    P.setModel({elements:[req],relations:[],diagrams:[],views:[]});
    const v=view({mdRequirementId:'R-1',mdRequirementText:'It stays upright',mdRequirementRelations:JSON.stringify([
        {name:'SatisfiedBy',value:'arbitrary provider',propertyId:'s'},{name:'RefinedBy',value:'Use Case',propertyId:'r'}])});
    const svg=P.shapeSvg(v),text=textOf(svg);
    for(const s of ['Id = "R-1"','Text = "It stays upright"','SatisfiedBy = arbitrary provider','RefinedBy = Use Case']) assert.ok(text.includes(s),text);
    assert.equal((svg.match(/data-requirement-divider/g)||[]).length,1);
    v.style.mdHiddenTagIds='["r"]';
    assert.ok(!textOf(P.shapeSvg(v)).includes('RefinedBy'));
    v.style.mdDisplayProperties='{"TAGGED_VALUES_DISPLAY_MODE":"DO_NOT_DISPLAY"}';
    const hidden=textOf(P.shapeSvg(v));assert.ok(!hidden.includes('SatisfiedBy'));assert.ok(!hidden.includes('It stays upright'));assert.ok(!hidden.includes('Id ='));
});

test('required/provided part notation uses explicit source direction and individual switches',()=>{
    const block={...element,stereotypes:['Block'],childrenIds:['a','b','x']};
    const prop=(id)=>({id,name:id,metaClass:'uml:Property',attributes:{aggregation:'composite'}});
    P.setModel({elements:[block,prop('a'),prop('b'),prop('x')],relations:[],diagrams:[],views:[]});
    const v=view({mdAttributeNotations:'{"a":{"direction":"required"},"b":{"direction":"provided"}}'});
    assert.deepEqual(Array.from(P.mdCompartments(block,v).parts),['reqd a','prov b','x']);
    v.style.mdDisplayProperties='{"SHOW_REQUIRED_INTERFACES":"false"}';
    assert.deepEqual(Array.from(P.mdCompartments(block,v).parts),['a','prov b','x']);
    v.style.mdDisplayProperties='{"SHOW_PROVIDED_INTERFACES":"false"}';
    assert.deepEqual(Array.from(P.mdCompartments(block,v).parts),['reqd a','b','x']);
});

test('source-only rectangles retain geometry, fill, rounding and visibility without new semantic records',()=>{
    const shape={id:'rect',kind:'RectangularShape',bounds:'21,35,147,175',style:{mdSourceText:'Navigation',mdDisplayProperties:
        '{"USE_FILL_COLOR":"true","FILL_COLOR":"-3342337","PEN_COLOR":"-10053121","IS_ROUNDED":"true"}'}};
    const frame={id:'frame',kind:'DiagramFrame',diagramId:'d',bounds:'5,5,500,400',style:{mdSourceRectangles:JSON.stringify([shape])}};
    const model={elements:[],relations:[],diagrams:[{id:'d'}],views:[frame]};P.setModel(model);
    const before=JSON.stringify(model),views=P.diagramViews(model.diagrams[0]);
    assert.equal(views.length,2);
    const svg=P.shapeSvg(views[1]);
    assert.match(svg,/<rect data-source-rectangle="true" x="21" y="35" width="147" height="175" rx="9"/);
    assert.match(svg,/stroke="#6699ff"/i);assert.ok(textOf(svg).includes('Navigation'));
    assert.equal(JSON.stringify(model),before);
    const hidden={...shape,style:{...shape.style,mdVisible:'false'}};
    P.setModel({...model,views:[{...frame,style:{mdSourceRectangles:JSON.stringify([hidden])}}]});
    assert.equal(P.diagramViews(model.diagrams[0]).length,1);
});

test('malformed optional source metadata never breaks legacy rendering',()=>{
    P.setModel({elements:[element],relations:[],diagrams:[],views:[]});
    assert.ok(textOf(P.shapeSvg(view({mdElementTags:'null',mdRequirementRelations:'bad'}))).includes('Widget'));
});

test('direction callouts show the source enum without an invented empty stereotype',()=>{
    P.setModel({elements:[],relations:[],diagrams:[],views:[]});
    const svg=P.shapeSvg({id:'note',kind:'Note',bounds:'10,20,110,51',style:{mdPropertyCalloutLabel:'Feature Direction',
        mdPropertyCallout:JSON.stringify([{name:'"required"',kind:''}])}});
    assert.ok(textOf(svg).includes('Feature Direction"required"'));
    assert.ok(!textOf(svg).includes('«»'));
});

test('multiple arbitrary source stereotypes retain case and order without requiring tags',()=>{
    P.setModel({elements:[element],relations:[],diagrams:[],views:[]});
    const v=view({mdSourceStereotypes:'["FirstProfile","SECONDProfile","Block"]'});
    const svg=P.shapeSvg(v), text=textOf(svg);
    assert.ok(text.includes('«FirstProfile»«SECONDProfile»«block»'),text);
    const baselines=[...svg.matchAll(/<text[^>]*y="([\d.]+)"[^>]*>«/g)].map(m=>+m[1]);
    assert.equal(baselines.length,3);assert.ok(baselines[0]<baselines[1]&&baselines[1]<baselines[2]);
    v.style.mdDisplayProperties='{"SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE":"DO_NOT_DISPLAY"}';
    assert.ok(!textOf(P.shapeSvg(v)).includes('FirstProfile'));
});

test('notes and actions consume public source tags and respect hiding',()=>{
    for(const kind of ['Note','OpaqueAction']) {
        const el={...element,metaClass:kind==='Note'?'uml:Comment':'uml:OpaqueAction'};
        P.setModel({elements:[el],relations:[],diagrams:[],views:[]});
        const v={...view({mdSourceStereotypes:'["ArbitraryProfile"]',mdElementTags:'[{"name":"latency","value":"12 ticks","propertyId":"t"}]'}),kind};
        const text=textOf(P.shapeSvg(v));
        assert.ok(text.includes('«ArbitraryProfile»'),text);assert.ok(text.includes('{latency = 12 ticks}'),text);
        v.style.mdHiddenTagIds='["t"]';assert.ok(!textOf(P.shapeSvg(v)).includes('latency'));
    }
});

test('diagram reference name visibility is local, not the referenced diagram frame flag',()=>{
    const d={id:'target',name:'AnyDiagram',type:'Block Definition Diagram'};
    P.setModel({elements:[],relations:[],diagrams:[d],views:[]});
    const v={id:'ref',modelElementId:'target',kind:'DiagramShape',bounds:'0,0,110,50',style:{
        mdDiagramNameVisible:'true',mdDisplayProperties:'{"SHOW_DIAGRAM_NAME":"false","SHOW_DIAGRAM_OVERVIEW_CONTENT":"false"}'}};
    assert.ok(textOf(P.nestedShapeSvg(v,new Set(),0)).includes('AnyDiagram'));
    v.style.mdDiagramNameVisible='false';assert.ok(!textOf(P.nestedShapeSvg(v,new Set(),0)).includes('AnyDiagram'));
    delete v.style.mdDiagramNameVisible;assert.ok(!textOf(P.nestedShapeSvg(v,new Set(),0)).includes('AnyDiagram'));
});

test('offline HTML comment fallback decodes entities after stripping markup once',()=>{
    P.setModel({elements:[{...element,metaClass:'uml:Comment'}],relations:[],diagrams:[],views:[]});
    const svg=P.shapeSvg({...view({mdSourceText:'<html>\n  <head><style>p { color:red }</style></head>\n <body>\n   &quot;&lt;install.dir&gt;&amp;&quot;\n </body>\n</html>'}),kind:'Note'});
    assert.ok(textOf(svg).includes('"<install.dir>&"'));assert.ok(!textOf(svg).includes('color:red'));
    assert.ok([...svg.matchAll(/<text[^>]*y="([\d.]+)"/g)].every(m=>+m[1]>=20&&+m[1]<=200),'HTML source indentation must not add out-of-box blank lines');
    const plain=P.shapeSvg({...view({mdSourceStereotypes:'["Comment"]',mdSourceText:'plain source Note'}),kind:'Note'});
    assert.ok(!textOf(plain).includes('«Comment»'));assert.ok(!textOf(plain).includes('«comment»'));
});

test('frame title uses explicit source title flags independently of legacy synthesized false',()=>{
    const owner={id:'owner',name:'Workspace',metaClass:'uml:Model'};
    const d={id:'d',name:'Contents',type:'Content Diagram',ownerId:'owner',metaClass:'uml:Diagram'};
    P.setModel({elements:[owner],relations:[],diagrams:[d],views:[]});
    const v={...view({mdFrameTitle:JSON.stringify({showType:true,showContextType:true,showContextName:true,showDiagramName:true}),
        mdDisplayProperties:'{"SHOW_DIAGRAM_TYPE":"false","SHOW_CONTEXT_TYPE":"false"}'}),kind:'DiagramFrame',modelElementId:'d'};
    assert.ok(textOf(P.shapeSvg(v)).includes('content [Model] Workspace [ Contents ]'));
    v.style.mdFrameTitle=JSON.stringify({showType:false,showContextType:false,showContextName:false,showDiagramName:true});
    assert.equal(textOf(P.shapeSvg(v)),'[ Contents ]');
});

test('typed activity parameters merge source type stereotype even when semantic type list is empty',()=>{
    const type={id:'t',name:'Data',metaClass:'uml:Class',stereotypes:[]};
    const e={...element,metaClass:'uml:ActivityParameterNode',attributes:{type:'t'}};
    P.setModel({elements:[type,e],relations:[],diagrams:[],views:[]});
    const v={...view({mdObjectTypeStereotypes:'["Block"]'}),kind:'ObjectNode',bounds:'0,0,160,50'};
    assert.ok(textOf(P.shapeSvg(v)).includes('«block»'));
    v.style.mdDisplayProperties='{"SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE":"DO_NOT_DISPLAY"}';
    assert.ok(!textOf(P.shapeSvg(v)).includes('«block»'));
});

test('reference-valued comment tags have names rather than string literal quotes',()=>{
    P.setModel({elements:[{...element,metaClass:'uml:Comment'}],relations:[],diagrams:[],views:[]});
    const v={...view({mdSourceStereotypes:'["Assignment"]',mdCommentTags:'[{"name":"from","value":"sourceA, sourceB","kind":"reference"}]'}),kind:'Comment'};
    assert.ok(textOf(P.shapeSvg(v)).includes('{from = sourceA, sourceB}'));
});

test('package imports use dependency dashed lines and open target arrows',()=>{
    const style=P.edgeStyle('uml:PackageImport','PackageImport',{});
    assert.equal(style.dash,'6 4');assert.equal(style.marker,'mdArrowOpen');
    assert.equal(P.edgeStyle('uml:Connector','Connector',{}).marker,'');
});

test('source flat property grouping and constraint parameters use independent compartments',()=>{
    const block={...element,stereotypes:['Block'],childrenIds:['p']};
    const prop={id:'p',name:'arbitrary',metaClass:'uml:Property',attributes:{aggregation:'composite'}};
    P.setModel({elements:[block,prop],relations:[],diagrams:[],views:[]});
    const v=view({mdPropertyGrouping:'properties',mdValuePropertyIds:'["p"]',mdDisplayProperties:'{"SORT_SYSML_STYLE":"false","SUPPRESS_CLASS_ATTRIBUTES":"true"}',mdAttributeNotations:'{"p":{"redefines":"original&name"}}'});
    assert.deepEqual(Array.from(P.mdCompartments(block,v).attrs),['arbitrary{redefines original&name}']);
    assert.equal(P.mdCompartments(block,v).parts.length,0);
    assert.ok(P.shapeSvg(v).includes('original&amp;name'));
    v.style.mdDisplayProperties='{"SHOW_ATTRIBUTES_PROPERTIES":"false","SUPPRESS_PROPERTIES_COMPARTMENT":"true"}';
    assert.equal(P.mdCompartments(block,v).attrs.length,0);
    const constraint={...block,stereotypes:['ConstraintBlock']};
    P.setModel({elements:[constraint,{...prop,metaClass:'uml:Port'}],relations:[],diagrams:[],views:[]});
    v.style={mdExternalPropertyTypes:'{"p":"Real"}',mdDisplayProperties:'{"SUPPRESS_CLASS_PORTS":"true","SHOW_PARAMETERS":"true"}'};
    assert.deepEqual(Array.from(P.mdCompartments(constraint,v).parameters),['arbitrary : Real']);
    assert.ok(textOf(P.shapeSvg(v)).includes('parameters'));
    v.style.mdDisplayProperties='{"SHOW_PARAMETERS":"false"}';
    assert.equal(P.mdCompartments(constraint,v).parameters.length,0);
});

test('frame abbreviation and unstereotyped Class context follow source settings',()=>{
    const owner={id:'o',name:'Any context',metaClass:'uml:Class'};
    const d={id:'d',name:'Any diagram',type:'Internal Block Diagram',ownerId:'o',metaClass:'uml:Diagram'};
    P.setModel({elements:[owner],relations:[],diagrams:[d],views:[]});
    const v={...view({mdFrameTitle:'{"showType":true,"abbreviatedType":true}'}),kind:'DiagramFrame',modelElementId:'d'};
    assert.ok(textOf(P.shapeSvg(v)).includes('ibd [Class]'));
    d.type='Activity Diagram';owner.metaClass='uml:Activity';
    v.style.mdFrameTitle='{"showType":true,"abbreviatedType":false}';
    assert.ok(textOf(P.shapeSvg(v)).includes('activity [Activity]'));
});

test('overview reference header respects its own abbreviation and name switches',()=>{
    const d={id:'d',name:'Independent name',type:'Parametric Diagram',metaClass:'uml:Diagram'};
    P.setModel({elements:[],relations:[],diagrams:[d],views:[]});
    const v={...view({mdDisplayProperties:'{"SHOW_DIAGRAM_OVERVIEW_CONTENT":"true","SHOW_ABBREVIATED_TYPE":"false","SHOW_DIAGRAM_TYPE":"true"}'}),kind:'DiagramShape',modelElementId:'d',bounds:'0,0,600,200'};
    assert.ok(textOf(P.nestedShapeSvg(v,null,0)).includes('SysML Parametric Diagram [ Independent name ]'));
    v.style.mdDisplayProperties='{"SHOW_DIAGRAM_OVERVIEW_CONTENT":"true","SHOW_ABBREVIATED_TYPE":"true","SHOW_DIAGRAM_TYPE":"true"}';
    assert.ok(textOf(P.nestedShapeSvg(v,null,0)).includes('par [ Independent name ]'));
    v.style.mdDisplayProperties='{"SHOW_DIAGRAM_OVERVIEW_CONTENT":"true","SHOW_DIAGRAM_HEADER":"false"}';
    assert.ok(!textOf(P.nestedShapeSvg(v,null,0)).includes('Independent name'));
});

test('source member compartments keep inherited order and omit hidden members',()=>{
    const block={...element,stereotypes:['Block'],childrenIds:['local']};
    const prop=id=>({id,name:id,metaClass:'uml:Property',attributes:{}});
    P.setModel({elements:[block,prop('first'),prop('local'),prop('hidden')],relations:[],diagrams:[],views:[]});
    const v=view({mdSemanticId:'e',mdCompartmentMembers:JSON.stringify({values:[
        {elementId:'first',inherited:true,visible:true},{elementId:'hidden',inherited:true,visible:false},{elementId:'local',inherited:false,visible:true}]})});
    assert.deepEqual(Array.from(P.mdCompartments(block,v).values),['^first','local']);
    assert.equal(P.mdCompartments(block,v).attrs.length,0);
    v.style.mdDisplayProperties='{"SUPPRESS_VALUES_COMPARTMENT":"true"}';
    assert.equal(P.mdCompartments(block,v).values.length,0);
});

test('source diagram legend decodes signed hexadecimal colors and escapes names',()=>{
    P.setModel({elements:[element],relations:[],diagrams:[],views:[]});
    const v={...view({mdDiagramLegend:JSON.stringify({items:[{name:'A < B & C',fillColor:'-10000',penColor:'-1000000',textColor:'-ffff01',transparency:'25'}]})}),kind:'DiagramLegendShape'};
    const svg=P.shapeSvg(v);
    assert.match(svg,/fill="#ff0000" fill-opacity="0.75" stroke="#000000"/);
    assert.match(svg,/fill="#0000ff"/);assert.ok(svg.includes('A &lt; B &amp; C'));
});

test('dense source classifiers retain all compartments and requirement fields without changing geometry',()=>{
    const req={...element,stereotypes:['Requirement'],childrenIds:['a','b','c']};
    const props=['a','b','c'].map(id=>({id,name:'Complete '+id,metaClass:'uml:Property',attributes:{}}));
    const model={elements:[req,...props],relations:[],diagrams:[],views:[]};P.setModel(model);
    const v={...view({mdSemanticId:'e',mdRequirementId:'R<&',mdRequirementText:'Retain full body'}),bounds:'10,20,80,38'};
    const before=JSON.stringify({model,v}),svg=P.shapeSvg(v),text=textOf(svg);
    assert.match(svg,/data-compact-classifier="true"/);
    assert.match(svg,/<rect x="10" y="20" width="80" height="38"/);
    for(const s of ['Complete a','Complete b','Complete c','Id = "R<&"','Retain full body'])assert.ok(text.includes(s),text);
    assert.equal(JSON.stringify({model,v}),before);
});

test('tiny source classifiers keep a readable header and preserve the source model and rectangle',()=>{
    const props=Array.from({length:20},(_,i)=>({id:'p'+i,name:'Reading '+i,metaClass:'uml:Property',attributes:{}}));
    const classifier={...element,childrenIds:props.map(p=>p.id)};
    const model={elements:[classifier,...props],relations:[],diagrams:[],views:[]};P.setModel(model);
    const v={...view({mdSemanticId:'e'}),bounds:'10,20,100,38'};
    const before=JSON.stringify({model,v}),svg=P.shapeSvg(v);
    assert.ok(textOf(svg).includes('Widget'));
    assert.ok(!svg.includes('data-compact-classifier="true"'));
    assert.match(svg,/<rect x="10" y="20" width="100" height="38"/);
    const sizes=Array.from(svg.matchAll(/<text\b[^>]*font-size="([^"]+)"/g),m=>Number(m[1]));
    assert.ok(sizes.length>0 && sizes.every(size=>size>=5),JSON.stringify(sizes));
    assert.equal(JSON.stringify({model,v}),before);
    const spacious={...v,bounds:'10,20,180,500'},full=P.shapeSvg(spacious);
    for(const p of props)assert.ok(textOf(full).includes(p.name));
});

test('source hidden members add one compartment ellipsis even when all visible rows fit',()=>{
    const block={...element,stereotypes:['Block'],childrenIds:['p']};
    const prop={id:'p',name:'Arbitrary reading',metaClass:'uml:Property',stereotypes:['ValueProperty'],attributes:{}};
    P.setModel({elements:[block,prop],relations:[],diagrams:[],views:[]});
    const v=view({mdSemanticId:'e',mdValuePropertyIds:'["p"]',mdHiddenCompartmentCounts:'{"values":7}'});
    const before=JSON.stringify(v),svg=P.shapeSvg(v);
    assert.ok(textOf(svg).includes('Arbitrary reading'));
    assert.equal((textOf(svg).match(/\.\.\./g)||[]).length,1);
    assert.match(svg,/<text font-style="italic"[^>]*fill="#808080"[^>]*>\.\.\.<\/text>/);
    assert.equal(JSON.stringify(v),before);
    for(const counts of ['{}','{"values":0}','{"values":-1}','{"values":"7"}','null','[]','bad']) {
        v.style.mdHiddenCompartmentCounts=counts;
        assert.ok(!textOf(P.shapeSvg(v)).includes('...'),counts);
    }
    v.style.mdHiddenCompartmentCounts='{"values":7}';
    v.style.mdDisplayProperties='{"SUPPRESS_VALUES_COMPARTMENT":"true"}';
    assert.ok(!textOf(P.shapeSvg(v)).includes('...'));
});

test('renamed property compartment titles still consume their source hidden-count keys',()=>{
    const prop={id:'p',name:'Reading',metaClass:'uml:Property',attributes:{}};
    const block={...element,stereotypes:['Block'],childrenIds:['p']};
    P.setModel({elements:[block,prop],relations:[],diagrams:[],views:[]});
    const v=view({mdSemanticId:'e',mdCompartmentMembers:'{"attributes":[{"elementId":"p","visible":true}]}',mdHiddenCompartmentCounts:'{"attributes":2}'});
    assert.ok(textOf(P.shapeSvg(v)).includes('propertiesReading...'));
    v.style.mdHiddenCompartmentCounts='{"properties":2}';
    assert.ok(textOf(P.shapeSvg(v)).includes('propertiesReading...'));
    v.style.mdCompartmentMembers='{}';
    v.style.mdFlowProperties='[{"name":"Reading","direction":"in"}]';
    v.style.mdHiddenCompartmentCounts='{"flowproperties":2}';
    assert.ok(textOf(P.shapeSvg(v)).includes('flow propertiesin Reading...'));
    v.style.mdDisplayProperties='{"SUPPRESS_FLOWPROPERTIES_COMPARTMENT":"true"}';
    assert.ok(!textOf(P.shapeSvg(v)).includes('...'));
});

test('source hidden IDs filter fallback members by identity and compartment before compact fitting',()=>{
    const hidden={id:'hidden',name:'Duplicate',metaClass:'uml:Property',stereotypes:['ValueProperty'],attributes:{}};
    const visible={...hidden,id:'visible'};
    const block={...element,stereotypes:['Block'],childrenIds:['hidden','visible']};
    const model={elements:[block,hidden,visible],relations:[],diagrams:[],views:[]};P.setModel(model);
    const v={...view({mdSemanticId:'e',mdValuePropertyIds:'["hidden","visible"]',mdHiddenCompartmentCounts:'{"values":1}',mdHiddenCompartmentMemberIds:'{"values":["hidden"]}'}),bounds:'10,20,100,65'};
    const before=JSON.stringify({model,v});
    assert.deepEqual(Array.from(P.mdCompartments(block,v).values),['Duplicate']);
    assert.equal((textOf(P.shapeSvg(v)).match(/Duplicate/g)||[]).length,1);
    assert.equal(JSON.stringify({model,v}),before);
    v.style.mdCompartmentMembers='{"values":[{"elementId":"hidden","visible":true},{"elementId":"visible","visible":true}]}';
    assert.deepEqual(Array.from(P.mdCompartments(block,v).values),['Duplicate']);
    for(const ids of ['{"references":["hidden"]}','{"values":"hidden"}','[]','null','bad']) {
        v.style.mdHiddenCompartmentMemberIds=ids;
        assert.equal(P.mdCompartments(block,v).values.length,2,ids);
    }
    delete v.style.mdHiddenCompartmentMemberIds;
    assert.equal(P.mdCompartments(block,v).values.length,2);
});

test('source SysML part defaults preserve explicit visibility and legacy fallback',()=>{
    const block={...element,stereotypes:['Block'],childrenIds:['p']};
    const part={id:'p',name:'payload',metaClass:'uml:Property',attributes:{aggregation:'composite'}};
    P.setModel({elements:[block,part],relations:[],diagrams:[],views:[]});
    const v=view({mdSemanticId:'e'});
    assert.equal(P.mdCompartments(block,v).parts.length,0);
    v.style.mdDisplayProperties='{"SUPPRESS_PARTS_COMPARTMENT":"false"}';
    assert.deepEqual(Array.from(P.mdCompartments(block,v).parts),['payload']);
    v.style={};assert.deepEqual(Array.from(P.mdCompartments(block,v).parts),['payload']);
});

test('source blocks default to hidden port and operation compartments while explicit settings and legacy data survive',()=>{
    const block={...element,stereotypes:['Block'],childrenIds:['port']};
    const port={id:'port',name:'Arbitrary Interface',metaClass:'uml:Port',attributes:{}};
    P.setModel({elements:[block,port],relations:[],diagrams:[],views:[]});
    const v=view({mdSemanticId:'e',mdSourceOperations:JSON.stringify(['perform arbitrary work()'])});
    assert.equal(P.mdCompartments(block,v).ports.length,0);
    assert.equal(P.mdCompartments(block,v).operations.length,0);
    v.style.mdDisplayProperties=JSON.stringify({SUPPRESS_CLASS_PORTS:'false',SUPPRESS_CLASS_OPERATIONS:'false'});
    assert.deepEqual(Array.from(P.mdCompartments(block,v).ports),['Arbitrary Interface']);
    assert.deepEqual(Array.from(P.mdCompartments(block,v).operations),['perform arbitrary work()']);
    v.style.mdDisplayProperties=JSON.stringify({SUPPRESS_OPERATIONS_COMPARTMENT:'false'});
    assert.equal(P.mdCompartments(block,v).operations.length,1);
    delete v.style.mdDisplayProperties;
    delete v.style.mdSemanticId;
    assert.equal(P.mdCompartments(block,v).ports.length,1);
    assert.equal(P.mdCompartments(block,v).operations.length,1);
    v.style.mdSemanticId='e';
    v.style.mdCompartmentMembers=JSON.stringify({ports:[{elementId:'port',visible:true}],operations:[]});
    assert.equal(P.mdCompartments(block,v).ports.length,1);
    v.style.mdDisplayProperties=JSON.stringify({SUPPRESS_CLASS_PORTS:'true',SUPPRESS_CLASS_OPERATIONS:'true'});
    assert.equal(P.mdCompartments(block,v).ports.length,0);
    assert.equal(P.mdCompartments(block,v).operations.length,0);
});

test('source block ordinary attributes require a visible compartment while flat properties and legacy rows survive',()=>{
    const block={...element,stereotypes:['Block'],childrenIds:['p']};
    const property={id:'p',name:'arbitrary participant',metaClass:'uml:Property',attributes:{}};
    P.setModel({elements:[block,property],relations:[],diagrams:[],views:[]});
    const v=view({mdSemanticId:'e'});
    assert.equal(P.mdCompartments(block,v).attrs.length,0);
    v.style.mdDisplayProperties=JSON.stringify({SUPPRESS_PROPERTIES_COMPARTMENT:'false'});
    assert.equal(P.mdCompartments(block,v).attrs.length,1);
    delete v.style.mdDisplayProperties;
    v.style.mdPropertyGrouping='properties';
    assert.equal(P.mdCompartments(block,v).attrs.length,1);
    delete v.style.mdPropertyGrouping;
    v.style.mdCompartmentMembers=JSON.stringify({attributes:[{elementId:'p',visible:true}]});
    assert.equal(P.mdCompartments(block,v).attrs.length,1);
    delete v.style.mdCompartmentMembers;
    delete v.style.mdSemanticId;
    assert.equal(P.mdCompartments(block,v).attrs.length,1);
});

test('compartments honor diagram defaults and keep symbol overrides local',()=>{
    const block={...element,stereotypes:['Block'],childrenIds:['port']};
    const port={id:'port',name:'Inherited diagram interface',metaClass:'uml:Port',attributes:{}};
    P.setModel({elements:[block,port],relations:[],diagrams:[],views:[]});
    const v=view({mdSemanticId:'e',mdSourceOperations:JSON.stringify(['diagram work()'])});
    const defaults={SUPPRESS_CLASS_PORTS:'false',SUPPRESS_CLASS_OPERATIONS:'false'};
    const before=JSON.stringify(defaults);
    assert.equal(P.mdCompartments(block,v,defaults).ports.length,1);
    assert.equal(P.mdCompartments(block,v,defaults).operations.length,1);
    const hidden={...v,style:{...v.style,mdDisplayProperties:JSON.stringify({SUPPRESS_CLASS_PORTS:'true',SUPPRESS_CLASS_OPERATIONS:'true'})}};
    assert.equal(P.mdCompartments(block,hidden,defaults).ports.length,0);
    assert.equal(P.mdCompartments(block,hidden,defaults).operations.length,0);
    assert.equal(P.mdCompartments(block,v,defaults).ports.length,1);
    assert.equal(JSON.stringify(defaults),before);
});

test('unnamed source flow properties retain their type and direction',()=>{
    const block={...element,stereotypes:['InterfaceBlock']};
    P.setModel({elements:[block],relations:[],diagrams:[],views:[]});
    const v=view({mdFlowProperties:'[{"name":"","direction":"inout","type":"Arbitrary RF"}]'});
    assert.deepEqual(Array.from(P.mdCompartments(block,v).flowProperties),['inout  : Arbitrary RF']);
    const text=textOf(P.shapeSvg(v));assert.ok(text.includes('flow properties'));assert.ok(text.includes('inout  : Arbitrary RF'));
});

test('state constraints use source rows and honor the constraint switch',()=>{
    P.setModel({elements:[{...element,metaClass:'uml:State'}],relations:[],diagrams:[],views:[]});
    const v={...view({mdConstraintRows:'["{power<limit}"]'}),kind:'State',bounds:'10,20,120,60'};
    assert.ok(textOf(P.shapeSvg(v)).includes('{power<limit}'));
    v.style.mdDisplayProperties='{"SHOW_CONSTRAINTS":"false"}';assert.ok(!textOf(P.shapeSvg(v)).includes('{power<limit}'));
});

test('inherited member notation retains empty defaults and honors the inherited sign switch',()=>{
    const child={...element,stereotypes:['Block']},property={id:'p',name:'threshold',metaClass:'uml:Property',attributes:{}};
    P.setModel({elements:[child,property],relations:[],diagrams:[],views:[]});
    const member={elementId:'p',inherited:true,inheritedSign:false,visible:true,notation:{keyword:'Arbitrary',hasDefault:true,defaultValue:''}};
    const v=view({mdCompartmentMembers:JSON.stringify({values:[member]})});
    assert.deepEqual(Array.from(P.mdCompartments(child,v).values),['«Arbitrary» threshold = ']);
    member.inheritedSign=true;v.style.mdCompartmentMembers=JSON.stringify({values:[member]});
    assert.deepEqual(Array.from(P.mdCompartments(child,v).values),['^«Arbitrary» threshold = ']);
});

test('called behavior source stereotypes stay local to its action and honor visibility',()=>{
    const action={...element,metaClass:'uml:CallBehaviorAction'};
    P.setModel({elements:[action],relations:[],diagrams:[],views:[]});
    const before=JSON.stringify(action),v={...view({mdActionStereotypes:'["TestCase"]',mdActionName:': Arbitrary verification'}),kind:'CallBehaviorAction',bounds:'0,0,160,65'};
    assert.ok(textOf(P.shapeSvg(v)).includes('«testCase»'));
    assert.equal(JSON.stringify(action),before);
    v.style.mdDisplayProperties='{"SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE":"DO_NOT_DISPLAY"}';
    assert.ok(!textOf(P.shapeSvg(v)).includes('«testCase»'));
});

test('diagram context reference takes precedence over owning package and shows test case context',()=>{
    const owner={id:'package',name:'Owning package',metaClass:'uml:Package'},context={id:'context',name:'Verification behavior',metaClass:'uml:Activity',stereotypes:['TestCase']};
    const d={id:'d',metaClass:'uml:Diagram',name:'Verification view',type:'Activity Diagram',ownerId:'package',attributes:{context:'context',ownerOfDiagram:'package'}};
    P.setModel({elements:[owner,context],relations:[],diagrams:[d],views:[]});
    const v={...view({mdFrameTitle:'{"showType":true,"showContextType":true,"showContextName":true}'}),kind:'DiagramFrame',modelElementId:'d'};
    const text=textOf(P.shapeSvg(v));assert.ok(text.includes('[Test Case] Verification behavior'));assert.ok(!text.includes('Owning package'));
});

test('use case extension points retain their names and support explicit suppression',()=>{
    const useCase={...element,metaClass:'uml:UseCase',childrenIds:['point']},point={id:'point',metaClass:'uml:ExtensionPoint',name:'Arbitrary fault'};
    P.setModel({elements:[useCase,point],relations:[],diagrams:[],views:[]});
    const v={...view(),kind:'UseCase',bounds:'0,0,140,70'};
    assert.ok(textOf(P.shapeSvg(v)).includes('extension pointsArbitrary fault'));
    v.style.mdDisplayProperties='{"SUPPRESS_EXTENSION_POINTS":"true"}';assert.ok(!textOf(P.shapeSvg(v)).includes('Arbitrary fault'));
});

test('property suffix combines redefinition and ordered source tags once',()=>{
    const block={...element,stereotypes:['Block'],childrenIds:['p']},property={id:'p',name:'mass',metaClass:'uml:Property',attributes:{}};
    P.setModel({elements:[block,property],relations:[],diagrams:[],views:[]});
    const v=view({mdValuePropertyIds:'["p"]',mdExternalPropertyTypes:'{"p":"mass[unit]"}',mdAttributeNotations:JSON.stringify({p:{redefines:'base',hasDefault:true,defaultValue:'20',tag:'unit',value:'kg',tags:[{name:'unit',value:'kg'},{name:'limit',value:'<40'}]}})});
    assert.deepEqual(Array.from(P.mdCompartments(block,v).values),['mass : mass[unit] = 20{redefines base,unit = kg,limit = <40}']);
    assert.ok(P.shapeSvg(v).includes('&lt;40}'));
});

test('actor concern source tags render complete text and honor hidden tags',()=>{
    const actor={...element,metaClass:'uml:Actor'};
    P.setModel({elements:[actor],relations:[],diagrams:[],views:[]});
    const v={...view({mdSourceStereotypes:'["Stakeholder"]',mdElementTags:'[{"name":"concern","value":"A < B & C","propertyId":"tag"}]'}),kind:'Actor',bounds:'0,0,150,90'};
    const svg=P.shapeSvg(v);assert.ok(textOf(svg).includes('{concern = A < B & C}'));assert.ok(svg.includes('&lt;'));
    v.style.mdHiddenTagIds='["tag"]';assert.ok(!textOf(P.shapeSvg(v)).includes('concern'));
});

test('enumeration literals use source ordering even on ValueType enumerations',()=>{
    const e={...element,metaClass:'uml:Enumeration',stereotypes:['ValueType']};
    P.setModel({elements:[e],relations:[],diagrams:[],views:[]});
    const v={...view({mdEnumerationLiterals:'[{"name":"First <"},{"name":"Second &"}]'}),kind:'Enumeration',bounds:'0,0,100,70'};
    const svg=P.shapeSvg(v),text=textOf(svg);assert.ok(text.includes('First <Second &'),text);assert.ok(svg.includes('&amp;'));
    v.style.mdDisplayProperties='{"SUPPRESS_ENUMERATION_LITERALS":"true"}';assert.ok(!textOf(P.shapeSvg(v)).includes('Second'));
});

test('source classifier without semantic record remains renderable',()=>{
    P.setModel({elements:[],relations:[],diagrams:[],views:[]});
    const v={...view({mdReferenceName:'External arbitrary type'}),kind:'DataType',modelElementId:'external'};
    assert.ok(textOf(P.shapeSvg(v)).includes('External arbitrary type'));
});

test('property multiplicity literals never become default values',()=>{
    const block={...element,stereotypes:['Block'],childrenIds:['p']};
    const prop={id:'p',name:'item',metaClass:'uml:Property',childrenIds:['lower','default'],attributes:{}};
    const lower={id:'lower',metaClass:'uml:LiteralInteger',sourceXPath:'/ownedAttribute/lowerValue',attributes:{value:'2'}};
    const value={id:'default',metaClass:'uml:LiteralString',sourceXPath:'/ownedAttribute/defaultValue',attributes:{value:'ready'}};
    P.setModel({elements:[block,prop,lower,value],relations:[],diagrams:[],views:[]});
    const v=view({mdAttributeNotations:'{"p":{"multiplicity":"2","redefines":"old"}}'});
    assert.deepEqual(Array.from(P.mdCompartments(block,v).attrs),['item [2] = ready{redefines old}']);
    prop.childrenIds=['lower'];
    assert.deepEqual(Array.from(P.mdCompartments(block,v).attrs),['item [2]{redefines old}']);
});

test('encoded action line breaks are displayed as text lines and keep markup escaped',()=>{
    const action={...element,name:'Prepare&#10;<Payload>',metaClass:'uml:CallBehaviorAction'};
    P.setModel({elements:[action],relations:[],diagrams:[],views:[]});
    const svg=P.shapeSvg({...view(),kind:'CallBehaviorAction'});
    assert.ok(textOf(svg).includes('Prepare<Payload>'));
    assert.ok(!svg.includes('amp;#10;'));assert.ok(!svg.includes('<Payload>'));
});

test('inherited nested part prefix follows its source sign',()=>{
    P.setModel({elements:[{...element,metaClass:'uml:Property'}],relations:[],diagrams:[],views:[]});
    const v={...view({mdInheritedSign:'true'}),kind:'Part'};
    assert.ok(textOf(P.shapeSvg(v)).includes('^Widget'));
    v.style.mdInheritedSign='false';assert.ok(!textOf(P.shapeSvg(v)).includes('^Widget'));
});

test('frame stereotypes have a separate title row and honor suppression',()=>{
    const d={id:'d',name:'Overview',type:'Package Diagram',metaClass:'uml:Diagram'};
    P.setModel({elements:[],relations:[],diagrams:[d],views:[]});
    const v={...view({mdSourceStereotypes:'["custom header"]'}),kind:'DiagramFrame',modelElementId:'d'};
    assert.ok(textOf(P.shapeSvg(v)).includes('«custom header»'));
    v.style.mdDisplayProperties='{"STEREOTYPES_DISPLAY_MODE":"STEREOTYPE_DISPLAY_MODE_DO_NOT_DISPLAY_STEREOTYPES"}';
    assert.ok(!textOf(P.shapeSvg(v)).includes('«custom header»'));
});

test('table overview includes its source context header when explicitly enabled',()=>{
    const owner={id:'owner',name:'Requirements context',metaClass:'uml:Package'};
    const d={id:'target',name:'Table title',type:'Requirement Table',attributes:{context:'owner'},metaClass:'uml:Diagram'};
    P.setModel({elements:[owner],relations:[],diagrams:[d],views:[]});
    const v={...view({mdDisplayProperties:'{"SHOW_DIAGRAM_OVERVIEW_CONTENT":"true"}'}),kind:'DiagramShape',modelElementId:'target'};
    assert.ok(textOf(P.nestedShapeSvg(v,null,1)).replace(/\s/g,'').includes('[Package]Requirementscontext[Tabletitle]'));
    v.style.mdDisplayProperties='{"SHOW_DIAGRAM_OVERVIEW_CONTENT":"false"}';
    assert.ok(!textOf(P.nestedShapeSvg(v,null,1)).includes('Requirements context'));
});
