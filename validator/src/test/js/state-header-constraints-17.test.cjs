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

const state=(actions=[],constraints=[],props={})=>({id:'v',kind:'State',modelElementId:'e',bounds:'56,177,158,84',style:{mdStateActions:JSON.stringify(actions),mdConstraintRows:JSON.stringify(constraints),mdDisplayProperties:JSON.stringify(props)}});
const model={elements:[{id:'e',metaClass:'uml:State',name:'Enabled'}],relations:[],diagrams:[],views:[]};
P.setModel(model);
test('constraints remain in state header, right aligned above action divider',()=>{
 const v=state(['do / Work'],['{limit<9}']);const before=JSON.stringify(v);const svg=P.shapeSvg(v);
 assert.match(svg,/<text x="208" y="205" text-anchor="end" font-size="11"[^>]*>\{limit&lt;9\}/);
 assert.match(svg,/<line data-state-actions-divider="true" x1="56" y1="210" x2="214" y2="210"/);
 assert.match(svg,/<text x="62" y="223"[^>]*>do \/ Work/);
 assert.equal(JSON.stringify(v),before);
});
test('constraint-only state has no internal action divider, hidden constraints preserve action header',()=>{
 assert.doesNotMatch(P.shapeSvg(state([],['{count=0}'])),/data-state-actions-divider/);
 const svg=P.shapeSvg(state(['entry / Start'],['{count=0}'],{SHOW_CONSTRAINTS:'false'}));
 assert.doesNotMatch(svg,/count=0/);assert.match(svg,/y1="195"/);
 assert.doesNotMatch(P.shapeSvg(state(['entry / Start'],[],{SUPPRESS_STATE_ACTIONS:'true'})),/entry \/|data-state-actions-divider/);
});
test('explicit no-divider setting retains all state text',()=>{
 const svg=P.shapeSvg(state(['do / Work'],['{limit<9}'],{SHOW_LINE_BETWEEN_COMPARTMENTS:'false'}));
 assert.doesNotMatch(svg,/data-state-actions-divider/);assert.match(svg,/do \/ Work/);assert.match(svg,/limit&lt;9/);
});
