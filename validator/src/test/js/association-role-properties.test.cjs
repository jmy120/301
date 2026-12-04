const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../../main/resources/static/js/app.js'),'utf8');
function roles(model,relation){
 const ctx=vm.createContext({currentModel:model,shownDiagramId:'d',
  mdSourceList:(v,k)=>{try{return JSON.parse(v.style?.[k]||'[]');}catch{return [];}},
  modelRefById:(m,id)=>{const o=(m.elements||[]).find(e=>e.id===id);return o?{kind:'element',o}:null;}});
 vm.runInContext(source.slice(source.indexOf('    function associationPropertyRoles('),source.indexOf('    function associationPropertyRolesHtml('))+'\nglobalThis.roles=associationPropertyRoles;',ctx);
 return JSON.parse(JSON.stringify(ctx.roles(relation)));
}
const semantic={id:'assoc',metaClass:'uml:Association',endIds:['a','b']};
const graphic={id:'diagram-link:edge',metaClass:'Association'};
const model={relations:[semantic,graphic],elements:[{id:'a',name:'a2',attributes:{type:'boil'}},{id:'b',attributes:{type:'distill'}}],
 views:[{id:'edge',diagramId:'d',modelElementId:graphic.id,style:{mdSemanticId:'assoc',mdAssociationEnds:JSON.stringify([{id:'a',name:'a2',type:'boil'},{id:'b',name:'',type:'distill'}])}}]};
test('semantic and graphic Association show the same actual Roles and separate types',()=>{
 const original=JSON.stringify(model);
 assert.deepEqual(roles(model,semantic),roles(model,graphic));
 assert.deepEqual(roles(model,graphic).map(r=>[r.id,r.name,r.type]),[['a','a2','boil'],['b','','distill']]);
 assert.equal(JSON.stringify(model),original);
});
test('same-name and same-type Roles remain distinct by Property ID',()=>{
 const m=structuredClone(model);m.elements[1]={id:'b',name:'a2',attributes:{type:'boil'}};
 assert.deepEqual(roles(m,graphic).map(r=>[r.id,r.type]),[['a','boil'],['b','boil']]);
});
test('old cache can resolve semantic endIds without presentation metadata',()=>{
 const m=structuredClone(model);delete m.views[0].style.mdAssociationEnds;
 assert.deepEqual(roles(m,graphic).map(r=>r.type),['boil','distill']);
 assert.deepEqual(roles({...m,views:[]},semantic).map(r=>r.type),['boil','distill']);
});
test('missing type remains empty and missing Property uses exact source metadata',()=>{
 const m=structuredClone(model);m.elements[0].attributes.type='';m.elements.pop();
 const result=roles(m,graphic);assert.equal(result[0].type,'');
 assert.equal(result[1].type,'distill');assert.equal(result[1].resolved,false);
});
test('missing explicit references never manufacture Roles from classifier endpoints',()=>{
 assert.deepEqual(roles({elements:[],relations:[],views:[]},{...graphic,sourceId:'boil',targetId:'distill'}),[]);
 assert.deepEqual(roles(model,{...semantic,metaClass:'uml:Dependency'}),[]);
});
