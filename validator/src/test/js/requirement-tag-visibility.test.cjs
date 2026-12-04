const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../main/resources/static/js');
let app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
app = app.slice(0, app.lastIndexOf('if (document.readyState === "loading")')) +
    'globalThis.probe={shapeSvg,setModel:model=>{currentModel=model;}};})();';
const stub = () => ({ style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, contains() { return false; } },
    addEventListener() {}, insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() {} });
const storage = { getItem() { return null; }, setItem() {} };
const context = { console, document: { body: stub(), documentElement: stub(), getElementById() { return null; },
    addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, createElement: stub },
    localStorage: storage, sessionStorage: storage, navigator: { language: 'zh-CN' }, location: { pathname: '/index.html' },
    setTimeout, clearTimeout, setInterval, clearInterval };
context.window = context; context.globalThis = context; vm.createContext(context);
for (const file of ['common.js', 'diagram-layout.js']) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
vm.runInContext(app, context);
const P = context.probe;

const req={id:'req',metaClass:'uml:Class',name:'Arbitrary Requirement with a Long Title',stereotypes:['Requirement'],childrenIds:[]};
const view={id:'req-view',diagramId:'d',modelElementId:'req',kind:'Class',bounds:'35,98,79,57',style:{mdSemanticId:'req',mdRequirementId:'X-7',mdRequirementText:'Keep this body only where shown'}};
const textOf=svg=>svg.replace(/<[^>]*>/g,'').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
function render(style,element=req,elements=[element]){
 P.setModel({elements,relations:[],diagrams:[],views:[]});return P.shapeSvg({...view,style:{...view.style,...style}});
}
test('hidden requirement tags do not draw Id/Text or reserve title height in the ordinary body path',()=>{
 for(const props of [{TAGGED_VALUES_DISPLAY_MODE:'DO_NOT_DISPLAY'},{SHOW_TAGGED_VALUES:'false'}]){
  const style={mdDisplayProperties:JSON.stringify(props)};
  const hidden=render(style),withoutFields=render({...style,mdRequirementId:'',mdRequirementText:''});
  assert.equal(hidden,withoutFields,'hidden body fields cannot shrink a multiline header');
  assert.doesNotMatch(hidden,/data-requirement-divider/);
  assert.doesNotMatch(textOf(hidden),/Id =|Keep this body/);
 }
});
test('compact classifier obeys the same whole-tag-panel switches and retains its other source rows',()=>{
 const dense={...req,childrenIds:['a','b','c']};
 const members=['a','b','c'].map(id=>({id,metaClass:'uml:Property',name:'Member '+id,attributes:{}}));
 for(const props of [{TAGGED_VALUES_DISPLAY_MODE:'DO_NOT_DISPLAY'},{SHOW_TAGGED_VALUES:'false'}]){
  const svg=render({mdDisplayProperties:JSON.stringify(props)},dense,[dense,...members]);
  assert.match(svg,/data-compact-classifier="true"/);
  assert.doesNotMatch(textOf(svg),/Id =|Keep this body/);
  for(const id of ['a','b','c'])assert.ok(textOf(svg).includes('Member '+id));
 }
});
test('absent switch and either visible display mode preserve the requirement fields',()=>{
 const short={...req,name:'Short Requirement'};
 for(const props of [{},{TAGGED_VALUES_DISPLAY_MODE:'IN_COMPARTMENT'},{TAGGED_VALUES_DISPLAY_MODE:'ON_SHAPE'},{SHOW_TAGGED_VALUES:'true'}]){
  P.setModel({elements:[short],relations:[],diagrams:[],views:[]});
  const svg=P.shapeSvg({...view,bounds:'10,20,220,150',style:{...view.style,mdDisplayProperties:JSON.stringify(props)}});
  assert.match(textOf(svg),/Id = "X-7"/);assert.ok(textOf(svg).replace(/\s/g,'').includes('Keepthisbodyonlywhereshown'));
  assert.match(svg,/data-requirement-divider="true"/);
 }
});
test('individual relation-tag hiding does not hide Id/Text and model data stays unchanged',()=>{
 const style={mdHiddenTagIds:'["derived"]',mdRequirementRelations:JSON.stringify([{name:'Derived',value:'Hidden link',propertyId:'derived'},
  {name:'SatisfiedBy',value:'Visible provider',propertyId:'provider'}])};
 P.setModel({elements:[{...req,name:'Short'}],relations:[],diagrams:[],views:[]});
 const v={...view,bounds:'10,20,260,180',style:{...view.style,...style}},before=JSON.stringify(v),svg=P.shapeSvg(v);
 assert.equal(JSON.stringify(v),before);assert.match(textOf(svg),/Id = "X-7"/);assert.match(textOf(svg),/Keep this body/);
 assert.doesNotMatch(textOf(svg),/Hidden link/);assert.match(textOf(svg),/Visible provider/);
});
