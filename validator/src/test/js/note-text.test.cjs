const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../main/resources/static/js');
let app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + 'globalThis.profile = { shapeSvg, mdCommentLines, mdCommentText, setModel: m => { currentModel = m; } }; })();';
const stub = () => ({ style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, contains() { return false; } },
    addEventListener() {}, insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() {} });
const storage = { getItem() { return null; }, setItem() {} };
const context = { console, document: { body: stub(), documentElement: stub(), getElementById() { return null; }, addEventListener() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, createElement: stub }, localStorage: storage, sessionStorage: storage,
    navigator: { language: 'zh-CN' }, location: { pathname: '/index.html' }, setTimeout, clearTimeout, setInterval, clearInterval };
// Minimal DOMParser for the source HTML subset used by MagicDraw notes.
const decode = s => String(s).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
function parseHtml(html) {
    const clean = String(html).replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '');
    const tokens = clean.match(/<[^>]+>|[^<]+/g) || [];
    const body = { nodeType: 1, tagName: 'BODY', childNodes: [], getAttribute() { return null; } };
    const stack = [body];
    for (const token of tokens) {
        if (token[0] !== '<') {
            stack[stack.length - 1].childNodes.push({ nodeType: 3, nodeValue: decode(token), childNodes: [] });
            continue;
        }
        const match = /^<\/?([a-z][\w-]*)([^>]*)>/i.exec(token);
        if (!match) continue;
        const tag = match[1].toLowerCase();
        if (token[1] === '/') { if (stack.length > 1) stack.pop(); continue; }
        const attrs = {};
        const re = /([:\w-]+)\s*=\s*"([^"]*)"/g;
        let pair;
        while ((pair = re.exec(match[2]))) attrs[pair[1].toLowerCase()] = decode(pair[2]);
        const node = { nodeType: 1, tagName: tag.toUpperCase(), childNodes: [], getAttribute(name) { return attrs[name.toLowerCase()] ?? null; } };
        stack[stack.length - 1].childNodes.push(node);
        if (!/^(br|img|input)$/.test(tag)) stack.push(node);
    }
    return { body };
}
context.DOMParser = function () { return { parseFromString: source => parseHtml(source) }; };
context.window = context; context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'common.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'diagram-layout.js'), 'utf8'), context);
vm.runInContext(app, context);
const P = context.profile;

const html = (body) => '<html><head><style>p {padding:0px; margin:0px;}</style></head><body>' + body + '</body></html>';

test('explicit empty paragraphs survive as blank lines', () => {
    const lines = P.mdCommentLines(html('<p>Alpha</p><p>&#160;</p><p>Beta</p>'), 400, 11);
    assert.equal(lines.length, 3, 'blank paragraph must consume a line');
    assert.equal(lines[0].map(r => r.text).join(''), 'Alpha');
    assert.equal(lines[1].length, 0);
    assert.equal(lines[2].map(r => r.text).join(''), 'Beta');
});

test('source inline font-size is carried as a run and drawn, not guessed from a CSS standard', () => {
    const lines = P.mdCommentLines(html('<p><span style="font-size:14pt;">Copyright</span></p>'), 400, 11);
    assert.equal(lines[0][0].pt, 14, '14pt -> 14px is the native SVG mapping');
    const svg = P.mdCommentText(html('<p><span style="font-size:14pt;">Copyright</span></p>'), 0, 0, 400, 11, 13, lines);
    assert.match(svg, /font-size="14"/);
});

test('mixed-size paragraph wraps using each run painted size, not the base size', () => {
    const source = html('<p><span style="font-size:14pt;">AAAAA BBBBB CCCC</span></p>');
    // 16 word/space tokens x 14px = 224 > 200 -> two lines; at the old base 11px it was 176 and stayed one.
    const rows = P.mdCommentLines(source, 200, 11, (text, size) => (size || 11) * text.length);
    assert.equal(rows.length, 2);
    assert.ok(rows.every(row => row.every(run => run.pt === 14)));
});

test('baselines follow painted run size: 14px -> 17px, 18px -> 22px, undeclared 11px -> 13px', () => {
    const ys = source => (P.mdCommentText(source, 0, 0, 400, 11, 13,
        P.mdCommentLines(source, 400, 11)).match(/<text[^>]*y="([\d.]+)"/g) || [])
        .map(s => Number(/y="([\d.]+)"/.exec(s)[1]));
    const y14 = ys(html('<p><span style="font-size:14pt;">A</span></p><p><span style="font-size:14pt;">B</span></p>'));
    assert.deepEqual(y14, [0, 17], 'native 14px body lines are 17px apart');
    const y18 = ys(html('<p><span style="font-size:18pt;">A</span></p><p><span style="font-size:18pt;">B</span></p>'));
    assert.deepEqual(y18, [0, 22]);
    const yDefault = ys(html('<p>A</p><p>B</p>'));
    assert.deepEqual(yDefault, [0, 13], 'undeclared runs keep the legacy 11/13 spacing');
});

test('source Note name stays on one line without WRAP_WORDS', () => {
    P.setModel({ elements: [], relations: [], diagrams: [], views: [] });
    const view = { id: 'v', modelElementId: 'missing', kind: 'Note', modelElementScope: 'diagram', bounds: '42,42,55,36', style: { mdSourceText: 'Figure 2.1' } };
    const svg = P.shapeSvg(view);
    assert.equal((svg.match(/Figure 2\.1/g) || []).length, 1, 'the source note name stays as one unwrapped string');
    assert.equal((svg.match(/<text\b/g) || []).length, 1, 'one text line');
});

test('explicit WRAP_WORDS on a source Note keeps wrapping', () => {
    P.setModel({ elements: [], relations: [], diagrams: [], views: [] });
    const view = { id: 'v', modelElementId: 'missing', kind: 'Note', modelElementScope: 'diagram', bounds: '42,42,55,36',
        style: { mdSourceText: 'Figure 2.1', mdDisplayProperties: '{"WRAP_WORDS":"true"}' } };
    const svg = P.shapeSvg(view);
    assert.ok((svg.match(/<text\b/g) || []).length >= 2, 'WRAP_WORDS=true keeps the old wrapping path');
});

test('Comment body still wraps (not treated as a one-line source Note)', () => {
    P.setModel({ elements: [], relations: [], diagrams: [], views: [] });
    const view = { id: 'c', modelElementId: 'missing', kind: 'Comment', bounds: '42,42,55,60',
        style: { mdSourceText: 'A long comment body that must wrap across several visual lines' } };
    const svg = P.shapeSvg(view);
    assert.ok((svg.match(/<text\b/g) || []).length > 2, 'comment body is wrapped into several lines');
});
