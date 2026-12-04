const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const sandbox={module:{exports:{}}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../main/resources/static/js/diagram-layout.js'),'utf8'),sandbox);
const raw=sandbox.module.exports;
const g=Object.fromEntries(Object.entries(raw).map(([k,fn])=>[k,(...args)=>JSON.parse(JSON.stringify(fn(...args)))]));
const original=[{x:100,y:100},{x:200,y:100},{x:200,y:200},{x:300,y:200}];
test('orthogonal edits keep their endpoints and never mutate source',()=>{
 const before=JSON.stringify(original);
 for(const dx of [-250,-10,0,15,250])for(const dy of [-200,-5,0,25,200]){
  const d={x:dx,y:dy};
  for(let i=0;i<original.length-1;i++){
   const p=g.segment(original,i,d);assert.ok(g.orthogonal(p));assert.deepEqual(p[0],original[0]);assert.deepEqual(p.at(-1),original.at(-1));
  }
  for(let i=1;i<original.length-1;i++){
   const p=g.bend(original,i,d);assert.ok(g.orthogonal(p));assert.deepEqual(p[0],original[0]);assert.deepEqual(p.at(-1),original.at(-1));
  }
  const p=g.follow(original,d,{x:0,y:0});assert.ok(g.orthogonal(p));assert.deepEqual(p[0],{x:100+dx,y:100+dy});assert.deepEqual(p.at(-1),original.at(-1));
 }
 assert.equal(JSON.stringify(original),before);
});
test('straight and redundant paths gain elbows only during edits',()=>{
 for(const ps of [[{x:0,y:0},{x:10,y:0}],[{x:0,y:0},{x:5,y:0},{x:10,y:0}],[{x:0,y:0},{x:0,y:10}]]){
  const p=g.follow(ps,{x:2,y:3},{x:0,y:0});assert.ok(g.orthogonal(p));assert.deepEqual(p.at(-1),ps.at(-1));
 }
 assert.deepEqual(g.follow(original,{x:4,y:7},{x:4,y:7}),original.map(p=>({x:p.x+4,y:p.y+7})));
});
test('diagonals remain diagonals and endpoint projection stays on the original outline',()=>{
 assert.deepEqual(g.follow([{x:0,y:0},{x:10,y:20}],{x:2,y:3},{x:0,y:0}),[{x:2,y:3},{x:10,y:20}]);
 const b={x:10,y:20,w:100,h:80};
 for(const p of [{x:50,y:50},{x:-100,y:1000},{x:110,y:70}]){
  const q=g.outline(p,b);assert.ok(q.x>=10&&q.x<=110&&q.y>=20&&q.y<=100);assert.ok(q.x===10||q.x===110||q.y===20||q.y===100);
 }
});
test('segments slide attached ends on their original faces before adding elbows',()=>{
 const ps=[{x:320,y:210},{x:520,y:210}],boxes=[{x:120,y:150,w:200,h:160},{x:520,y:150,w:160,h:120}];
 assert.deepEqual(g.segment(ps,0,{x:90,y:40},boxes),[{x:320,y:250},{x:520,y:250}]);
 for(const dy of [-200,-60,-20,20,60,100,300]){
  const p=g.segment(ps,0,{x:999,y:dy},boxes);assert.ok(g.orthogonal(p));
  assert.equal(p[0].x,320);assert.equal(p.at(-1).x,520);
  assert.ok(p[0].y>=150&&p[0].y<=310);assert.ok(p.at(-1).y>=150&&p.at(-1).y<=270);
  assert.ok(p[1].x>p[0].x,'leave source towards its outside');
  assert.ok(p.at(-2).x<p.at(-1).x,'enter target from its outside');
 }
 assert.deepEqual(ps,[{x:320,y:210},{x:520,y:210}]);
});
test('bend movement, deliberate insertion and removal retain right angles and endpoints',()=>{
 const ps=[{x:0,y:0},{x:120,y:0}],added=g.insert(ps,0,{x:50,y:0});
 assert.ok(added.length>2);assert.ok(g.orthogonal(added));assert.deepEqual(added[0],ps[0]);assert.deepEqual(added.at(-1),ps.at(-1));
 const removed=g.remove(added,2);assert.deepEqual(removed,ps);
 const vertical=[{x:0,y:0},{x:0,y:100}],v=g.insert(vertical,0,{x:0,y:45});assert.ok(g.orthogonal(v));assert.deepEqual(g.remove(v,2),vertical);
 const diagonal=[{x:0,y:0},{x:100,y:100}],d=g.insert(diagonal,0,{x:60,y:35});assert.deepEqual(d,[diagonal[0],{x:60,y:35},diagonal[1]]);assert.deepEqual(g.remove(d,1),diagonal);
 assert.deepEqual(g.remove(ps,0),ps);assert.deepEqual(g.remove(ps,1),ps);
 const boxes=[{x:0,y:0,w:100,h:100},{x:200,y:100,w:100,h:100}];
 for(const delta of [{x:5,y:7},{x:-150,y:-200},{x:300,y:250}]){
  const p=g.bend([{x:100,y:50},{x:200,y:50},{x:200,y:150}],1,delta,boxes);assert.ok(g.orthogonal(p));
 }
});
test('snapping has an explicit tolerance and axes and does not move source candidates',()=>{
 const candidates=[{x:100,y:200},{x:180,y:250}],before=JSON.stringify(candidates);
 assert.deepEqual(g.snap({x:103,y:197},candidates,6).point,{x:100,y:200});
 assert.deepEqual(g.snap({x:107,y:197},candidates,6).point,{x:107,y:200});
 assert.deepEqual(g.snap({x:103,y:197},candidates,6,{x:false,y:true}).point,{x:103,y:200});
 assert.equal(JSON.stringify(candidates),before);
});
test('endpoints can change attachment faces while preserving a normal departure',()=>{
 const ps=[{x:100,y:50},{x:250,y:50}],box={x:0,y:0,w:100,h:100};
 const p=g.endpoint(ps,0,{x:40,y:-20},box);assert.deepEqual(p[0],{x:40,y:0});assert.ok(g.orthogonal(p));assert.equal(p[1].x,40);assert.ok(p[1].y<0);
});
