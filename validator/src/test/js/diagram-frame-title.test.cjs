const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.resolve(__dirname, '../../main/resources/static/js/app.js'), 'utf8');
const start = app.indexOf('    function mdTab('), end = app.indexOf('    // 图引用以', start);
assert.ok(start > 0 && end > start);
const context = vm.createContext({
    mdSourceTextW: (text, size, weight) => [...String(text)].reduce((width, ch) => width + size * (/[\u1100-\u11FF\u2E80-\u9FFF\uA960-\uA97F\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 1 : 0.56) * (weight === 'bold' ? 1.1 : 1), 0),
    mdPaint: value => value,
    esc: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
});
vm.runInContext(app.slice(start, end) + '\nglobalThis.renderTab = mdTab;', context);

function tabWidth(name, frameWidth = 400) {
    const html = context.renderTab(0, 0, frameWidth, name, '#000', '#fff');
    assert.match(html,/data-diagram-tab="true" d="M0,0H[\d.]+V12L[\d.]+,18H0Z/);
    assert.ok(html.includes('>'+context.esc(name)+'</text>'),'long titles retain their complete text');
    return Number(html.match(/d="M0,0H([\d.]+)/)[1]);
}

test('diagram frame title tab grows with the title instead of stopping at a fixed fraction', () => {
    assert.ok(tabWidth('Diagram') < tabWidth('distiller allocation of definition'));
    assert.ok(tabWidth('distiller allocation of definition') > 400 * 0.3);
});

test('diagram frame title tab never exceeds the original frame width', () => {
    assert.equal(tabWidth('a very long diagram title that exceeds its frame', 180), 180);
});

test('frame context underline preserves the complete title and escapes model text', () => {
    const svg=context.renderTab(0,0,600,'ibd Unit <A> [ Detail ]','#000','#fff','ibd','','Unit <A>');
    assert.match(svg,/<tspan text-decoration="underline">Unit &lt;A&gt;<\/tspan>/);
    assert.match(svg,/<tspan font-weight="bold">ibd<\/tspan> /);
    assert.equal(svg.replace(/<[^>]*>/g,''),'ibd Unit &lt;A&gt; [ Detail ]');
});

test('only an explicit diagram type prefix is bold and its width is measured', () => {
    for (const prefix of ['act','stm','ibd','bdd','par','sd']) {
        const title=prefix+' [Context] System [ Detail ]';
        const svg=context.renderTab(0,0,700,title,'#000','#fff',prefix);
        assert.ok(svg.includes('<tspan font-weight="bold">'+prefix+'</tspan> [Context] System [ Detail ]'));
        assert.equal(svg.replace(/<[^>]*>/g,''),title);
        const width=Number(svg.match(/d="M0,0H([\d.]+)/)[1]);
        assert.equal(width,Math.ceil(context.mdSourceTextW(title,11)+context.mdSourceTextW(prefix,11,'bold')-context.mdSourceTextW(prefix,11))+16);
        const narrow=context.renderTab(0,0,80,title,'#000','#fff',prefix);
        assert.match(narrow,/textLength="64" lengthAdjust="spacingAndGlyphs"/);
        assert.equal(narrow.replace(/<[^>]*>/g,''),title);
    }
    assert.doesNotMatch(context.renderTab(0,0,700,'act user diagram name','#000','#fff'),/font-weight/);
    assert.doesNotMatch(context.renderTab(0,0,700,'Unrelated title','#000','#fff','act'),/font-weight/);
});
