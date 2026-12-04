"""Extract one diagram's source geometry for the MagicDraw comparison pilot."""
import argparse
import hashlib
import json
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path


def attr(element, key):
    return next((v for k, v in element.attrib.items() if k.split('}')[-1] == key), '')


def geometry(value):
    return [float(n) for n in re.findall(r'-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?', value or '')]


def records(root):
    return {attr(e, 'id'): {'id': attr(e, 'id'), 'kind': e.get('elementClass'),
            'bounds': e.findtext('geometry', ''), 'text': e.findtext('text', '')}
            for e in root.iter('mdElement') if attr(e, 'id') and e.find('geometry') is not None}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('model')
    parser.add_argument('project')
    parser.add_argument('diagram_id')
    parser.add_argument('output')
    args = parser.parse_args()
    source = Path(args.source)
    root = ET.parse(source).getroot()
    model = json.loads(Path(args.model).read_text(encoding='utf-8-sig'))
    diagram = next(d for d in model['diagrams'] if d['id'] == args.diagram_id)
    semantic = next(e for e in root.iter() if attr(e, 'id') == args.diagram_id)
    representation = next(e for e in semantic.iter() if e.tag.split('}')[-1] == 'DiagramRepresentationObject')
    stream = next(attr(e, 'streamContentID') for e in representation.iter() if attr(e, 'streamContentID'))
    part = next(e for e in root.iter('filePart') if e.get('name') == stream)
    original = records(part)
    with zipfile.ZipFile(args.project) as archive:
        data = archive.read(stream).decode('utf-8-sig')
    # Diagram entries inherit namespace declarations from their enclosing project.
    prefixes = sorted(set(re.findall(r'\b([A-Za-z_][\w.-]*):[\w.-]+\s*=', data)))
    declarations = ' '.join('xmlns:' + p + '="urn:manifest:' + p + '"' for p in prefixes)
    packaged = records(ET.fromstring('<root ' + declarations + '>' + re.sub(r'<\?xml[^>]*\?>', '', data) + '</root>'))
    source_differences = []
    for key in sorted(original.keys() | packaged.keys()):
        a, b = original.get(key), packaged.get(key)
        if a is None or b is None or geometry(a['bounds']) != geometry(b['bounds']) or a['text'] != b['text']:
            source_differences.append({'id': key, 'xml': a, 'project': b})
    views = [v for v in model['views'] if v['diagramId'] == args.diagram_id]
    parsed_differences = []
    for view in views:
        expected = original.get(view['id'])
        if expected and geometry(expected['bounds']) != geometry(view.get('waypoints') or view.get('bounds')):
            parsed_differences.append({'id': view['id'], 'source': expected['bounds'], 'parsed': view.get('bounds')})
    output = {'diagram': {k: diagram[k] for k in ('id', 'name', 'type')},
        'representationId': representation.get('ID'), 'streamContentID': stream,
        'inputs': {str(p): hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in (args.source, args.model, args.project)},
        'counts': {'modelDiagrams': len(model['diagrams']), 'modelViews': len(model['views']),
                   'diagramViews': len(views), 'sourceGeometryRecords': len(original)},
        'sourceProjectDifferences': source_differences, 'sourceParsedDifferences': parsed_differences,
        'sourceViews': list(original.values())}
    Path(args.output).write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({k: v for k, v in output.items() if k not in ('sourceViews', 'inputs')}, ensure_ascii=False))


if __name__ == '__main__':
    main()
