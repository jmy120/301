// 续17 定向复核：Mission Context IBD 两个 gnd cmd & data i/f 端口的方向箭头。
// 真实数据来自 _work/spacecraft-20261202/full-08/final-16-ui-live-response.json，
// 原生事实来自 native/_17_0_5_ae502ce_1403991236771_12080_12776.svg（绿色双向箭头）。
// 16缓存缺新增方向元数据时仍不画；17生产者按类型传播补字段。禁止按名字/图号套箭头。
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../../main/resources/static/js');
let app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
app = app.slice(0, boundary) + 'globalThis.profile = { mdFlowPortDirectionSvg, setModel: m => { currentModel = m; } }; })();';
const stub = () => ({ style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, contains() { return false; } }, addEventListener() {}, insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() {} });
const storage = { getItem() { return null; }, setItem() {} };
const context = { console, document: { body: stub(), documentElement: stub(), getElementById() { return null; }, addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, createElement: stub }, localStorage: storage, sessionStorage: storage, navigator: { language: 'zh-CN' }, location: { pathname: '/index.html' }, setTimeout, clearTimeout, setInterval, clearInterval };
context.window = context; context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'common.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'diagram-layout.js'), 'utf8'), context);
vm.runInContext(app, context);
const P = context.profile;

const LIVE_PATH = path.resolve(__dirname, '../../../../_work/spacecraft-20261202/full-08/final-16-ui-live-response.json');
const live = fs.existsSync(LIVE_PATH) ? JSON.parse(fs.readFileSync(LIVE_PATH, 'utf8')).data : null;
const DIAGRAM = '_17_0_5_ae502ce_1403991236771_12080_12776';
// 空格 Craft 底边端口（用户给的 semanticId）与 Ground Station 顶边端口（连接器另一端）。
const SPACECRAFT_PORT = '_17_0_5_ae502ce_1404255825258_589871_13694';
const GROUND_STATION_PORT = '_18_0_1_ae502ce_1418486832391_748080_44270';

test('real Mission Context ports carry no direction field and no FlowPort stereotype', { skip: !live && 'optional external model fixture is not available' }, () => {
    for (const id of [SPACECRAFT_PORT, GROUND_STATION_PORT]) {
        const el = live.elements.find(e => e.id === id);
        assert.ok(el, 'semantic port present: ' + id);
        assert.equal(el.metaClass, 'uml:Port');
        assert.deepEqual(el.stereotypes, [], 'no SysML FlowPort qualification in parsed model');
        const view = live.views.find(v => v.diagramId === DIAGRAM && v.modelElementId === id);
        assert.ok(view, 'port view present in diagram');
        assert.equal(Object.prototype.hasOwnProperty.call(view.style || {}, 'mdFlowPortDirectionVisible'), false);
        assert.equal(Object.prototype.hasOwnProperty.call(view.style || {}, 'mdFlowPortDirection'), false);
        // 真实数据下前端必须保持无箭头：源字段不足，不能凭名字/图号猜方向。
        P.setModel(live);
        const [x, y, w, h] = String(view.bounds).split(',').map(Number);
        assert.equal(P.mdFlowPortDirectionSvg(view, x, y, w, h), '');
    }
});

test('unqualified arbitrary uml:Port with a direction-looking name still draws nothing', () => {
    const el = { id: 'gnd-cmd-data-if', metaClass: 'uml:Port', name: 'gnd cmd & data i/f', stereotypes: [] };
    const view = { id: 'v', modelElementId: el.id, style: { mdPortFrameBounds: '0,0,100,100' } };
    P.setModel({ elements: [el], relations: [], diagrams: [], views: [view] });
    // 没有 mdFlowPortDirectionVisible / mdFlowPortDirection，名字再像也不出箭头。
    assert.equal(P.mdFlowPortDirectionSvg(view, 0, 40, 15, 15), '');
});

test('qualified inout port still renders the opposing-arrow glyph when Java supplies real fields', () => {
    const el = { id: 'qualified', metaClass: 'uml:Port', stereotypes: [] };
    const view = {
        id: 'v', modelElementId: el.id,
        style: {
            mdFlowPortDirectionVisible: 'true',
            mdFlowPortDirection: 'inout',
            mdPortFrameBounds: '0,0,100,100',
            mdDisplayProperties: '{"SHOW_PORT_DIRECTION":"true"}'
        }
    };
    P.setModel({ elements: [el], relations: [], diagrams: [], views: [view] });
    const svg = P.mdFlowPortDirectionSvg(view, 0, 40, 15, 15);
    assert.match(svg, /data-flow-port-direction="inout"/);
    assert.equal((svg.match(/<path /g) || []).length, 1);
    assert.doesNotMatch(svg, /Z|fill="#000000"/, 'two open heads, not closed triangles');
    assert.match(svg, /fill="none" stroke="#5C9967"/, 'glyph follows the port pen');
    assert.match(svg, /d="M2,47L6,47M13,47L8,47M6,45L2,47L6,49M9,49L13,47L9,45"/);
    // 显示开关关闭时，合格端口也不画。
    view.style.mdDisplayProperties = '{"SHOW_PORT_DIRECTION":"false"}';
    assert.equal(P.mdFlowPortDirectionSvg(view, 0, 40, 15, 15), '');
});

test('native vertical inout glyph uses integer center and keeps custom pen', () => {
    const el={id:'p',metaClass:'uml:Port',stereotypes:[]};
    const view={id:'v',kind:'Port',modelElementId:'p',style:{mdFlowPortDirectionVisible:'true',mdFlowPortDirection:'inout',mdPortFrameBounds:'400,100,200,382'}};
    P.setModel({elements:[el],relations:[],diagrams:[],views:[view]});
    const svg=P.mdFlowPortDirectionSvg(view,514,475,15,15,'#123456');
    assert.match(svg,/d="M521,477L521,481M521,488L521,483M519,481L521,477L523,481M523,484L521,488L519,484"/);
    assert.match(svg,/fill="none" stroke="#123456"/);
    view.style.mdFlowPortDirection='in';
    assert.match(P.mdFlowPortDirectionSvg(view,514,475,15,15),/fill="#000000"/, 'existing single-direction glyph unchanged');
});
