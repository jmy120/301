import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSysmlXml } from '../../src/parser.ts';
import { serializeParsedModelModule } from '../../src/exporter.ts';

// Deliberate examples for the current GEN rules. Never modify the parser or rule definitions.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'examples/gen-rules');
fs.mkdirSync(out, { recursive: true });
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const attrs = values => Object.entries(values).filter(([,v]) => v !== undefined)
  .map(([k,v]) => ` ${k}="${escape(v)}"`).join('');
const element = (type, id, name, extra = {}, children = '') =>
  `<packagedElement${attrs({ 'xmi:type': `uml:${type}`, 'xmi:id': id, name, ...extra })}>${children}</packagedElement>`;
const rect = (x,y,w=100,h=60) => `${x},${y},${w},${h}`;
const points = pairs => pairs.map(p => p.join(',')).join(';') + ';';
const cases = [];
const boundaries = [];

function build(repaired) {
  const sections = [];
  let viewNumber = 0;
  const view = (type, model, bounds, extra = {}) => `<ownedDiagramElement${attrs({
    'xmi:type': type, 'xmi:id': `gen-view-${++viewNumber}`, modelElement: model, bounds, ...extra,
  })}/>`;
  function section(code, label, make, options = {}) {
    const key = code.replaceAll('-', '').toLowerCase();
    const semantic = [];
    const views = [];
    const diagram = `diagram-${key}`;
    const pkg = `package-${key}`;
    const id = suffix => `${key}-${suffix}`;
    const add = (suffix, name, box, type='Class', extra={}, children='') => {
      const eid = id(suffix);
      semantic.push(element(type,eid,name,extra,children));
      if (box) views.push(view(extra.stereotype || type,eid,box));
      return eid;
    };
    const link = (suffix, source, target, route, type='Association') => {
      const rid=id(suffix);
      semantic.push(element(type,rid,`${key}Link${suffix}`,{source,target}));
      views.push(view(type,rid,points(route)));
      return rid;
    };
    make({id,add,link,semantic,views,view,pkg,diagram});
    const diagramName = `${code} ${label}${options.boundary ? '' : repaired ? '（修复对照）' : '（故意违规）'}`;
    const xmlDiagram = `<ownedDiagram${attrs({ 'xmi:type':'Diagram','xmi:id':diagram,name:diagramName,
      diagramType:options.type || 'Block Definition Diagram',owner:pkg })}>${views.join('')}</ownedDiagram>`;
    sections.push(element('Package',pkg,`${code}_${label}`,{},semantic.join('')+xmlDiagram));
    const metadata = {code,label,diagramId:diagram,diagramName,packageId:pkg};
    if (!repaired && !options.boundary) cases.push(metadata);
    if (options.boundary) boundaries.push(metadata);
  }

  section('GEN-001','Block 与特化模块名称',({add})=>{
    add('block',repaired?'Pump':'',rect(60,80),'Class',{stereotype:'Block'});
    add('specialized',repaired?'PumpInterface':'',rect(300,80),'Class',{stereotype:'InterfaceBlock'});
  });
  section('GEN-002','同父级同类型重名',({add})=>{
    add('a','Engine',rect(60,80),'Class',{stereotype:'Block'});
    add('b',repaired?'BackupEngine':'Engine',rect(300,80),'Class',{stereotype:'Block'});
  });
  section('GEN-003','视图数量阈值',({add,link})=>{
    // The running rule counts referenced graphic line views too: 30+1 versus 29+1.
    const ids=[];
    for(let i=0;i<(repaired?29:30);i++) ids.push(add(`node${i+1}`,`Unit${i+1}`,
      rect(60+(i%5)*170,60+Math.floor(i/5)*100,120,60)));
    link('edge',ids[0],ids[1],[[180,90],[230,90]]);
  });
  section('GEN-004','需求文本描述',({add})=>{
    add('requirement','REQ_ResponseTime',rect(60,80,300,120),'Class',{
      stereotype:'Requirement', ...(repaired?{text:'从接收有效指令到返回确认消息的时间不超过 2 秒。'}:{}),
    });
  });
  section('GEN-005','完全重复的图形视图',({add,views,view})=>{
    const eid=add('unit','Controller',rect(60,80,120,70));
    views.push(view('Class',eid,repaired?rect(300,80,120,70):rect(60,80,120,70)));
  });
  section('GEN-006','空图',({add})=>{
    if(repaired) add('unit','Controller',rect(60,80,120,70));
  });
  section('GEN-007','独立元素明显重叠',({add})=>{
    add('a','Sensor',rect(60,80,120,70));
    add('b','Controller',repaired?rect(300,80,120,70):rect(130,100,120,70));
  });
  section('GEN-008','斜向折弯连线',({add,link})=>{
    const a=add('a','Source',rect(60,60));const b=add('b','Target',rect(360,60));
    link('edge',a,b,repaired?[[160,90],[250,90],[250,110],[360,110]]:[[160,90],[250,180],[360,90]]);
  });
  function ports(code,label,size,boundary=false){
    section(code,label,({id,semantic,views,view,link})=>{
      semantic.push(element('Interface',id('type'),'SignalInterface'));
      const child=element('Port',id('a'),'pInput',{type:id('type')})
        +element('Port',id('b'),'pOutput',{type:id('type')});
      semantic.push(element('Class',id('host'),'PortHost',{},child));
      views.push(view('Class',id('host'),rect(60,60,300,180)));
      views.push(view('Port',id('a'),rect(54,100,12,12)));
      views.push(view('Port',id('b'),rect(354,100,size,size)));
      link('edge',id('a'),id('b'),[[66,106],[354,106]],'Connector');
    },{boundary});
  }
  ports('GEN-009','同类端口尺寸',repaired?12:20);
  section('GEN-010','连线端点吸附',({add,link})=>{
    const a=add('a','Source',rect(60,60));const b=add('b','Target',rect(360,60));
    link('edge',a,b,repaired?[[160,90],[360,90]]:[[190,90],[330,90]]);
  });
  section('GEN-011','动作名称格式',({add,link})=>{
    const a=add('a',repaired?'loadModel':'Load_Model',rect(60,80,120,70),'OpaqueAction');
    const b=add('b','saveModel',rect(300,80,120,70),'OpaqueAction');
    link('edge',a,b,[[180,115],[300,115]],'ControlFlow');
  },{type:'Activity Diagram'});
  section('GEN-012','三个节点之间没有连线',({add,link})=>{
    const a=add('a','Input',rect(60,80,120,70));
    const b=add('b','Process',rect(230,80,120,70));
    add('c','Output',rect(400,80,120,70));
    if(repaired) link('edge',a,b,[[180,115],[230,115]]);
  });
  section('GEN-013','两条关系内部交叉',({add,link})=>{
    const l=add('left','LeftUnit',rect(60,220));const r=add('right','RightUnit',rect(460,220));
    const t=add('top','TopUnit',rect(260,40));const b=add('bottom','BottomUnit',rect(260,400));
    link('horizontal',l,r,[[160,250],[460,250]]);
    link('vertical',t,b,repaired?[[310,100],[620,100],[620,350],[310,350],[310,400]]:[[310,100],[310,400]]);
  });
  section('GEN-014','同排图形未对齐',({add,link})=>{
    const a=add('a','UnitA',rect(60,80,80,40));const b=add('b','UnitB',rect(220,80,80,40));
    add('c','UnitC',rect(380,repaired?80:87,80,40));
    link('edge',a,b,[[140,100],[220,100]]);
  });
  section('GEN-015','同排图形间距不一致',({add,link})=>{
    const a=add('a','UnitA',rect(60,80,80,40));const b=add('b','UnitB',rect(180,80,80,40));
    add('c','UnitC',rect(repaired?300:380,80,80,40));
    link('edge',a,b,[[140,100],[180,100]]);
  });

  if(repaired){
    section('BOUNDARY-01','不同命名空间与操作重载',({id,semantic,views,view})=>{
      semantic.push(element('Package',id('pa'),'SubsystemA',{},element('Class',id('ca'),'SharedName')));
      semantic.push(element('Package',id('pb'),'SubsystemB',{},element('Class',id('cb'),'SharedName')));
      semantic.push(element('Class',id('host'),'OperationsHost',{},
        element('Operation',id('op1'),'calculate')+element('Operation',id('op2'),'calculate')));
      semantic.push(element('Interface',id('interface'),'OperationsHost'));
      views.push(view('Class',id('ca'),rect(60,80)),view('Class',id('cb'),rect(300,80)));
    },{boundary:true});
    section('BOUNDARY-02','合法父子包含',({id,semantic,views,view})=>{
      semantic.push(element('Class',id('outer'),'Container',{},element('Class',id('inner'),'NestedClass')));
      views.push(view('Class',id('outer'),rect(60,60,300,220)),view('Class',id('inner'),rect(100,120)));
    },{boundary:true});
    section('BOUNDARY-03','小于百分之五的擦边重叠',({add})=>{
      add('a','UnitA',rect(60,80));add('b','UnitB',rect(159,80));
    },{boundary:true});
    section('BOUNDARY-04','三个共线点组成斜直线',({add,link})=>{
      const a=add('a','Source',rect(60,70));const b=add('b','Target',rect(360,270));
      link('edge',a,b,[[160,100],[260,200],[360,300]]);
    },{boundary:true});
    ports('BOUNDARY-05','端口尺寸相差两像素',14,true);
    section('BOUNDARY-06','连线点序与关系方向相反',({add,link})=>{
      const a=add('a','Source',rect(60,60));const b=add('b','Target',rect(360,60));
      link('edge',a,b,[[360,90],[160,90]]);
    },{boundary:true});
    section('BOUNDARY-07','端点吸附的两像素容差',({add,link})=>{
      const a=add('a','Source',rect(60,60));const b=add('b','Target',rect(360,60));
      link('edge',a,b,[[162,90],[358,90]]);
    },{boundary:true});
    section('BOUNDARY-08','动作特化类型的合法名称',({add,id,semantic})=>{
      semantic.push(element('Activity',id('activity'),'TargetActivity'));
      add('action','loadModel2',rect(60,80,160,70),'CallBehaviorAction',{behavior:id('activity')});
    },{boundary:true,type:'Activity Diagram'});
    section('BOUNDARY-09','同排对齐的两像素容差',({add,link})=>{
      const a=add('a','UnitA',rect(60,80,80,40));const b=add('b','UnitB',rect(220,81,80,40));
      add('c','UnitC',rect(380,82,80,40));link('edge',a,b,[[140,100],[220,100]]);
    },{boundary:true});
    section('BOUNDARY-10','间距差等于两像素',({add,link})=>{
      const a=add('a','UnitA',rect(60,80,80,40));const b=add('b','UnitB',rect(150,80,80,40));
      add('c','UnitC',rect(242,80,80,40));link('edge',a,b,[[140,100],[150,100]]);
    },{boundary:true});
    section('BOUNDARY-11','关系共用起点',({add,link})=>{
      const a=add('a','Source',rect(60,100));const b=add('b','TargetA',rect(280,100));
      const c=add('c','TargetB',rect(280,260));
      link('first',a,b,[[160,130],[280,130]]);
      link('second',a,c,[[160,130],[160,290],[280,290]]);
    },{boundary:true});
    section('BOUNDARY-12','对齐列的等间距',({add,link})=>{
      const a=add('a','UnitA',rect(100,60,80,40));const b=add('b','UnitB',rect(100,140,80,40));
      add('c','UnitC',rect(100,220,80,40));link('edge',a,b,[[140,100],[140,140]]);
    },{boundary:true});
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Handcrafted parser/validator demonstration fixture, not a MagicDraw project export. -->
<xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:uml="http://www.eclipse.org/uml2/5.0.0/UML" xmi:version="2.5">
<uml:Model xmi:id="gen-demo-${repaired?'fixed':'invalid'}" name="GEN通用规则${repaired?'修复与边界对照':'全部违规示例'}">
${sections.join('\n')}
</uml:Model>
</xmi:XMI>\n`.replaceAll('><','>\n<');
}

for(const [stem,repaired] of [['gen-all-invalid',false],['gen-fixed-and-boundaries',true]]){
  const xml=build(repaired);
  fs.writeFileSync(path.join(out,`${stem}.xml`),xml);
  const parsed=parseSysmlXml(xml,`${stem}.xml`);
  fs.writeFileSync(path.join(out,`${stem}.parsed.json`),JSON.stringify(parsed,null,2));
  fs.writeFileSync(path.join(out,`${stem}.parsed.js`),serializeParsedModelModule(parsed));
  console.log(JSON.stringify({file:`${stem}.xml`,statistics:parsed.statistics,parserIssues:parsed.issues}));
}
fs.writeFileSync(path.join(out,'case-manifest.json'),JSON.stringify({cases,boundaries},null,2));
console.log(`Wrote ${out}`);
