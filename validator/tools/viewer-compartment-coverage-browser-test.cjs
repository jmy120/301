const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {chromium} = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '../src/main/resources/static');
let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + `window.compartmentCoverage = model => {
 currentModel = model;
 const idx=elIndex(), failures=[], totals={classifiers:0, blockProperties:0, unresolvedRows:0, knownValueRows:0, hiddenValueCompartments:0};
 const contains=(rows,name)=>rows.some(row=>row===name || row.startsWith(name+' : ') || row.startsWith(name+' = '));
 for (const view of model.views || []) {
  const el=idx.get(String(view.modelElementId));
  if(!el || mdStyle(el,view.kind).shape!=='classifier')continue;
  totals.classifiers++;
  const comp=mdCompartments(el,view), p=mdSourceDisplay(view).properties;
  const hidden=key=>p[key]==='true';
  if(hidden('SUPPRESS_VALUES_COMPARTMENT')){totals.hiddenValueCompartments++;if(comp.values.length)failures.push({view:view.id,reason:'explicitly hidden values shown'});}
  if(hidden('SUPPRESS_PARTS_COMPARTMENT')&&comp.parts.length)failures.push({view:view.id,reason:'hidden parts shown'});
  if(hidden('SUPPRESS_CLASS_PORTS')&&comp.ports.length)failures.push({view:view.id,reason:'hidden ports shown'});
  const block=(el.stereotypes||[]).some(s=>/^block$/i.test(s));
  if(!block){if(comp.values.length)failures.push({view:view.id,reason:'ordinary class gained a values compartment'});continue;}
  const ordinaryHidden=hidden('SUPPRESS_PROPERTIES_COMPARTMENT') || (hidden('SUPPRESS_CLASS_ATTRIBUTES')&&p.SORT_SYSML_STYLE==='false');
  const sourceValues=new Set(mdSourceList(view,'mdValuePropertyIds').map(String));
  for(const id of el.childrenIds||[]){
   const child=idx.get(String(id));if(!child||!/(?:^|:)Property$/.test(child.metaClass||''))continue;
   totals.blockProperties++;
   const a=child.attributes||{}, type=a.type&&idx.get(String(a.type)), st=(child.stereotypes||[]).map(s=>String(s).toLowerCase());
   const explicitOther=st.some(s=>['part','partproperty','reference','referenceproperty','shared','constraintproperty'].includes(s));
   const knownValue=sourceValues.has(String(id))||st.includes('valueproperty')||!!(type&&(/(?:^|:)(DataType|PrimitiveType|Enumeration)$/.test(type.metaClass||'')||(type.stereotypes||[]).some(s=>/^valuetype$/i.test(s))));
   const unresolved=(!type||!type.metaClass)&&!a.association&&!explicitOther&&!knownValue;
   if(knownValue)totals.knownValueRows++;
   if(unresolved)totals.unresolvedRows++;
   if(!child.name)continue;
   if(knownValue&&!hidden('SUPPRESS_VALUES_COMPARTMENT')&&!contains(comp.values,child.name))failures.push({view:view.id,property:id,reason:'known value row lost'});
   if(unresolved&&!(ordinaryHidden&&hidden('SUPPRESS_VALUES_COMPARTMENT'))&&!contains([...comp.values,...comp.attrs],child.name))failures.push({view:view.id,property:id,reason:'unresolved row silently lost'});
  }
 }
 // Exercise full diagram rendering as well as classification; no DOM or model edits are needed.
 let diagrams=0;
 for(const d of model.diagrams||[]){
  const svg=buildDiagramSvg(d), doc=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">'+svg+'</svg>','image/svg+xml');
  if(doc.querySelector('parsererror'))failures.push({diagram:d.id,reason:'invalid diagram SVG'});
  diagrams++;
 }
 return {...totals,diagrams,failures};
}; })();`;

(async()=>{
 const inputs=process.argv.slice(2);
 assert.ok(inputs.length,'Supply real parsed-model JSON files; no user model names are embedded in the audit');
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:960}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://coverage.test/**',route=>{
   const name=new URL(route.request().url()).pathname;
   if(name.startsWith('/api/'))return route.fulfill({json:{data:[]}});
   const file=path.join(root,name==='/'?'index.html':name);
   if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
   let body=name==='/js/app.js'?app:fs.readFileSync(file,'utf8');
   if(name==='/')body=body.replace('<script src="js/workspace.js"></script>','');
   return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html',body});
  });
  await page.goto('http://coverage.test/');
  const results=[];
  for(const input of inputs)for(const mode of ['source','legacy-cache','json-without-display-settings']){
   const model=JSON.parse(fs.readFileSync(path.resolve(input),'utf8'));
   for(const view of model.views||[])if(view.style){
    if(mode!=='source')delete view.style.mdValuePropertyIds;
    if(mode==='json-without-display-settings')delete view.style.mdDisplayProperties;
   }
   const before=JSON.stringify(model);
   const result=await page.evaluate(model=>{
    const before=JSON.stringify(model),result=compartmentCoverage(model);
    return {...result,unchanged:before===JSON.stringify(model)};
   },model);
   assert.equal(JSON.stringify(model),before);
   assert.equal(result.unchanged,true,input+' '+mode+' mutated the model');
   assert.deepEqual(result.failures,[],input+' '+mode);
   results.push({input,mode,...result});
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',results,errors},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
