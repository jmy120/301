// Shared indexed navigation for visual rules. No model data is modified.
function ruleReferenceIds(value) {
    if (value == null) return [];
    return (Array.isArray(value) ? value : [value])
        .flatMap(item => String(item).trim().split(/\s+/)).filter(Boolean);
}

function ruleReferencesValid(value, context) {
    var ids = ruleReferenceIds(value);
    return ids.length > 0 && ids.every(id =>
        ((context.elementsById || {})[id] || []).length > 0 ||
        ((context.relationsById || {})[id] || []).length > 0 ||
        ((context.diagramsById || {})[id] || []).length > 0 ||
        (context.externalReferenceIds || {})[id] === true);
}

function ruleQuery(nodes, context, step) {
    function get(index, id) { return (index || {})[String(id)] || []; }
    function matches(item, type) {
        var key = String(type).replace(/：/g, ":").split(":").pop().replace(/\s+/g, "");
        return ruleIsType(item, key)
            || item.modelElementId != null && get(context.elementsById, item.modelElementId).some(element => ruleIsType(element, key))
            || item.viewIds != null && String(item.type || "").replace(/\s+/g, "").toLowerCase() === key.toLowerCase();
    }
    function resolve(ids) {
        return ids.flatMap(id => get(context.elementsById, id));
    }
    function read(item, field) {
        return String(field || "").split(".").reduce((value, key) => value?.[key], item);
    }
    function endpoints(relation, side) {
        var list = relation[side + "Ids"];
        if (Array.isArray(list) && list.length) return list;
        var id = relation[side + "Id"];
        if (id == null && side === "source" && ruleIsType(relation, "Generalization")) id = relation.ownerId;
        return id == null ? [] : [id];
    }
    var result = nodes.flatMap(current => {
        switch (step.kind) {
            case "children":
                return get(context.childrenByOwner, current.id).concat(resolve(current.childrenIds || []));
            case "owner": return resolve(current.ownerId == null ? [] : [current.ownerId]);
            case "siblings": return get(context.childrenByOwner, current.ownerId).filter(item => String(item.id) !== String(current.id));
            case "reference": return resolve(ruleReferenceIds(read(current, step.field)));
            case "diagramElements":
                return get(context.viewsByDiagram, current.id).flatMap(view => resolve([view.modelElementId]));
            case "diagramRelations":
                return get(context.viewsByDiagram, current.id)
                    .flatMap(view => get(context.relationsById, view.modelElementId)).filter(rel => rel.diagramLink !== true);
            case "views": return get(context.graphicViewsByDiagram, current.id);
            case "diagrams":
                return get(context.viewsByElement, current.id).flatMap(view => get(context.diagramsById, view.diagramId));
            case "related":
            case "relations": {
                var id = String(current.id);
                return get(context.semanticRelationsByElement || context.relationsByElement, current.id)
                    .filter(rel => rel.diagramLink !== true && (!step.relationType || matches(rel, step.relationType)))
                    .flatMap(rel => {
                        var sources = endpoints(rel, "source"), targets = endpoints(rel, "target");
                        var outgoing = sources.some(value => String(value) === id);
                        var incoming = targets.some(value => String(value) === id);
                        var direction = step.direction || "both";
                        if (direction === "out" && !outgoing || direction === "in" && !incoming || !outgoing && !incoming) return [];
                        if (step.kind === "relations") return [rel];
                        var ids = (direction !== "in" && outgoing ? targets : [])
                            .concat(direction !== "out" && incoming ? sources : []);
                        return resolve(ids);
                    });
            }
            default: throw new Error("不支持的查找方式: " + step.kind);
        }
    });
    var seen = new Set();
    return result.filter(item => {
        if (!item) return false;
        if (step.targetType && !matches(item, step.targetType)) return false;
        var key = item.id == null ? item : String(item.id);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}
