const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {chromium} = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname,'../src/main/resources/static');
const model = JSON.parse(fs.readFileSync(path.resolve(process.argv[2] || path.join(__dirname,'../../_work/compartment-fix-20261112/distiller.parsed.json.enriched.json')),'utf8'));
const out = path.resolve(__dirname,'../../_work/source-notation-20261119');
fs.mkdirSync(out,{recursive:true});
let app = fs.readFileSync(path.join(root,'js/app.js'),'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary>0);
app = app.slice(0,boundary)+`window.notationTest={
 snapshot:()=>JSON.stringify(currentModel),
 render:id=>buildDiagramSvg(currentModel.diagrams.find(d=>d.id===id)),
 line:id=>{const v=currentModel.views.find(v=>v.id===id);return edgeLineSvg(edgeOf(v,[]));},
 props:id=>selectTreeItem('relation',id),
 edge:id=>{const v=currentModel.views.find(v=>v.id===id);return edgeOf(v,[]);},
 shape:id=>shapeSvg(currentModel.views.find(v=>v.id===id)),
 synthetic(ends){return edgeOf({id:'synthetic',kind:'Association',bounds:'0,0;100,0;',style:{mdAssociationEnds:JSON.stringify(ends)}},[]);}
};\n`+app.slice(boundary);
const diagramId='_14_0_32d0110_1198524766890_564493_17394';
const hierarchyId='_17_0_2_17530432_1338948004225_245155_13780';
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({model,diagramId})=>{
   localStorage.setItem('sysml.currentModel',JSON.stringify(model));
   localStorage.setItem('sysml.openDocs',JSON.stringify({tabs:[{id:diagramId,name:'behavior breakdown'}],active:diagramId}));
  },{model,diagramId});
  await page.route('http://notation.test/**',route=>{
   const name=new URL(route.request().url()).pathname;
   if(name.startsWith('/api/'))return route.fulfill({json:{data:[]}});
   const file=path.join(root,name==='/'?'index.html':name);
   if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
   let body=name==='/js/app.js'?app:fs.readFileSync(file,'utf8');
   if(name==='/')body=body.replace('<script src="js/workspace.js"></script>','');
   return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html',body});
  });
  await page.goto('http://notation.test/');await page.waitForSelector('#viewer-svg');
  const before=await page.evaluate(()=>notationTest.snapshot());
  const hidden=model.views.filter(v=>v.diagramId===diagramId && v.style?.mdVisible==='false');
  assert.ok(hidden.length>=8,'source contains eight hidden Parts');
  for(const view of hidden)assert.equal(await page.locator('#viewer-svg g[data-vid="'+view.id+'"]').count(),0,'hidden source view not painted');
  assert.equal(await page.locator('#viewer-svg text').filter({hasText:/^«activity»$/}).count(),6);
  assert.equal(await page.locator('#viewer-svg text').filter({hasText:/^(attributes|parts)$/}).count(),0,'respect source compartment settings');
  const top=page.locator('g[data-vid="_14_0_32d0110_1198524812765_38016_17414"]');
  assert.ok((await top.locator('text').allTextContents()).includes('-a1 : Heat Water'));
  const divert=page.locator('g[data-vid="_14_0_32d0110_1198524852375_162559_17498"]');
  assert.deepEqual(await divert.locator('text').allTextContents(),['«activity»','Divert Feed']);
  await page.screenshot({path:path.join(out,'behavior-breakdown.png')});
  const edgeId='_17_0_2_17530432_1338948454945_629915_14172';
  const edge=await page.evaluate(id=>notationTest.edge(id),edgeId);
  assert.equal(edge.es.marker,'mdDiamondFill');assert.equal(edge.es.tail,'');assert.equal(edge.es.dash,'');
  assert.deepEqual(edge.pts,[{x:775,y:322},{x:775,y:245},{x:504,y:245},{x:504,y:197}]);
  await page.evaluate(id=>notationTest.props('diagram-link:'+id),edgeId);
  const props=await page.locator('#rtab-props').innerText();
  assert.ok(!props.includes('关联端属性'),'association click does not guess or synthesize a role');
  assert.equal(await page.locator('#association-role-picker').count(),0,'roles remain independent presentation elements');
  // Inspect the diagram alone at native aspect ratio without changing any diagram coordinates.
  for(const [id,name] of [[diagramId,'behavior-breakdown-native'],[hierarchyId,'hierarchy-native']]){
   const svg=await page.evaluate(id=>notationTest.render(id),id);
   const render=await browser.newPage({viewport:{width:1200,height:850}});
   await render.setContent('<style>body{margin:0}svg{max-width:100%;height:auto}</style>'+svg);
   await render.screenshot({path:path.join(out,name+'.png')});await render.close();
  }
  // Same endpoints may carry multiple independent associations; explicit per-view ends win.
  for(const kind of ['composite','shared','none']){
   const ends=[{at:'start',type:'same-a',navigable:'true',aggregation:kind},{at:'end',type:'same-b',navigable:'true',aggregation:''}];
   const result=await page.evaluate(ends=>notationTest.synthetic(ends),ends);
   assert.equal(result.es.marker,kind==='composite'?'mdDiamondFill':kind==='shared'?'mdDiamondOpen':'');
   assert.equal(result.es.tail,'');
  }
  const oneway=await page.evaluate(()=>notationTest.synthetic([{at:'start',type:'a',navigable:'false'},{at:'end',type:'b',navigable:'true'}]));
  assert.equal(oneway.es.marker,'mdArrowOpen');assert.equal(oneway.es.tail,'');assert.deepEqual(oneway.es.nonNavigableEnds,[]);
  // Check every source-derived association, including both independent symbols at one end.
  let crosses=0,compoundCrosses=0;
  const associations=model.views.filter(v=>v.style?.mdAssociationEnds);
  for(const view of associations){
   const ends=JSON.parse(view.style.mdAssociationEnds),result=await page.evaluate(id=>notationTest.edge(id),view.id);
   await page.evaluate(id=>notationTest.props(id),view.modelElementId);
   assert.equal(await page.locator('#rtab-props [data-association-role-id]').count(),new Set(ends.map(e=>e.id)).size,'each source Role has its own property group');
   for(const end of ends){
    const role=page.locator('#rtab-props [data-association-role-id="'+end.id+'"]');
    const element=model.elements.find(e=>e.id===end.id),type=Object.hasOwn(element?.attributes||{},'type')?element.attributes.type:end.type;
    const key=role.locator('.pk').filter({hasText:/^type$/});
    assert.equal(await key.count(),1,'one type per Role, including unnamed and shared-type Roles');
    if(type&&model.elements.some(e=>e.id===type))assert.equal(await role.locator('[data-ref-id="'+type+'"]').count(),1,'exact Role type link');
   }
   for(const end of ends){
    const marker=result.es[end.at==='start'?'tail':'marker'],other=ends.find(e=>e.at!==end.at);
    const cross=ends.every(e=>e.navigable==='false')&&end.showNavigability!=='false';
    assert.equal(result.es.nonNavigableEnds.includes(end.at),cross,view.id+' '+end.at);
    const diamond=other.aggregation==='composite'?'mdDiamondFill':other.aggregation==='shared'?'mdDiamondOpen':'';
    if(diamond)assert.ok(marker.startsWith(diamond),view.id+' keeps aggregation');
    if(cross){crosses++;if(diamond)compoundCrosses++;}
   }
  }
  const refined='_14_0_32d0110_1197398590343_231673_10768';
  const refinedSvg=await page.evaluate(id=>notationTest.render(id),refined);
  const render=await browser.newPage({viewport:{width:1500,height:1000}});
  await render.setContent('<style>body{margin:0}svg{max-width:100%;height:auto}</style>'+refinedSvg);
  const a3=render.locator('g[data-vid="_14_0_32d0110_1197401584078_925047_11409"] > [data-edge-ink]');
  assert.equal(await a3.getAttribute('marker-end'),'url(#mdDiamondFill)');
  assert.equal(await a3.getAttribute('marker-start'),null);
  assert.equal(await render.locator('g[data-vid="_14_0_32d0110_1197401584078_925047_11409"] [data-association-cross]').count(),2);
  assert.equal(await render.locator('[data-association-cross]').count(),28,'source screenshot: 14 non-navigable associations with two crosses each');
  await render.screenshot({path:path.join(out,'refined-crosses-native.png')});await render.close();
  assert.equal(await page.evaluate(()=>notationTest.snapshot()),before,'rendering and property selection never modify the model');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',hiddenViews:hidden.length,activities:6,exactAssociationRoleTypes:true,compositeSharedAndNavigationMarkers:true,associationChecks:associations.length,crosses,compoundCrosses,sourceRouteUnchanged:true,modelUnchanged:true,errors}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
