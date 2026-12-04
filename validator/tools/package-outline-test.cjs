const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
let source = fs.readFileSync(path.join(root, 'src/main/resources/static/js/app.js'), 'utf8');
const init = source.lastIndexOf('if (document.readyState === "loading")');
assert.ok(init > 0);
source = source.slice(0, init) + '\nglobalThis.probe={edgeOf,setModel:m=>{currentModel=m;}}; })();';
const stub = () => ({classList:{add(){},remove(){},toggle(){},contains(){return false;}},style:{},dataset:{},children:[],value:'',textContent:'',innerHTML:'',addEventListener(){},appendChild(){},removeChild(){},setAttribute(){},insertAdjacentHTML(){},querySelector(){return null;},querySelectorAll(){return [];},getBoundingClientRect(){return {x:0,y:0,width:0,height:0,top:0,left:0};}});
const document = {readyState:'complete',body:stub(),documentElement:stub(),hidden:false,createElement:stub,createElementNS:stub,querySelector(){return null;},querySelectorAll(){return [];},addEventListener(){}};
const storage = {getItem(){return null;},setItem(){},removeItem(){}};
const context = {console,process,document,localStorage:storage,sessionStorage:storage,setTimeout,clearTimeout,setInterval,clearInterval,requestAnimationFrame(){return 0;},cancelAnimationFrame(){},navigator:{userAgent:'node',language:'zh-CN'},location:{hash:'',href:'',pathname:'/index.html'},fetch:async()=>({ok:true,json:async()=>({}),text:async()=>''}),performance:{now:()=>Date.now()},alert(){},prompt(){return null;},confirm(){return true;},matchMedia:()=>({matches:false,addEventListener(){},addListener(){}}),esc:String};
context.window=context;context.globalThis=context;context.self=context;context.document.defaultView=context;
vm.createContext(context);context.RULE_CATEGORIES={};vm.runInContext(source,context,{filename:'app.js'});
const model={
    elements:[
        {id:'owner',metaClass:'uml:Package',name:'ModelingDomain',qualifiedName:'Model::ModelingDomain'},
        {id:'pkg',metaClass:'uml:Package',name:'Automotive Value Types',ownerId:'owner'}
    ],
    relations:[{id:'diagram-link:pkg-import',kind:'PackageImport'}],diagrams:[],views:[]
};
context.probe.setModel(model);
const packageView={id:'pkg-view',diagramId:'package',kind:'Package',modelElementId:'pkg',bounds:'31,157,1136,452'};
const sourceView={id:'pkg-import',diagramId:'package',kind:'PackageImport',modelElementId:'diagram-link:pkg-import',bounds:'308,117;308,157;'};
const rendered=context.probe.edgeOf(sourceView,new Map(),[packageView]);
assert.deepEqual(JSON.parse(JSON.stringify(rendered.pts)),[{x:308,y:157},{x:308,y:117}]);
assert.equal(sourceView.bounds,'308,117;308,157;');
console.log('package-outline-test: PackageImport meets visible outline; source bounds remain unchanged');
