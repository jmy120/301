const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../../main/resources/static/js/app.js'),'utf8');
function part(a,b){return source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));}
function follow(views,moved){
 const c=vm.createContext({currentModel:{views},isEdgeView:v=>v.kind==='Association',
  mdSourceList:(v,k)=>JSON.parse(v.style?.[k]||'[]'),dedupePts:p=>p,
  edgePoints:v=>(v.waypoints||v.bounds).split(';').filter(Boolean).map(s=>{const [x,y]=s.split(',').map(Number);return {x,y};}),
  parseBounds:s=>{const [x,y,w,h]=s.split(',').map(Number);return {x,y,w,h};}});
 vm.runInContext(part('    function associationRoleIdsForDiagram(','    function associationRoleHitSvg(')+part('    function followAssociationRoleViews(','    function temporaryViews(')+'\nglobalThis.follow=followAssociationRoleViews;',c);
 return JSON.parse(JSON.stringify(c.follow(views,moved)));
}
const edge={id:'e',diagramId:'d',kind:'Association',bounds:'0,0;100,100;',style:{mdAssociationEnds:JSON.stringify([{id:'a',at:'start'},{id:'b',at:'end'}])}};
const role={id:'r',diagramId:'d',kind:'Role',modelElementId:'a',bounds:'-5,0,10,10'};
const label={id:'label',diagramId:'d',kind:'TextBox',modelElementId:'a',bounds:'-20,0,20,12'};
test('source Role and its label follow their explicit endpoint without mutating original geometry',()=>{
 const views=[edge,role,label],before=JSON.stringify(views);
 const result=follow(views,[{...edge,waypoints:'30,40;100,100;'},role,label]);
 assert.equal(result[1].bounds,'25,40,10,10');assert.equal(result[2].bounds,'10,40,20,12');
 assert.equal(JSON.stringify(views),before);
});
test('a moving opposite endpoint does not move this Role',()=>{
 const result=follow([edge,role],[{...edge,waypoints:'0,0;130,140;'},role]);
 assert.equal(result[1].bounds,role.bounds);
});
test('missing and ambiguous endpoint references never infer a Role from proximity',()=>{
 for(const views of [[{...edge,style:{}},role],[edge,{...edge,id:'other'},role]]){
  const moved=views.map(v=>v.kind==='Association'?{...v,waypoints:'30,40;100,100;'}:v);
  assert.equal(follow(views,moved).at(-1).bounds,role.bounds);
 }
});
