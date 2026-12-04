const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '../src/main/resources/static');
let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
app = app.slice(0, boundary) + `
window.markTest = {
 load(m) { currentModel=m; initViewer(); renderTree(); openDiagram(m.diagrams[0]); },
 select(kind,id) { selectTreeItem(kind,id); },
 open(id) { openDiagram(findDiagram(id)); },
 issues(list) { currentIssues=list; refreshDiagramMarks(); },
 focusIssue(index) { focusedIssueIndex=index; refreshDiagramMarks(); },
 camera() { viewer.zoom=1.25; viewer.tx=17; viewer.ty=29; applyViewer(); },
 state() { return [viewer.zoom,viewer.tx,viewer.ty]; },
 semantic(v) { return relationViewSemanticId(v); }
};
})();`;
const model = {id:'marks-regression',source:{fileName:'标记回归模型'},
 elements:[{id:'pkg',name:'系统包',metaClass:'uml:Package',childrenIds:['a','b','d']},
 {id:'a',name:'部件 A',metaClass:'uml:Class',ownerId:'pkg'},
 {id:'b',name:'部件 B',metaClass:'uml:Class',ownerId:'pkg'},
 {id:'port',name:'外部端口名称不应进入选中框',metaClass:'uml:Port',ownerId:'a'},
 {id:'outside',name:'其他包元素',metaClass:'uml:Class'}],
 relations:[{id:'r',name:'依赖',metaClass:'uml:Dependency',relationOrigin:'semantic',sourceId:'a',targetId:'b',ownerId:'pkg'},
 {id:'diagram-link:edge',metaClass:'Dependency',diagramLink:true,relationOrigin:'diagram',sourceId:'b',targetId:'a'}],
 diagrams:[{id:'d',name:'标记与连线回归图',type:'Block Definition Diagram',ownerId:'pkg',viewIds:['va','vb','edge']},
 {id:'d2',name:'另一张图',type:'Block Definition Diagram',viewIds:['outside-view']}],
 views:[{id:'outside-view',diagramId:'d2',modelElementId:'a',kind:'Class',bounds:'20,20,120,60'},
 {id:'va',diagramId:'d',modelElementId:'a',kind:'Class',bounds:'20,20,120,60'},
 {id:'vb',diagramId:'d',modelElementId:'b',kind:'Class',bounds:'230,20,120,60'},
 {id:'port-view',diagramId:'d',modelElementId:'port',kind:'Port',bounds:'135,45,10,10'},
 {id:'edge',diagramId:'d',modelElementId:'diagram-link:edge',kind:'Dependency',bounds:'230,50;140,50;'}]};
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try {
 const page=await browser.newPage({viewport:{width:1760,height:1050}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://mbse.test/**',async route=>{
  const pathname=new URL(route.request().url()).pathname;
  if(pathname==='/api/rules/target-types')return route.fulfill({json:{data:['Port','Class']}});
  if(pathname==='/api/rules/severities')return route.fulfill({json:{data:['ERROR','WARNING']}});
  if(pathname==='/api/rules')return route.fulfill({json:{data:{content:[
   {id:1,ruleCode:'INT-001',ruleName:'端口应声明类型',targetType:'Port',severity:'ERROR',enabled:true},
   {id:2,ruleCode:'GEN-001',ruleName:'名称不为空',targetType:'Class',severity:'WARNING',enabled:true},
   {id:3,ruleCode:'MY-001',ruleName:'自定义测试',targetType:'Class',severity:'ERROR',enabled:true}
  ]}}});
  if(pathname==='/js/app.js')return route.fulfill({contentType:'text/javascript',body:app});
  const file=path.join(root,pathname==='/'?'index.html':pathname);
  if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
  let body=fs.readFileSync(file);
  if(pathname==='/'||pathname.endsWith('.html'))body=body.toString('utf8').replace('<script src="js/workspace.js"></script>','');
  return route.fulfill({contentType:pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':'text/html',body});
 });
 await page.goto('http://mbse.test/');
 assert.match(await page.title(),/MBSE模型检验工具/);
 await page.evaluate(m=>window.markTest.load(m),model);
 const mark=vid=>page.locator(`g[data-vid="${vid}"] > .diagram-status-mark > *`);
 await page.evaluate(()=>{window.markTest.camera();window.markTest.select('element','a');});
 assert.equal(await mark('va').getAttribute('stroke'),'#111111');
 assert.deepEqual(await page.evaluate(()=>window.markTest.state()),[1.25,17,29]);
 await page.evaluate(()=>window.markTest.select('element','port'));
 assert.equal(Number(await mark('port-view').getAttribute('width')),10);
 assert.equal(Number(await mark('port-view').getAttribute('height')),10);
 await page.evaluate(()=>window.markTest.issues([{elementId:'port',severity:'ERROR'}]));
 assert.equal(await mark('port-view').count(),2, JSON.stringify(await mark('port-view').evaluateAll(nodes=>nodes.map(n=>[n.getAttribute('stroke'),n.outerHTML]))));
 // Two touching strokes: 10px shape + 2 * 2.75px issue outline offset.
 assert.equal(Number(await mark('port-view').first().getAttribute('width')),15.5);
 assert.equal(Number(await mark('port-view').last().getAttribute('width')),10);
 await page.evaluate(()=>window.markTest.issues([]));
 await page.locator('g[data-vid=edge] .diagram-edge-hit').dispatchEvent('click',{button:0});
 assert.equal(await mark('edge').getAttribute('stroke'),'#111111');
 await page.evaluate(()=>window.markTest.select('relation','r'));
 assert.equal(await mark('edge').getAttribute('stroke'),'#111111');
 assert.deepEqual(await page.evaluate(()=>window.markTest.state()),[1.25,17,29]);
 await page.evaluate(()=>window.markTest.issues([{elementId:'a',severity:'ERROR'},{elementId:'r',severity:'BLOCKER'},{elementId:'b',severity:'WARNING'}]));
 assert.equal(await mark('va').first().getAttribute('stroke'),'#d62828');
 assert.equal(await mark('edge').first().getAttribute('stroke'),'#a21caf');
 assert.equal(await mark('vb').first().getAttribute('stroke'),'#d97706');
 assert.equal(await mark('edge').count(),2);
 assert.equal(await mark('edge').last().getAttribute('stroke'),'#111111');
 await page.evaluate(()=>window.markTest.select('element','b'));
 assert.equal(await mark('va').first().getAttribute('stroke'),'#d62828');
 assert.equal(await mark('vb').last().getAttribute('stroke'),'#111111');
 await page.locator('#btn-error-marks').click();
 assert.equal(await page.locator('#btn-error-marks').textContent(),'开启错误常亮');
 assert.equal(await mark('va').count(),0);
 assert.equal(await mark('edge').count(),0);
 assert.equal(await mark('vb').getAttribute('stroke'),'#111111');
 await page.locator('#btn-error-marks').click();
 assert.equal(await mark('edge').first().getAttribute('stroke'),'#a21caf');
 await page.evaluate(()=>window.markTest.issues([]));
 assert.equal(await mark('va').count(),0);
 assert.equal(await mark('edge').count(),0);
 await page.evaluate(()=>window.markTest.issues([
  {elementId:'a',severity:'BLOCKER'},{elementId:'b',severity:'ERROR'},
  {elementId:'port',severity:'WARNING'},{elementId:'r',severity:'INFO'}
 ]));
 assert.equal(await mark('va').first().getAttribute('stroke'),'#a21caf');
 assert.equal(await mark('vb').first().getAttribute('stroke'),'#d62828');
 assert.equal(await mark('port-view').getAttribute('stroke'),'#d97706');
 assert.equal(await mark('edge').first().getAttribute('stroke'),'#2563eb');
 await page.locator('#btn-error-marks').click();
 await page.evaluate(()=>{window.markTest.issues([{elementId:'a',severity:'BLOCKER'},{elementId:'a',severity:'WARNING'}]);window.markTest.focusIssue(1);});
 assert.equal(await mark('va').first().getAttribute('stroke'),'#d97706');
 const scopes=await page.evaluate(m=>({
  pkg:Array.from(issueScopeIds(m,'element','pkg')),
  diagram:Array.from(issueScopeIds(m,'diagram','d')),
  relation:Array.from(issueScopeIds(m,'relation','r')),
  categories:[ruleCategoryCode({ruleCode:'INT-001'}),ruleCategoryCode({ruleCode:'mine'}),ruleCategoryCode({ruleCode:'mine',category:'ACT'})]
 }),model);
 assert.ok(scopes.pkg.includes('a')&&scopes.pkg.includes('r')&&!scopes.pkg.includes('outside'));
 assert.ok(scopes.diagram.includes('a')&&scopes.diagram.includes('edge')&&!scopes.diagram.includes('outside-view'));
 assert.ok(!scopes.relation.includes('a'));
 assert.deepEqual(scopes.categories,['INT','CUSTOM','ACT']);
 const cycle={elements:[{id:'a',ownerId:'b',childrenIds:['b']},{id:'b',ownerId:'a'}]};
 assert.deepEqual((await page.evaluate(m=>Array.from(issueScopeIds(m,'element','a')),cycle)).sort(),['a','b']);
 assert.deepEqual(errors,[]);
 await page.evaluate(()=>window.markTest.issues([{elementId:'a',severity:'ERROR'}]));
 await page.screenshot({path:path.resolve(__dirname,'../../_work/mbse-marks-regression.png')});
 await page.goto('http://mbse.test/rule.html');
 await page.locator('.rule-item-row').first().waitFor();
 assert.equal(await page.locator('.rule-category-heading').count(),3);
 const ruleSwitch=page.locator('.rule-status-switch[data-id="1"]');
 await page.locator('.rule-item-row[data-id="1"]').click();
 await page.locator('.chk-row[data-id="2"]').check();
 let statusCalls=0, failStatus=false;
 await page.route('http://mbse.test/api/rules/1/status',async route=>{
  statusCalls++;
  assert.equal(route.request().method(),'PUT');
  const enabled=route.request().postDataJSON().enabled;
  await new Promise(resolve=>setTimeout(resolve,180));
  return route.fulfill({json:failStatus?{success:false,message:'模拟保存失败'}:{success:true,data:{id:1,enabled}}});
 });
 assert.equal(await ruleSwitch.getAttribute('aria-checked'),'true');
 await ruleSwitch.click();
 assert.equal(await ruleSwitch.isDisabled(),true);
 await page.waitForFunction(()=>document.querySelector('.rule-status-switch[data-id="1"]').getAttribute('aria-checked')==='false');
 assert.equal(await page.locator('.chk-row[data-id="2"]').isChecked(),true);
 assert.match(await page.locator('#rule-detail-body').innerText(),/已停用/);
 await ruleSwitch.focus(); await page.keyboard.press('Space');
 await page.waitForFunction(()=>document.querySelector('.rule-status-switch[data-id="1"]').getAttribute('aria-checked')==='true');
 failStatus=true;
 await ruleSwitch.click();
 await page.waitForFunction(()=>!document.querySelector('.rule-status-switch[data-id="1"]').disabled);
 assert.equal(await ruleSwitch.getAttribute('aria-checked'),'true');
 assert.equal(statusCalls,3);
 assert.match(await page.locator('#rule-detail-body').innerText(),/已启用/);
 await page.locator('.chk-row[data-id="2"]').uncheck();
 console.log('PASS: inline rule switch mouse/keyboard, persistence API, pending lock, error rollback, detail and bulk-selection isolation');
 const toggle=page.locator('.rule-category-toggle[data-category=INT]');
 await toggle.click();
 assert.equal(await toggle.getAttribute('aria-expanded'),'false');
 assert.equal(await page.locator('.rule-item-row[data-category=INT]').isVisible(),false);
 await toggle.click();
 assert.equal(await page.locator('.rule-item-row[data-category=INT]').isVisible(),true);
 await page.locator('.chk-row[data-id="1"]').check();
 await page.locator('.chk-row[data-id="2"]').check();
 let deletedIds;
 await page.route('http://mbse.test/api/rules/batch/delete', async route=>{deletedIds=route.request().postDataJSON().ids;return route.fulfill({json:{success:true,data:2,message:'删除成功'}});});
 await page.locator('#btn-delete').click();
 await page.locator('[data-ask=ok]').click();
 await page.waitForFunction(()=>document.querySelector('#batch-sel-info').textContent.includes('0'));
 assert.deepEqual(deletedIds,[1,2]);
 await page.locator('#filt-category').selectOption('INT');
 await page.waitForFunction(()=>document.querySelectorAll('.rule-item-row').length===1);
 assert.match(await page.locator('#rule-body').innerText(),/INT-001/);
 assert.match(await page.locator('.rule-category-heading').innerText(),/端口与接口/);
 await page.screenshot({path:path.resolve(__dirname,'../../_work/mbse-rules-regression.png')});
 await page.evaluate(m=>{localStorage.setItem('sysml.currentModel',JSON.stringify(m));localStorage.setItem('sysml.lastResult',JSON.stringify({modelId:m.id,issues:[
 {elementId:'a',severity:'ERROR',ruleCode:'GEN-001',message:'A 名称测试'},
 {elementId:'outside',severity:'ERROR',ruleCode:'GEN-001',message:'其他包问题'},
 {elementId:'b',severity:'WARNING',ruleCode:'GEN-002',message:'B 测试'},
 {elementId:'r',severity:'ERROR',ruleCode:'STR-001',message:'关联测试'}
 ]}));},model);
 await page.goto('http://mbse.test/result.html');
 await page.locator('#issues-body tr[data-idx]').first().waitFor();
 assert.equal(await page.locator('#issues-body tr[data-idx]').count(),4);
 await page.locator("#tree-wrap li[data-id='pkg'] > .tw").click();
 assert.equal(await page.locator('#issues-body tr[data-idx]').count(),3);
 await page.locator('#issue-sev').selectOption('ERROR');
 assert.equal(await page.locator('#issues-body tr[data-idx]').count(),2);
 assert.deepEqual(await page.locator('#issues-body tr[data-idx]').evaluateAll(rows=>rows.map(r=>r.dataset.idx)),['0','3']);
 // Normal mode replaces the selected scope without showing checkboxes.
 await page.locator("#tree-wrap li[data-id='a'] > .tw").click();
 assert.equal(await page.locator('#issues-body tr[data-idx]').count(),1);
 await page.locator('#tree-filter-clear').click();
 assert.equal(await page.locator('#issues-body tr[data-idx]').count(),3);
 await page.screenshot({path:path.resolve(__dirname,'../../_work/mbse-results-regression.png')});
 assert.deepEqual(errors,[]);
 console.log('PASS: rule library group/filter and results tree + severity intersection preserve original issue indices');
 await page.goto('http://mbse.test/');
 const treeCases=await page.evaluate(()=>{
  function check(m,id){
   const wrap=document.querySelector('#tree-wrap');
   wrap.innerHTML=buildTree(m); TREE.expanded.clear(); wrap.innerHTML=buildTree(m);
   if(!revealTreeItem(wrap,'element',id))throw new Error('Cannot reveal '+id);
   const row=wrap.querySelector('li.select');
   if(!row||row.dataset.id!==id)throw new Error('Wrong tree selection '+id);
   for(let p=row.parentElement;p&&p!==wrap;p=p.parentElement){
    if(p.matches('li.folder')&&!p.classList.contains('open'))throw new Error('Collapsed ancestor '+id);
   }
  }
  const root={id:'root',metaClass:'uml:Model',childrenIds:['pkg']};
  const pkg={id:'pkg',metaClass:'uml:Package',childrenIds:['assoc-a','assoc-b']};
  const role={id:'role',metaClass:'uml:Property',ownerId:'assoc-a'};
  const rels=[{id:'assoc-a',metaClass:'uml:Association',childrenIds:['role']},{id:'assoc-b',metaClass:'uml:Association'}];
  check({id:'grouped-roles',elements:[root,pkg,role],relations:rels},'role');
  check({id:'single-root-relation',elements:[{...root,childrenIds:['assoc-a']},role],relations:[rels[0]]},'role');
  check({id:'orphan-role',elements:[{...root,childrenIds:[]},role],relations:[{...rels[0],relationOrigin:'diagram'}]},'role');
  return 3;
 });
 assert.equal(treeCases,3);
 console.log('PASS: relation descendants reveal through grouped, single model-root and orphan ancestors');
 for (const fixture of ['model.json','navigation-spacecraft.json']) {
  const real=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../_work',fixture),'utf8'));
  await page.goto('http://mbse.test/');
  await page.evaluate(m=>window.markTest.load(m),real);
  const revealed=await page.evaluate(()=>{
   const reported=new Set(['_2026x_4680178_1784721194672_155028_3050','_2026x_4680178_1784721194672_49499_3057']);
   const candidates=TREE.nodes.filter(n=>n.kind==='element'&&n.parent>=0&&TREE.nodes[n.parent].kind==='relation');
   const targets=candidates.filter(n=>reported.has(n.o.id)).concat(candidates.filter(n=>!reported.has(n.o.id)).slice(0,12));
   for(const n of targets){
    TREE.expanded.clear();
    if(!revealTreeItem(document.querySelector('#tree-wrap'),n.kind,n.o.id))throw new Error('Real relation child not found '+n.o.id);
    const row=document.querySelector('#tree-wrap li.select');
    if(!row||row.dataset.id!==n.o.id)throw new Error('Wrong selected role '+n.o.id);
   }
   return targets.length;
  });
  console.log(`PASS real fixture ${fixture}: ${revealed} relation children located from collapsed tree`);
  let edges=0,semantic=0,ports=0;
  for (const d of real.diagrams) {
   const counts=await page.evaluate(id=>{
    window.markTest.open(id);
    const groups=Array.from(document.querySelectorAll('#viewer-svg g[data-kind=relation][data-vid]')).filter(g => !g.parentElement.closest('g[data-vid]'));
    let semantic=0;
    for(const g of groups) {
     window.markTest.select('relation',g.dataset.eid);
     if(!g.querySelector('.diagram-status-mark')) throw new Error('Missing line mark '+g.dataset.vid);
     if(g.dataset.semanticId) {
      window.markTest.select('relation',g.dataset.semanticId);
      if(!g.querySelector('.diagram-status-mark')) throw new Error('Missing semantic mark '+g.dataset.semanticId);
      semantic++;
     }
    }
    return {edges:groups.length,semantic};
   },d.id);
   edges+=counts.edges;semantic+=counts.semantic;
  }
  console.log(`PASS real fixture ${fixture}: ${real.diagrams.length} diagrams, ${edges} drawn edges selectable, ${semantic} semantic mappings verified`);
 }
 console.log('PASS: black selections, semantic and diagram edges, persistent red errors, toggle, camera, scope isolation/cycles, rule categories, branding; no browser exceptions');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
