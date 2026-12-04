const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '../src/main/resources/static');
const model = {id:'scope',source:{fileName:'scope'},elements:[
 {id:'p',name:'包一',metaClass:'uml:Package',childrenIds:['a']},
 {id:'a',name:'对象A',metaClass:'uml:Class',ownerId:'p'},
 {id:'q',name:'包二',metaClass:'uml:Package',childrenIds:['b']},
 {id:'b',name:'对象B',metaClass:'uml:Class',ownerId:'q'},
 {id:'c',name:'对象C',metaClass:'uml:Class'}],relations:[],diagrams:[],views:[]};
const result={modelId:'scope',issues:['a','b','c'].map((id,i)=>({elementId:id,severity:i===1?'WARNING':'ERROR',ruleCode:'GEN-001',message:id}))};
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try {
 const page=await browser.newPage({viewport:{width:1400,height:900}});
 const errors=[],pollFrames=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(({model,result})=>{
  localStorage.setItem('sysml.currentModel',JSON.stringify(model));localStorage.setItem('sysml.lastResult',JSON.stringify(result));
  window.__posted=[];const listeners=[];
  Object.defineProperty(window,'chrome',{value:{webview:{postMessage:raw=>window.__posted.push(JSON.parse(raw)),addEventListener:(n,cb)=>{if(n==='message')listeners.push(cb);},__reply:data=>listeners.forEach(cb=>cb({data}))}}});
 },{model,result});
 await page.route('http://workspace.test/**',async route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/harness.html')return route.fulfill({contentType:'text/html',body:'<body><script src="js/common.js"></script><iframe name="tasks" src="tasks.html" style="width:100%;height:400px"></iframe><iframe name="results" src="result.html" style="width:100%;height:900px"></iframe>'});
  if(u.pathname==='/__shell/poll'){pollFrames.push(route.request().frame().name());return route.fulfill({json:{js:[]}});}
  if(u.pathname==='/api/tasks')return route.fulfill({json:{success:true,data:{items:[{id:41,taskName:'导出',status:'SUCCESS',issueCount:3}],total:1}}});
  if(u.pathname==='/api/tasks/41')return route.fulfill({json:{success:true,data:{id:41,status:'SUCCESS',result}}});
  const file=path.join(root,u.pathname);
  return route.fulfill({status:fs.existsSync(file)?200:404,contentType:u.pathname.endsWith('.js')?'text/javascript':u.pathname.endsWith('.css')?'text/css':'text/html',body:fs.existsSync(file)?fs.readFileSync(file):''});
 });
 await page.goto('http://workspace.test/harness.html');
 const tasks=page.frameLocator('iframe[name=tasks]'),results=page.frameLocator('iframe[name=results]');
 await tasks.locator('#task-body [data-act=detail]').click();
 for(const [button,format] of [['#report-word','docx'],['#report-json','json']]){
  for(const outcome of ['success','cancel','failure']){
   await tasks.locator(button).click();
   await page.waitForFunction(()=>window.__posted.length>0);
   const request=await page.evaluate(()=>window.__posted.shift());assert.equal(request.url,'/api/tasks/41/report?format='+format);
   assert.equal(await tasks.locator(button).isDisabled(),true);
   await page.evaluate(({request,outcome})=>{const data={ok:outcome==='success',canceled:outcome==='cancel',error:outcome==='failure'?'测试失败':null};if(outcome==='cancel')window.__shellSaveResult(request.token,data);else window.chrome.webview.__reply({t:'saveFileResult',token:request.token,...data});},{request,outcome});
   await page.waitForFunction(button=>!document.querySelector('iframe[name=tasks]').contentDocument.querySelector(button).disabled,button);
  }
 }
 const rows=results.locator('#issues-body tr[data-idx]');
 assert.equal(await rows.count(),3);
 await rows.first().click();
 await results.locator('#tree-wrap li[data-id="a"].issue-located').waitFor();
 assert.equal(await rows.count(),3,'issue navigation must not change filtering');
 assert.equal(await results.locator('#tree-filter-label').innerText(),'全部对象');
 const scope=id=>results.locator('#tree-wrap li[data-id="'+id+'"] > .tw .result-scope-check');
 assert.equal(await results.locator('.result-scope-check').count(),0);
 await results.locator('#tree-wrap li[data-id="p"] > .tw').click();assert.equal(await rows.count(),1);
 await rows.first().click();
 await results.locator('#tree-wrap li[data-id="a"].issue-located').waitFor();
 assert.equal(await rows.count(),1);
 assert.match(await results.locator('#tree-filter-label').innerText(),/包一/);
 assert.equal(await results.locator('#tree-wrap li[data-id="p"].select').count(),1);
 await results.locator('#tree-search').fill('包一');await page.waitForTimeout(250);
 await results.locator('#tree-search').fill('');await page.waitForTimeout(250);
 assert.equal(await results.locator('#tree-wrap li[data-id="a"].issue-located').count(),1,'navigation highlight survives tree rebuild');
 await results.locator('#tree-wrap li[data-id="q"] > .tw').click();assert.equal(await rows.count(),1);
 assert.deepEqual(await rows.evaluateAll(rs=>rs.map(r=>r.dataset.idx)),['1']);
 await results.locator('#tree-filter-clear').click();
 await results.locator('#tree-filter-multi').click();
 await scope('p').check();assert.equal(await rows.count(),1);
 await results.locator('#tree-wrap li[data-id="p"] > .tw .toggle').click();
 assert.equal(await scope('a').isDisabled(),true);
 assert.equal(await scope('a').evaluate(node=>node.indeterminate),true);
 assert.equal(await rows.count(),1);
 await scope('q').check();assert.equal(await rows.count(),2);
 assert.deepEqual(await rows.evaluateAll(rs=>rs.map(r=>r.dataset.idx)),['0','1']);
 await results.locator('#tree-filter-multi').click();
 assert.equal(await results.locator('.result-scope-check').count(),0);
 assert.equal(await rows.count(),2);
 await results.locator('#tree-filter-multi').click();
 await results.locator('#issue-sev').selectOption('ERROR');assert.equal(await rows.count(),1);
 await results.locator('#issue-sev').selectOption('all');
 await results.locator('#tree-search').fill('包一');await page.waitForTimeout(250);
 assert.equal(await scope('p').isChecked(),true);
 await results.locator('#tree-search').fill('');await page.waitForTimeout(250);
 assert.equal(await scope('q').isChecked(),true);
 await scope('p').uncheck();assert.equal(await rows.count(),1);
 await results.locator('#tree-filter-clear').click();assert.equal(await rows.count(),3);
 if (!await scope('a').count()) await results.locator('#tree-wrap li[data-id="p"] > .tw .toggle').click();
 await scope('a').check();assert.equal(await rows.count(),1);
 await scope('p').check();assert.equal(await rows.count(),1);
 assert.equal(await results.locator('#tree-filter-selection summary').innerText(),'已选 1 项（含后代） · 查看 / 移除');
 await results.locator('#tree-filter-clear').click();
 await results.locator('#tree-filter-multi').click();
 await results.locator('#tree-wrap li[data-id="p"] > .tw').click();
 await results.locator('#tree-wrap li[data-id="q"] > .tw').click({modifiers:['Control']});
 assert.equal(await rows.count(),2);
 await results.locator('#tree-filter-selection summary').click();
 await results.locator('[data-remove-scope="element:p"]').click();assert.equal(await rows.count(),1);
 await results.locator('#tree-filter-clear').click();
 assert.equal(await page.frame({name:'tasks'}).evaluate(()=>window.__posted.length),0);
 assert.ok(pollFrames.length>0);assert.ok(pollFrames.every(name=>!name));assert.deepEqual(errors,[]);
 await page.screenshot({path:path.resolve(__dirname,'../../_work/workspace-export-multiscope.png')});
 console.log('PASS: embedded Word/JSON root routing, receipts, sole poller; multi-scope union, severity, indices, search and clear');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

