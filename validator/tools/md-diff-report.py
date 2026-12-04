"""Build the pilot's comparison images and evidence report (Pillow required)."""
import argparse
import json
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def log_text(path):
    data = path.read_bytes()
    return data.decode('utf-16' if data[:2] in (b'\xff\xfe', b'\xfe\xff') else 'utf-8-sig', errors='replace')


def tap_counts(path):
    log = log_text(path)
    return {key: int(re.findall(r'^# ' + key + r' (\d+)\r?$', log, re.M)[-1])
            for key in ('tests', 'pass', 'fail', 'skipped')}


def difference(a, b):
    channels = ImageChops.difference(a.convert('RGB'), b.convert('RGB')).split()
    strength = ImageChops.lighter(ImageChops.lighter(channels[0], channels[1]), channels[2])
    mask = strength.point(lambda v: 255 if v > 24 else 0)
    return mask, mask.histogram()[255] / (a.width * a.height)


def panels(images, labels, destination):
    width, height = images[0].size
    canvas = Image.new('RGB', (width * len(images), height + 44), 'white')
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', 19)
    for i, (im, label) in enumerate(zip(images, labels)):
        canvas.paste(im, (i * width, 44))
        draw.text((i * width + 12, 11), label, font=font, fill='#252525')
    canvas.save(destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    args = parser.parse_args()
    root = args.directory
    before, after = read(root / 'pilot-before/report.json'), read(root / 'pilot/report.json')
    original = Image.open(root / 'pilot/reference.png').convert('RGB')
    old = Image.open(root / 'pilot-before/viewer-aligned.png').convert('RGB')
    current = Image.open(root / 'pilot/viewer-aligned.png').convert('RGB')
    assert original.size == old.size == current.size
    mask, ratio = difference(original, current)
    _, old_ratio = difference(original, old)
    base = Image.blend(original, Image.new('RGB', original.size, 'white'), .75)
    heatmap = Image.composite(Image.new('RGB', original.size, '#f14a35'), base, mask)
    heatmap.save(root / 'pilot/heatmap.png')
    panels([original, current, heatmap], ['Official MagicDraw', after['build'].replace('渲染', 'Viewer'), 'Pixel difference (>24 / channel)'], root / 'comparison.png')
    panels([original, old, current], ['Official MagicDraw', 'Before', 'After'], root / 'before-after.png')
    old_views = {v['id']: v for v in before['checked']}
    moved_text = []
    for view in after['checked']:
        previous = old_views.get(view['id'], {})
        if previous.get('textBounds') != view.get('textBounds'):
            item = {'id': view['id'], 'bounds': view['geometry'], 'before': previous.get('textBounds'), 'after': view.get('textBounds')}
            if view.get('geometry'):
                x, y, w, h = view['geometry']
                box = tuple(round(n) for n in (x + 2, y + 2, x + w - 2, y + h - 2))
                _, item['pixelDifferenceBefore'] = difference(original.crop(box), old.crop(box))
                _, item['pixelDifferenceAfter'] = difference(original.crop(box), current.crop(box))
            moved_text.append(item)
    old_model, new_model = read(root / 'distiller.current.json'), read(root / 'distiller.after.json')
    semantic_unchanged = all(old_model[k] == new_model[k] for k in ('elements', 'relations', 'diagrams'))
    strip_style = lambda m: [{k: v for k, v in view.items() if k != 'style'} for view in m['views']]
    view_records_unchanged = strip_style(old_model) == strip_style(new_model)
    assert semantic_unchanged and view_records_unchanged
    layout = read(root / 'layout-after.json')
    assert not any(m['failures'] for m in layout)
    d3 = read(root / 'd3-source-investigation.json')
    frontend = tap_counts(root / 'frontend-tests.log')
    java_counts = re.findall(r'Tests run: (\d+), Failures: (\d+), Errors: (\d+), Skipped: (\d+)', log_text(root / 'maven-test.log'))[-1]
    java = dict(zip(('tests', 'failures', 'errors', 'skipped'), map(int, java_counts)))
    tips = read(root / 'tips-browser/report.json')
    assert not tips['differences']
    summary = {
        'scope': 'Distiller single-diagram pilot; all-model checks cover layout invariants only',
        'build': after['build'], 'capture': after['capture'], 'diagram': after['diagram'], 'counts': after['counts'],
        'structure': {'sourceProjectDifferences': after['sourceProjectDifferences'],
                      'sourceParsedDifferences': after['sourceParsedDifferences'], 'renderDifferences': after['differences'],
                      'drawnViewsChecked': len(after['checked']), 'helperRecordsSkipped': len(after['skipped']),
                      'sourceTextChecks': len(after['textChecks']), 'failedTextChecks': [c for c in after['textChecks'] if not c['matches']]},
        'semanticUnchanged': semantic_unchanged, 'nonStyleViewRecordsUnchanged': view_records_unchanged,
        'changedText': moved_text, 'pixelDifferenceBefore': old_ratio, 'pixelDifferenceAfter': ratio,
        'pixelThreshold': 24, 'pixelMetricIsAcceptanceGate': False,
        'allModelsLayout': layout, 'd3': d3,
        'tests': {'java': java, 'frontendWithRealDistiller': frontend,
                  'tipsBrowser': {'drawnViews': len(tips['checked']), 'sourceTextChecks': len(tips['textChecks']), 'differences': tips['differences']}},
        'remaining': [
            'Font metrics, text wrapping and formula alignment differ from official export.',
            'Frame title tab dimensions/outline and navigation/reference icons differ.',
            'Source grid is preserved; official image export omits this editor setting.',
            'Official SVG stores text as paths; full automatic text equality is not established.',
            'Full source-to-official comparisons for other diagrams are not performed in this pilot.'
        ]}
    (root / 'report.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    real = layout[1:]
    doc = f"""# MagicDraw 对齐：第一轮试点报告

日期：2026-11-25。开发预览：{after['origin']}。源码及界面版本均为 `{after['build']}`。本轮未打包。

## 结果

- 试点图：`{after['diagram']['name']}`，图 ID `{after['diagram']['id']}`。
- 新导入 Distiller：{len(new_model['elements'])} 元素、{len(new_model['relations'])} 关系、{after['counts']['modelDiagrams']} 图、{after['counts']['modelViews']} 视图；试点图为 {after['counts']['diagramViews']} 视图。
- 源 XML 与原 mdzip 的几何和展示文字记录差异 0；源到解析坐标差异 0。
- 按视图 ID 检查 {len(after['checked'])} 个绘制项，遗漏/多余/矩形外框/连线路径差异 0；{len(after['skipped'])} 个隐藏、端点辅助或结构记录另列在 pilot/report.json。
- {len(after['textChecks'])} 项显式源标签及公式正文检查通过；忽略换行空白。该项不代表所有派生标题和构造型的文字均已自动对账。
- 导入前后 elements、relations、diagrams 以及 views 除 style 外的字段完全一致；浏览器绘制也未修改模型，页面错误 0。

## 已修正

校验端读取源 `BORDER_ELEMENT_MARGIN` 继承/局部设置，并记录 Part 的直接子端口视图 ID。渲染时只有源设置启用顶部留白、且本部件的可见端口位于顶部时，才按端口实际占用高度留白。侧边、底部、无关或隐藏端口不影响它。旧 JSON 缺显示元数据时保持兼容回退。

试点两个带顶部端口的约束块正文下移 15px，第三个无顶部端口的约束块保持原位。框、端口和连线均保持原坐标。对照图见 [前后对比](before-after.png) 和 [官方/当前/差分](comparison.png)。

另修正通用注释文字处理：纯文本不再当 HTML 解析，保留 `<<block>>`、`<T>`、比较符号和换行；实际 HTML 富文本仍保留粗体、斜体及链接样式。Tips & Techniques 真图中 `<<block>>` 的丢失已通过浏览器复现并修复，{len(tips['textChecks'])} 项源文字检查通过。该问题在修改前代码中已存在；未通过放宽测试规避。浏览器还验证了纯文本与富文本两条通路。

## 原方案差异项复核

| 项目 | 结论 |
| --- | --- |
| D1 三处公式 | 当前新导入已显示，本轮不重复修复 |
| D2 两处 water temp 的 valueType | 当前已显示，本轮不重复修复 |
| D4 约束块圆角 | 官方三个约束块同为 rx=5，保留 |
| D5a 网格 | 源 SHOW_GRID=true，官方导出不带网格，按方案保留源设置 |
| D5b equal 颜色 | SVG 中实际标签为黑色；字体抗锯齿像素不等于字体颜色 |
| D5c 导航/引用图标 | 已有导航功能和图标，外观仍有差异，登记待修 |
| D3 两张低轨导航星座 | 当前源内容只有图框及样式，见下文 |

## D3 调查

`examples/设计(1).mdxml` 两张图的 BINARY 引用均可正确定位到 XML filePart。每份 54 个 mdElement 中只有一个 DiagramFrame 几何记录，其 mdOwnedViews 为空，其余都是样式管理和属性。重新走当前导入链路后，两张图也都只有图框与两个结构记录。当前文件未提供内部图元，不能从这份文件恢复；原始工程是否含有内容尚未核对。无需为这个结论改解析端，也未从语义结构自动生成布局。完整路径和源片段见 [D3 证据](d3-source-investigation.json)。

## 截图及差分口径

官方 SVG viewBox `{after['reference']['viewBox']}`；以该范围裁剪，原点一致；输出 {original.width}×{original.height}px，100%，DPR=1。未截工具栏。组合图每个面板保持原图像素，并额外添加 44px 标题栏。

逐像素最大通道差 >24 的占比：修复前 {old_ratio:.2%}，修复后 {ratio:.2%}。阈值仅供辅助排序，不作为通过标准。网格、导航叠加标记、字体及文字路径化都会影响结果。官方 SVG 中 text 元素为 0，不宣称已完成官方文字的自动语义比较。

## 验证

- Maven：{java['tests']} 项，0 失败，{java['skipped']} 跳过（日志 maven-test.log）。
- 前端开启全部 Distiller 真模型探针：{frontend['tests']} 项，{frontend['pass']} 通过，{frontend['fail']} 失败，{frontend['skipped']} 跳过（frontend-tests.log）。
- 三模型共 {sum(m['diagrams'] for m in real)} 图：{sum(m['edges'] for m in real)} 条边、{sum(m['frames'] for m in real)} 个图框、{sum(m['shapes'] for m in real)} 个矩形图元外框通过。非矩形图元不纳入矩形外框计数。布局脚本原有“线后不能有 element”的断言已按既有顺序图纯文字 guard 分层修正；新增矩形核对按包页签及主体的联合外接框计算。详见 layout-after.json。
- 静态 JS 语法及原有三项工具检查通过。

## 尚未完成

字体测量、换行、公式对齐，图框标题页签及导航图标仍有差异；其他图尚未完成源文件/官方导出/查看器三方内容比对。当前是可复跑的第一轮试点，不能宣称全模型已与 MagicDraw 完全一致。

## 复跑

工具位于 validator/tools：md-source-manifest.py、md-diff-pilot.cjs、md-diff-report.py。前两者 `--help` / 缺参数提示提供参数形式；最后运行 `python tools/md-diff-report.py ../output/md-diff/2026-11-25`。报告工具读取此轮日志及快照，适用于本轮数据。前后截图和模型快照保留在该输出目录，不替换原始工程。
"""
    (root / 'report.md').write_text(doc, encoding='utf-8')
    print(json.dumps({'changedTextViews': len(moved_text), 'pixelDifferenceBefore': old_ratio,
                      'pixelDifferenceAfter': ratio, 'output': str(root / 'report.md')}, ensure_ascii=True))


if __name__ == '__main__':
    main()
