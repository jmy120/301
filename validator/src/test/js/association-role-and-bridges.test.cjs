const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../../main/resources/static/js/app.js'),'utf8');
function part(from,to){const a=source.indexOf(from),b=source.indexOf(to,a);assert.ok(a>=0&&b>a);return source.slice(a,b);}
const context=vm.createContext({});
vm.runInContext( part('    function associationEndMarkers(','    function edgeOf(')+
 part('    const MD_JUMP_R =','    // 完成所有改线后统一清理')+
 part('    function edgePathD(','    /* MagicDraw 画连接器箭头用的是')+
 '\nglobalThis.api={planJumps,edgePathD,associationEndMarkers,associationCrossesSvg};',context);
const api=context.api;
const edge=points=>({pts:points.map(([x,y])=>({x,y}))});

test('non-navigable crosses coexist with either diamond on either end',()=>{
 for(const kind of ['composite','shared'])for(const at of ['start','end']){
  const opposite=at==='start'?'end':'start';
  const result=api.associationEndMarkers([{at,aggregation:kind,navigable:'false'},{at:opposite,navigable:'false'}]);
  assert.equal(result[at==='start'?'tail':'marker'],'');
  assert.equal(result[at==='start'?'marker':'tail'],kind==='composite'?'mdDiamondFill':'mdDiamondOpen');
  assert.deepEqual(Array.from(result.nonNavigableEnds).sort(),['end','start']);
 }
});
test('per-role hidden navigation never removes its aggregation diamond',()=>{
 const result=api.associationEndMarkers([{at:'start',aggregation:'composite',navigable:'false'},
  {at:'end',navigable:'false',showNavigability:'false'}]);
 assert.deepEqual(Array.from(result.nonNavigableEnds),['start']);assert.equal(result.marker,'mdDiamondFill');
});
test('one-way navigation combines with a diamond and bidirectional navigation omits arrows',()=>{
 const ends=[{at:'start',aggregation:'shared',navigable:'false'},{at:'end',navigable:'true'}];
 assert.equal(api.associationEndMarkers(ends).marker,'mdDiamondOpenArrowOpen');
 assert.equal(api.associationEndMarkers(ends).nonNavigableEnds.length,0,'one-way association has no crosses');
 ends[0].navigable='true';assert.equal(api.associationEndMarkers(ends).marker,'mdDiamondOpen');
});
test('unknown navigation does not manufacture crosses or arrows',()=>{
 const result=api.associationEndMarkers([{at:'start',aggregation:'composite'},{at:'end'}]);
 assert.equal(result.tail,'');assert.equal(result.marker,'mdDiamondFill');
 assert.equal(result.nonNavigableEnds.length,0);
});
test('crosses sit beyond diamonds and follow a short orthogonal stub around its bend',()=>{
 const es={pen:'#000',tail:'mdDiamondFill',nonNavigableEnds:['start']};
 const straight=api.associationCrossesSvg({pts:[{x:0,y:0},{x:100,y:0}],es});
 assert.match(straight,/d="M20,-2L28,2M20,2L28,-2"/);
 const short=api.associationCrossesSvg({pts:[{x:0,y:0},{x:25,y:0},{x:25,y:100}],es});
 assert.match(short,/d="M27,6L23,14M23,6L27,14"/);
 const end=api.associationCrossesSvg({pts:[{x:0,y:0},{x:100,y:0}],es:{pen:'#000',marker:'mdDiamondOpen',nonNavigableEnds:['end']}});
 assert.match(end,/d="M80,2L72,-2M80,-2L72,2"/);
});
test('crossing creates a bridge on only the later edge without changing any route',()=>{
 const edges=[edge([[0,50],[100,50]]),edge([[50,0],[50,100]])],before=JSON.stringify(edges.map(e=>e.pts));
 api.planJumps(edges);assert.equal(edges[0].jumps.length,0);assert.equal(edges[1].jumps.length,1);
 assert.ok(api.edgePathD(edges[1]).includes('A'));assert.ok(!api.edgePathD(edges[0]).includes('A'));
 assert.equal(JSON.stringify(edges.map(e=>e.pts)),before);
});
test('diagonal intersections bridge while shared endpoints, T joins and overlaps do not',()=>{
 const diagonal=[edge([[0,50],[100,50]]),edge([[0,0],[100,100]])];api.planJumps(diagonal);assert.equal(diagonal[1].jumps.length,1);
 for(const pair of [
  [edge([[0,50],[100,50]]),edge([[50,0],[50,50]])],
  [edge([[0,50],[100,50]]),edge([[100,50],[100,100]])],
  [edge([[0,50],[100,50]]),edge([[30,50],[150,50]])]
 ]){api.planJumps(pair);assert.equal(pair[1].jumps.length,0);}
});
test('dense crossings merge bridges and recalculation removes obsolete crossings',()=>{
 const edges=[edge([[40,0],[40,100]]),edge([[45,0],[45,100]]),edge([[0,50],[100,50]])];
 api.planJumps(edges);assert.equal(edges[2].jumps.length,2);assert.equal((api.edgePathD(edges[2]).match(/A/g)||[]).length,1);
 edges[2].pts=[{x:0,y:120},{x:100,y:120}];api.planJumps(edges);assert.equal(edges[2].jumps.length,0);
});
