const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '../src/main/resources/static');
let app = fs.readFileSync(path.join(root,'js/app.js'),'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
app = app.slice(0,boundary)+`window.adjustTest={
 snapshot:()=>JSON.stringify(currentModel),
 load:m=>{currentModel=m;resetModelView();renderTree();openDiagram(m.diagrams.find(d=>d.name==='系统架构1')||m.diagrams[0]);},
 validate:()=>runValidate(true),
 views:()=>temporaryViews(currentDiagram()),
 state:()=>{const s=temporaryLayout();return {editing:s.editing,count:s.offsets.size,history:s.history.length,routes:s.routes.size};},
 go:id=>selectTreeItem('diagram',id),
 issue:()=>{currentIssues=[{elementId:'a',severity:'WARNING',message:'test'}];locateIssueElement('a',0);},
 export:viewerSvgSource,
 origin:()=>{const m=document.querySelector('#viewer-svg > g').getScreenCTM();return {a:m.a,d:m.d,e:m.e,f:m.f};}
};\n`+app.slice(boundary);
const element=(id, name, metaClass='uml:Class', ownerId='root')=>({id,name,metaClass,ownerId,attributes:{},stereotypes:metaClass==='uml:Class'?['Block']:[],childrenIds:[]});
const view=(id,kind,bounds,modelElementId,diagramId='d')=>({id,kind,bounds,modelElementId,diagramId,presentationKind:kind==='DiagramFrame'?'diagram-structure':'graphic'});
const model={id:'temporary-adjustment-test',elements:[element('root','Model','uml:Model',null),element('a','A'),element('b','B'),element('child','Child','uml:Property','a'),element('port','Port','uml:Port','a')],relations:[
 {id:'r',metaClass:'uml:ControlFlow',relationOrigin:'semantic',sourceId:'a',targetId:'b',ownerId:'root',attributes:{}},
 {id:'self',metaClass:'uml:Connector',relationOrigin:'semantic',sourceId:'a',targetId:'a',ownerId:'root',attributes:{}}
],diagrams:[{id:'d',name:'临时调整验证',type:'Block Definition Diagram',ownerId:'root'},{id:'d2',name:'另一张图',type:'Block Definition Diagram',ownerId:'root'}],views:[
 view('frame','DiagramFrame','0,0,900,650',null),view('a-view','Class','120,150,200,160','a'),view('b-view','Class','520,150,160,120','b'),
 view('child-view','Part','145,240,80,45','child'),view('port-view','Port','115,200,10,10','port'),view('a-copy','Class','120,420,200,160','a'),
 view('edge','ControlFlow','320,210;420,210;520,210;','r'),view('self-edge','Connector','320,190;360,190;360,260;320,260;','self'),
 view('frame2','DiagramFrame','0,0,600,400',null,'d2'),view('a-second','Class','80,100,180,100','a','d2')],issues:[],statistics:{elements:5,relations:2,diagrams:2,views:10}};
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1766,height:950}}), errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(model=>{if(location.hostname!=='adjust.test'||localStorage.getItem('seeded'))return;localStorage.setItem('seeded','1');localStorage.setItem('sysml.currentModel',JSON.stringify(model));localStorage.setItem('sysml.openDocs',JSON.stringify({tabs:[{id:'d',name:'临时调整验证'},{id:'d2',name:'另一张图'}],active:'d'}));},model);
 await page.route('http://adjust.test/**',route=>{
  const name=new URL(route.request().url()).pathname;
  if(name.startsWith('/api/')){
   if(name.startsWith('/api/models/validate'))return route.fulfill({json:{success:true,data:{issues:[],ruleStats:[],durationMs:1,totalIssues:0}}});
   return route.fulfill({json:{data:[]}});
  }
  const file=path.join(root,name==='/'?'index.html':name);if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
  let body=name==='/js/app.js'?app:fs.readFileSync(file,'utf8');if(name==='/')body=body.replace('<script src="js/workspace.js"></script>','');
  return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html',body});
 });
 await page.goto('http://adjust.test/');await page.waitForSelector('#viewer-svg');
 const snapshot=await page.evaluate(()=>adjustTest.snapshot());
 const bounds=async id=>page.evaluate(id=>{const n=document.querySelector('g[data-vid="'+id+'"] > rect');return ['x','y','width','height'].map(k=>+n.getAttribute(k));},id);
 const point=async(x,y)=>page.evaluate(({x,y})=>{const m=adjustTest.origin();return {x:x*m.a+m.e,y:y*m.d+m.f,scale:m.a};},{x,y});
 async function drag(x,y,dx,dy,finish=true){const p=await point(x,y);await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+dx*p.scale,p.y+dy*p.scale,{steps:5});if(finish)await page.mouse.up();}
 const state=()=>page.evaluate(()=>adjustTest.state());
 assert.equal((await state()).editing,false);
 await drag(170,170,25,20);assert.deepEqual(await bounds('a-view'),[120,150,200,160],'default drag must only pan');
 await page.locator('#btn-zoom-100').click();
 await page.locator('#btn-adjust-view').click();
 const camera=await point(520,150);
 await drag(170,170,60,45);
 assert.deepEqual(await bounds('a-view'),[180,195,200,160]);
 assert.deepEqual(await bounds('child-view'),[205,285,80,45]);
 assert.deepEqual(await bounds('port-view'),[175,245,10,10]);
 assert.deepEqual(await bounds('a-copy'),[120,420,200,160],'another instance of the same semantic element must not move');
 assert.equal((await state()).history,1);assert.match(await page.locator('#view-adjust-status').textContent(),/已调整/);
 assert.match(await page.locator('#viewer-title').textContent(),/临时布局/);
 const afterCamera=await point(520,150);assert.ok(Math.abs(camera.x-afterCamera.x)<.1&&Math.abs(camera.y-afterCamera.y)<.1,'drag must not move the camera');
 const paths=await page.evaluate(()=>Object.fromEntries(adjustTest.views().filter(v=>['edge','self-edge'].includes(v.id)).map(v=>[v.id,v.waypoints])));
 assert.equal(paths.edge,'380,255;450,255;450,210;520,210','attached endpoint follows while retaining right angles');
 assert.equal(paths['self-edge'],'380,235;420,235;420,305;380,305','self loop moves together');
 assert.equal(await page.evaluate(()=>adjustTest.snapshot()),snapshot,'model input must be unchanged');
 assert.match(await page.evaluate(()=>adjustTest.export()),/临时调整视图/);
 const request=page.waitForRequest(r=>r.url().includes('/api/models/validate/builtin'));
 await page.evaluate(()=>adjustTest.validate());
 const sent=JSON.parse((await request).postData());assert.equal(JSON.stringify(sent),snapshot,'validation request must use the original model');
 // 图页切换保留当前会话的临时调整，其他图不受影响。
 await page.evaluate(()=>adjustTest.go('d2'));assert.deepEqual(await bounds('a-second'),[80,100,180,100]);assert.equal((await state()).count,0);
 await page.evaluate(()=>adjustTest.go('d'));assert.deepEqual(await bounds('a-view'),[180,195,200,160]);
 await page.locator('#btn-adjust-undo').click();assert.deepEqual(await bounds('a-view'),[120,150,200,160]);assert.equal((await state()).count,0);
 // During a drag keep the actual SVG and unrelated symbols alive.
 await page.evaluate(()=>{window.dragSvg=document.querySelector('#viewer-svg');window.dragNode=document.querySelector('g[data-vid="b-view"]');});
 await drag(430,210,0,40,false);
 await page.waitForTimeout(40);
 assert.ok(await page.evaluate(()=>dragSvg===document.querySelector('#viewer-svg')&&dragNode===document.querySelector('g[data-vid="b-view"]')),'drag preview must retain SVG and symbols');
 await page.mouse.up();
 let line=await page.evaluate(()=>adjustTest.views().find(v=>v.id==='edge').waypoints);
 assert.equal(line,'320,250;520,250','endpoints slide on their own node boundaries without adding bends');
 assert.equal((await state()).routes,1);assert.equal((await state()).history,1);
 assert.equal(await page.locator('.diagram-edit-handles .edit-endpoint').count(),2);
 assert.equal(await page.locator('.diagram-edit-handles .edit-bend').count(),0);
 fs.mkdirSync(path.resolve(__dirname,'../../_work/path-edit-20261119'),{recursive:true});
 await page.screenshot({path:path.resolve(__dirname,'../../_work/path-edit-20261119/sliding-line.png')});
 assert.doesNotMatch(await page.evaluate(()=>adjustTest.export()),/diagram-edit-handles|data-edit-type/,'export must not include editing controls');
 const doubleAt=async(x,y)=>{const p=await point(x,y);await page.mouse.dblclick(p.x,p.y);};
 await doubleAt(420,250);
 line=await page.evaluate(()=>adjustTest.views().find(v=>v.id==='edge').waypoints);
 assert.equal(line,'320,250;420,250;420,274;520,274;520,250','double-clicking a segment adds a deliberate orthogonal dogleg');
 await doubleAt(420,274);
 assert.equal(await page.evaluate(()=>adjustTest.views().find(v=>v.id==='edge').waypoints),'320,250;520,250','double-clicking a bend removes the dogleg');
 await page.locator('#btn-adjust-undo').click();
 let p=await point(420,274);await page.mouse.click(p.x,p.y);await page.keyboard.press('Delete');
 assert.equal(await page.evaluate(()=>adjustTest.views().find(v=>v.id==='edge').waypoints),'320,250;520,250','Delete acts only on selected bend');
 await page.keyboard.press('Control+z');
 assert.equal(await page.locator('.diagram-edit-handles .edit-bend').count(),3,'canvas Ctrl+Z restores deleted bend');
 await page.keyboard.press('Control+y');
 assert.equal(await page.locator('.diagram-edit-handles .edit-bend').count(),0,'canvas Ctrl+Y repeats deletion');
 await page.locator('#btn-adjust-undo').click();
 await drag(420,274,25,25);
 assert.notEqual(await page.evaluate(()=>adjustTest.views().find(v=>v.id==='edge').waypoints),line,'bend drags remain editable');
 await page.screenshot({path:path.resolve(__dirname,'../../_work/path-edit-20261119/bend-handles.png')});
 await page.locator('#btn-adjust-undo').click();
 await page.locator('#btn-adjust-undo').click(); // Undo insertion, returning to the slid straight line.
 await drag(320,250,0,-30);
 line=await page.evaluate(()=>adjustTest.views().find(v=>v.id==='edge').waypoints);
 assert.equal(line,'320,220;420,220;420,250;520,250','endpoint stays on its original node boundary');
 await page.locator('#btn-adjust-undo').click();
 await drag(170,170,60,45);
 line=await page.evaluate(()=>adjustTest.views().find(v=>v.id==='edge').waypoints);
 assert.equal(line,'380,295;450,295;450,250;520,250','manual route follows later node movements');
 await page.locator('#btn-adjust-undo').click();
 await drag(430,250,0,30,false);await page.keyboard.press('Escape');await page.mouse.up();
 assert.equal(await page.evaluate(()=>adjustTest.views().find(v=>v.id==='edge').waypoints),'320,250;520,250');
 await page.locator('#btn-adjust-undo').click();assert.equal((await state()).routes,0);
 // Snap in screen pixels, with a deliberate Alt override and no redo on a new edit.
 await drag(430,210,0,57);
 assert.equal(await page.evaluate(()=>adjustTest.views().find(v=>v.id==='edge').waypoints),'320,270;520,270');
 await page.locator('#btn-adjust-undo').click();
 await page.keyboard.down('Alt');await drag(430,210,0,57);await page.keyboard.up('Alt');
 assert.equal(await page.evaluate(()=>adjustTest.views().find(v=>v.id==='edge').waypoints),'320,267;520,267','Alt permits unsnapped placement');
 assert.equal(await page.locator('#btn-adjust-redo').isDisabled(),true,'new edits clear the redo branch');
 await page.locator('#btn-adjust-undo').click();
 await page.locator('#btn-zoom-out').click();await drag(430,210,0,53);
 assert.equal(await page.evaluate(()=>adjustTest.views().find(v=>v.id==='edge').waypoints),'320,270;520,270','snap tolerance stays six screen pixels after zooming');
 await page.locator('#btn-adjust-undo').click();await page.locator('#btn-zoom-100').click();
 // Preview and final render keep marker direction and label content in agreement.
 const hover=await point(430,210);await page.mouse.move(hover.x,hover.y);
 assert.equal(await page.locator('g[data-vid="edge"]').evaluate(n=>getComputedStyle(n).cursor),'ns-resize');
 await page.keyboard.down('Alt');await drag(430,210,0,40,false);await page.waitForTimeout(40);
 const liveLine=await page.locator('g[data-vid="edge"] > polyline').first().getAttribute('points');
 assert.equal(await page.locator('.diagram-snap-guides').count(),0);
 await page.mouse.up();await page.keyboard.up('Alt');
 assert.equal(await page.locator('g[data-vid="edge"] > polyline').first().getAttribute('points'),liveLine,'release must not jump to a different preview route');
 await page.locator('#btn-adjust-undo').click();
 // Both operations are discoverable in the existing canvas context menu.
 const menuPoint=await point(430,210);await page.mouse.click(menuPoint.x,menuPoint.y,{button:'right'});
 await page.locator('.ctx-menu button').filter({hasText:'在此添加折弯'}).click();
 assert.equal(await page.locator('.diagram-edit-handles .edit-bend').count(),3);
 const bendPoint=await point(430,234);await page.mouse.click(bendPoint.x,bendPoint.y,{button:'right'});
 await page.locator('.ctx-menu button').filter({hasText:'删除此处折弯'}).click();
 assert.equal(await page.locator('.diagram-edit-handles .edit-bend').count(),0);
 await page.locator('#btn-adjust-undo').click();await page.locator('#btn-adjust-undo').click();
 assert.equal(await page.evaluate(()=>adjustTest.snapshot()),snapshot);
 const cap=await page.locator('.canvas-cap').boundingBox(), tools=await page.locator('.viewer-adjust-tools').boundingBox();
 assert.ok(tools.y>=cap.y && tools.y+tools.height<=cap.y+cap.height+1,'controls belong in canvas header');
 const stageBox=await page.locator('#viewer').boundingBox();assert.ok(Math.abs(stageBox.y-(cap.y+cap.height))<2,'no separate toolbar consumes canvas height');
 // 缩放后的鼠标位移仍换算为模型坐标；Esc 与失焦均取消当前拖动。
 await page.locator('#btn-zoom-out').click();
 await drag(170,170,40,25,false);await page.keyboard.press('Escape');await page.mouse.up();assert.deepEqual(await bounds('a-view'),[120,150,200,160]);assert.equal((await state()).history,0);
 await drag(170,170,40,25,false);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.mouse.up();assert.deepEqual(await bounds('a-view'),[120,150,200,160]);
 await drag(170,170,40,25);assert.deepEqual(await bounds('a-view'),[160,175,200,160]);
 await page.locator('#btn-adjust-reset').click();assert.deepEqual(await bounds('a-view'),[120,150,200,160]);assert.equal((await state()).editing,false);
 await page.locator('#btn-adjust-view').click();
 const farCamera=await point(520,150);
 await drag(170,170,-200,-210);
 const outside=await bounds('a-view');assert.ok(Math.abs(outside[0]+80)<1.5&&Math.abs(outside[1]+60)<1.5,'must allow moving beyond original frame');
 const farAfter=await point(520,150);assert.ok(Math.abs(farCamera.x-farAfter.x)<.1&&Math.abs(farCamera.y-farAfter.y)<.1,'expanding viewport must keep world position stable');
 await page.locator('#btn-adjust-undo').click();
 await drag(170,170,50,30);
 await page.evaluate(()=>adjustTest.issue());assert.deepEqual(await bounds('a-view'),[120,150,200,160]);assert.deepEqual(await state(),{editing:false,count:0,history:0,routes:0});
 await page.locator('#btn-adjust-view').click();await drag(170,170,70,35);
 for(const width of [1766,1440,1280,390]){
  await page.setViewportSize({width,height:950});
  if(width<700){assert.equal(await page.locator('.viewer-adjust-tools').isVisible(),false);await page.screenshot({path:path.resolve(__dirname,'../../_work/path-edit-20261112/adjust-'+width+'.png')});continue;}
  const b=await page.locator('.viewer-adjust-tools').boundingBox();
  for(const id of ['btn-adjust-view','btn-adjust-undo','btn-adjust-redo','btn-adjust-reset','view-adjust-status']){
   const r=await page.locator('#'+id).boundingBox();assert.ok(r.x>=b.x-1&&r.x+r.width<=b.x+b.width+1&&r.y+r.height<=b.y+b.height+1,'adjust toolbar clips '+width+' '+id);
  }
  await page.screenshot({path:path.resolve(__dirname,'../../_work/path-edit-20261112/adjust-'+width+'.png')});
 }
 assert.equal(await page.evaluate(()=>adjustTest.snapshot()),snapshot);
 for(const width of [1440,1280]){
  await page.setViewportSize({width,height:950});await page.locator('#btn-adjust-reset').click();
  await page.locator('#btn-zoom-fit').click();await page.locator('#btn-adjust-view').click();
  await drag(170,170,20,10);const actual=await bounds('a-view');assert.ok(Math.abs(actual[0]-140)<1.5&&Math.abs(actual[1]-160)<1.5,'drag at desktop width '+width+': '+actual);
 }
 await page.setViewportSize({width:1766,height:950});
 await page.reload();await page.waitForSelector('#viewer-svg');
 assert.deepEqual(await bounds('a-view'),[120,150,200,160]);assert.equal((await state()).count,0,'reload must discard temporary geometry');
 for(const input of process.argv.slice(2)){
  const real=JSON.parse(fs.readFileSync(input,'utf8'));
  await page.evaluate(model=>adjustTest.load(model),real);
  const original=await page.evaluate(()=>adjustTest.snapshot());
  await page.locator('#btn-adjust-view').click();
  const target=await page.evaluate(()=>{
   const stage=document.querySelector('#viewer-stage').getBoundingClientRect();
   for(const group of document.querySelectorAll('#viewer-svg g[data-kind="element"][data-vid]')){
    const rect=group.querySelector(':scope > rect');if(!rect)continue;
    const view=adjustTest.views().find(v=>String(v.id)===group.getAttribute('data-vid'));
    if(!view||view.presentationKind==='diagram-structure'||/Frame|Representation|Port|Pin/.test(view.kind))continue;
    const box=rect.getBoundingClientRect(),x=box.x+Math.min(20,box.width/2),y=box.y+Math.min(25,box.height/2);
    if(x<stage.left||x>stage.right||y<stage.top||y>stage.bottom)continue;
    const hit=document.elementFromPoint(x,y)?.closest('g[data-kind="element"][data-vid]');
    if(hit!==group)continue;
    return {id:view.id,x,y,bounds:view.bounds,origin:adjustTest.origin()};
   }
  });
  assert.ok(target,'real model needs an accessible node');
  await page.mouse.move(target.x,target.y);await page.mouse.down();
  const start=Date.now();await page.mouse.move(target.x+30,target.y+20,{steps:5});await page.mouse.up();
  const moved=await page.evaluate(id=>adjustTest.views().find(v=>v.id===id).bounds,target.id);
  assert.notEqual(moved,target.bounds);assert.equal(await page.evaluate(()=>adjustTest.snapshot()),original);
  await page.screenshot({path:path.resolve(__dirname,'../../_work/path-edit-20261112/real-adjusted-'+path.basename(input)+'.png')});
  await page.locator('#btn-adjust-undo').click();
  assert.equal(await page.evaluate(id=>adjustTest.views().find(v=>v.id===id).bounds,target.id),target.bounds);
  const lineTarget=await page.evaluate(()=>{
   const area=document.querySelector('#viewer-stage').getBoundingClientRect();
   for(const g of document.querySelectorAll('g[data-kind="relation"][data-vid]')){
    const line=g.querySelector('polyline');if(!line)continue;
    const ps=Array.from(line.points),ctm=line.getScreenCTM();
    for(let i=0;i<ps.length-1;i++){
     const a=ps[i],b=ps[i+1];if(Math.hypot(a.x-b.x,a.y-b.y)*ctm.a<35)continue;
     const p=new DOMPoint((a.x+b.x)/2,(a.y+b.y)/2).matrixTransform(ctm);
     if(p.x<area.left+25||p.x>area.right-25||p.y<area.top+25||p.y>area.bottom-25)continue;
     if(document.elementFromPoint(p.x,p.y)?.closest('g[data-kind="relation"][data-vid]')!==g)continue;
     window.realDragSvg=document.querySelector('#viewer-svg');
     return {id:g.getAttribute('data-vid'),x:p.x,y:p.y,dx:Math.abs(a.x-b.x)<.001?16:0,dy:Math.abs(a.x-b.x)<.001?0:16,points:line.getAttribute('points'),marker:g.querySelector('[data-edge-ink]').getAttribute('marker-end')};
    }
   }
  });
  assert.ok(lineTarget,'real model needs a visible draggable line segment');
  await page.keyboard.down('Alt');await page.mouse.move(lineTarget.x,lineTarget.y);await page.mouse.down();
  await page.mouse.move(lineTarget.x+lineTarget.dx,lineTarget.y+lineTarget.dy,{steps:8});await page.waitForTimeout(30);
  assert.ok(await page.evaluate(()=>realDragSvg===document.querySelector('#viewer-svg')),'real-model live drag does not replace the SVG');
  const live=await page.locator('g[data-vid="'+lineTarget.id+'"] > polyline').first().getAttribute('points');
  assert.notEqual(live,lineTarget.points,'real-model line responds before release');
  await page.mouse.up();await page.keyboard.up('Alt');
  assert.equal(await page.locator('g[data-vid="'+lineTarget.id+'"] > polyline').first().getAttribute('points'),live,'real-model preview and committed route agree');
  assert.equal(await page.locator('g[data-vid="'+lineTarget.id+'"] > [data-edge-ink]').first().getAttribute('marker-end'),lineTarget.marker);
  assert.equal(await page.evaluate(()=>adjustTest.snapshot()),original);
  await page.screenshot({path:path.resolve(__dirname,'../../_work/path-edit-20261119/real-line-'+path.basename(input)+'.png')});
  await page.locator('#btn-adjust-undo').click();
  assert.equal(await page.locator('g[data-vid="'+lineTarget.id+'"] > polyline').first().getAttribute('points'),lineTarget.points);
  console.log(JSON.stringify({realModel:input,movedView:target.id,mouseDragMs:Date.now()-start}));
 }
 assert.deepEqual(errors,[]);
 console.log('PASS browser mouse drag: lines, segments, bends, attached endpoints, orthogonal following, route undo and cancel, compact header, explicit mode, containers/ports, attached endpoint, self-loop, duplicate views, zoom, camera stability, per-diagram state, undo/reset, Esc/blur, issue original layout, no model mutation, reload and toolbar at four widths');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
