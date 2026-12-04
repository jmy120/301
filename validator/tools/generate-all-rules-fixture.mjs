import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSysmlXml } from '../../src/parser.ts';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const out=path.join(root,'examples/all-rules');
fs.mkdirSync(out,{recursive:true});
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const attrs=o=>Object.entries(o).filter(([,v])=>v!==undefined).map(([k,v])=>' '+k+'="'+esc(v)+'"').join('');
const el=(t,id,name,extra={},kids='')=>'<packagedElement'+attrs({'xmi:type':'uml:'+t,'xmi:id':id,name,...extra})+'>'+kids+'</packagedElement>';
let vn=0;
const v=(k,id,b)=>'<ownedDiagramElement'+attrs({'xmi:type':k,'xmi:id':'view-'+(++vn),modelElement:id,bounds:b})+'/>';
const d=(id,t,kids='',owner,name=id)=>'<ownedDiagram'+attrs({'xmi:type':'Diagram','xmi:id':id,name,diagramType:t,owner})+'>'+kids+'</ownedDiagram>';
const sections=[];
const pack=(id,name,xml)=>sections.push(el('Package',id,name,{},xml));
let x='';
x+=el('Class','block-blank','',{stereotype:'Block'});
x+=el('Class','duplicate-a','Duplicate',{stereotype:'Block'});
x+=el('Class','duplicate-b','Duplicate',{stereotype:'Block'});
x+=el('Class','requirement-empty','REQ_MissingText',{stereotype:'Requirement'});
x+=el('Interface','interface-bad','BadInterface');
x+=el('Port','port-blank','');
x+=el('Port','port-missing-type','wrongPort');
x+=el('Port','port-broken-type','pBroken',{type:'MISSING_PORT_TYPE'});
x+=el('Property','property-broken','brokenProperty',{type:'MISSING_PROPERTY_TYPE'});
x+=el('Class','cycle-a','CycleA',{stereotype:'Block'},el('Property','cycle-part-a','itsB',{aggregation:'composite',type:'cycle-b'}));
x+=el('Class','cycle-b','CycleB',{stereotype:'Block'},el('Property','cycle-part-b','itsA',{aggregation:'composite',type:'cycle-a'}));
x+=el('Dependency','dependency-a','',{source:'cycle-a',target:'cycle-b'});
x+=el('Dependency','dependency-b','',{source:'cycle-b',target:'cycle-a'});
x+=el('Generalization','generalization-a','',{source:'cycle-a',target:'cycle-b'});
x+=el('Generalization','generalization-b','',{source:'cycle-b',target:'cycle-a'});
x+=el('Include','include-self','',{source:'usecase-blank',target:'usecase-blank'});
x+=el('Connector','connector-missing','');
x+=el('Association','association-roles','',{source:'cycle-a',target:'cycle-b'},el('Property','role-blank','',{association:'association-roles',type:'cycle-a'}));
x+=el('Package','package-empty','EmptyPackage');
pack('pkg-common','01_通用与结构_故意违规',x);

x=el('Class','leaf-block','LeafBlock',{stereotype:'Block'});
x+=el('Class','outer-block','OuterBlock',{stereotype:'Block'});
x+=el('Class','inner-block','InnerBlock',{stereotype:'Block'});
x+=d('BDD_Empty','Block Definition Diagram');
x+=d('bad-bdd-name','Block Definition Diagram',v('Block','outer-block','40,40,300,240')+v('Block','inner-block','80,90,100,60')+v('Port','port-missing-type','400,80,16,16'));
x+=d('GEN_DuplicateOverlap','Block Definition Diagram',v('Block','outer-block','40,40,140,90')+v('Block','outer-block','40,40,140,90')+v('Block','inner-block','110,70,140,90'));
x+=d('GEN_DifferentPortSizes','Internal Block Diagram',v('Port','port-blank','40,40,12,12')+v('Port','port-missing-type','120,40,26,26'));
x+=el('Association','detached-association','',{source:'outer-block',target:'inner-block'});
x+=d('GEN_DiagonalDetachedEdge','Block Definition Diagram',v('Block','outer-block','40,40,100,60')+v('Block','inner-block','400,40,100,60')+v('Association','detached-association','200,200;260,260;340,200;'));
let many='';
for(let i=0;i<31;i++){const id='many-'+i;x+=el('Class',id,'Node'+i,{stereotype:'Block'});many+=v('Block',id,(40+(i%6)*150)+','+(40+Math.floor(i/6)*90)+',120,60');}
x+=d('BDD_TooManyDisconnected','Block Definition Diagram',many);
pack('pkg-bdd','02_模块定义图与几何_故意违规',x);

x=el('Class','part-type-no-port','PartTypeNoPort',{stereotype:'Block'});
x+=el('Class','ibd-host','IbdHost',{stereotype:'Block'},el('Property','part-untyped','badPart')+el('Property','part-no-port','wrongName',{type:'part-type-no-port',aggregation:'none'}));
x+=el('Connector','connector-nonport','',{source:'part-untyped',target:'part-no-port'});
x+=d('IBD_Empty','Internal Block Diagram');
x+=d('bad-ibd-name','Internal Block Diagram',v('Part','part-untyped','40,60,120,70')+v('Part','part-no-port','300,60,120,70')+v('Connector','connector-nonport','160,95;300,95;'),'ibd-host');
pack('pkg-ibd','03_内部块图_故意违规',x);

x=el('UseCase','usecase-blank','')+el('Actor','actor-alone','ExternalUser');
x+=el('Class','system-boundary','SystemBoundary');
x+=d('USE_Empty','Use Case Diagram');
x+=d('USE_WrongBoundary','Use Case Diagram',v('SystemBoundary','system-boundary','200,40,300,240')+v('UseCase','usecase-blank','40,100,120,70')+v('Actor','actor-alone','300,100,40,90'));
pack('pkg-use','04_用例图_故意违规',x);

x=el('Activity','activity-main','ActivityMain',{},
el('OpaqueAction','action-blank','')+el('OpaqueAction','action-bad','Bad_Action')+el('OpaqueAction','action-target-a','targetA')+el('OpaqueAction','action-target-b','targetB')+
el('CallBehaviorAction','call-missing','callMissing',{behavior:'MISSING_ACTIVITY'})+el('InitialNode','activity-initial','Initial')+el('ActivityFinalNode','activity-final','Final')+
el('ControlFlow','flow-a','',{source:'action-bad',target:'action-target-a',trigger:'event-test'})+el('ControlFlow','flow-b','',{source:'action-bad',target:'action-target-b'})+el('ControlFlow','flow-final-out','',{source:'activity-final',target:'action-target-a'}));
x+=el('SignalEvent','event-test','TestEvent');
x+=d('ACT_Empty','Activity Diagram');
x+=d('ACT_BadTopology','Activity Diagram',v('InitialNode','activity-initial','60,280,16,16')+v('Action','action-bad','40,130,120,60')+v('ActivityFinalNode','activity-final','60,40,20,20')+v('Action','action-blank','300,130,120,60')+v('CallBehaviorAction','call-missing','300,250,120,60')+v('Action','action-target-a','530,130,120,60')+v('Action','action-target-b','530,250,120,60')+v('ControlFlow','flow-a','160,160;530,160;')+v('ControlFlow','flow-b','160,170;220,170;220,280;530,280;')+v('ControlFlow','flow-final-out','80,50;590,50;590,130;'),'activity-main');
pack('pkg-act','05_活动图_故意违规',x);

x=el('Interaction','interaction-main','InteractionMain',{},el('Lifeline','lifeline-a','Sender')+el('Lifeline','lifeline-b','Receiver')+el('Message','message-bad-name','BadMessage',{source:'lifeline-a',target:'lifeline-b'})+el('Message','message-missing-end','reqMissing',{source:'lifeline-a'})+el('Message','message-blank','',{source:'lifeline-a',target:'lifeline-b'}));
x+=d('SEQ_Empty','Sequence Diagram');
x+=d('SEQ_BadGeometry','Sequence Diagram',v('Lifeline','lifeline-a','80,80;100,350;')+v('Lifeline','lifeline-b','380,80;380,350;')+v('Message','message-bad-name','90,150;380,190;')+v('Message','message-blank','95,250;380,250;'),'interaction-main');
pack('pkg-seq','06_顺序图_故意违规',x);

x=el('StateMachine','sm-main','MainStateMachine',{},el('Region','sm-region','MainRegion',{},el('Pseudostate','sm-initial','Initial',{kind:'initial'})+el('FinalState','sm-final','Final')+el('State','state-blank','')+el('State','state-alone','IsolatedState')+el('Transition','transition-final-out','',{source:'sm-final',target:'state-blank'})));
x+=el('StateMachine','sm-other','OtherMachine',{},el('Region','other-region','OtherRegion',{},el('State','state-foreign','ForeignState')));
x+=d('STM_Empty','State Machine Diagram','','sm-main');
x+=d('STM_WrongNameAndTopology','State Machine Diagram',v('Pseudostate','sm-initial','60,300,16,16')+v('FinalState','sm-final','60,40,20,20')+v('State','state-blank','40,140,130,70')+v('State','state-alone','300,140,130,70')+v('State','state-foreign','520,140,130,70')+v('Transition','transition-final-out','80,50;105,50;105,140;'),'sm-main');
pack('pkg-stm','07_状态机图_故意违规',x);
pack('pkg-other','08_需求参数包图_故意违规',d('REQ_Empty','Requirement Diagram')+d('PAR_Empty','Parametric Diagram')+d('PKG_Empty','Package Diagram'));

const xml='<?xml version="1.0" encoding="UTF-8"?>\n<!-- Deliberately invalid coverage fixture, not an engineering model. -->\n<xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:uml="http://www.eclipse.org/uml2/5.0.0/UML" xmi:version="2.5">\n<uml:Model xmi:id="all-rules-root" name="全部内置规则测试模型_故意违规">\n'+sections.join('\n')+'\n</uml:Model>\n</xmi:XMI>\n';
fs.writeFileSync(path.join(out,'all-rules-invalid.xml'),xml.replaceAll('><','>\n<'));
const model=parseSysmlXml(xml,'all-rules-invalid.xml');
fs.writeFileSync(path.join(out,'all-rules-invalid.parsed.json'),JSON.stringify(model,null,2));
console.log(JSON.stringify(model.statistics));
console.log('Wrote '+out);
