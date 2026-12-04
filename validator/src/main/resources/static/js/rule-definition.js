/* Compiles the visual relationship-rule definition into the existing JS rule contract. */
(function (root) {
    "use strict";
    const MARKER = "/* 可视化规则定义\n";

    function decode(script) {
        const text = String(script || "").trim();
        const readable = /^\/\* 可视化规则定义\s*([\s\S]*?)\s*\*\//.exec(text);
        const legacy = /^\/\*@visual-rule-v[12]:([^*]+)\*\//.exec(text);
        const encoded = readable ? readable[1] : legacy ? legacy[1] : null;
        if (encoded == null) return null;
        try {
            let data;
            try { data = JSON.parse(encoded); }
            catch (e) { data = JSON.parse(decodeURIComponent(encoded)); }
            if (data.version === 1 && Array.isArray(data.conditions)) {
                return { version: 2, steps: [], conditions: data.conditions, join: data.join || "AND", aggregate: "exists", countOp: "gt", countValue: 0, outcome: data.outcome || "issue" };
            }
            return data && [2, 3].includes(data.version) && Array.isArray(data.steps) && Array.isArray(data.conditions) ? data : null;
        } catch (e) { return null; }
    }

    function fieldExpression(field, variable) {
        const parts = String(field || "").split(".");
        if (!parts.length || parts.some(part => !/^[A-Za-z_$][\w$]*$/.test(part))) throw new Error("属性路径格式无效");
        return (variable || "item") + parts.map(part => "?." + part).join("");
    }

    function propertyPredicate(c, variable) {
        if (c.op === "duplicateSiblingName") {
            return "Number(((context.siblingNameCount || {})[String(" + variable + ".ownerId)] || {})[String(" + variable + ".name)] || 0) > 1";
        }
        const value = fieldExpression(c.field, variable);
        const literal = JSON.stringify(String(c.value == null ? "" : c.value));
        switch (c.op) {
            case "empty": return "String(" + value + " ?? \"\").trim() === \"\"";
            case "notEmpty": return "String(" + value + " ?? \"\").trim() !== \"\"";
            case "equals": return "String(" + value + ") === " + literal;
            case "notEquals": return "String(" + value + ") !== " + literal;
            case "contains": return "String(" + value + " ?? \"\").includes(" + literal + ")";
            case "greaterThan": return "Number(" + value + ") > Number(" + literal + ")";
            case "lessThan": return "Number(" + value + ") < Number(" + literal + ")";
            default: throw new Error("不支持的条件运算符: " + c.op);
        }
    }

    function normalizeTypeGuard(value) {
        return String(value || "").trim()
            .replace(/[：]/g, ":")
            .replace(/\s*:\s*/g, ":")
            .replace(/\s+/g, " ");
    }

    function compileSteps(steps) {
        if (!steps.length) return [];
        // A multi-step path reuses one local function; copied scripts stay self-contained.
        const reusable = steps.length > 1;
        const lines = reusable ? [
            "function follow(nodes, relationType, targetType, direction) {"
        ] : [];
        const step = steps[0];
        const relationType = reusable ? "relationType" : JSON.stringify(String(step.relationType || "").toLowerCase());
        const targetType = reusable ? "targetType" : JSON.stringify(String(step.targetType || "").trim().toLowerCase());
        const direction = reusable ? "direction" : JSON.stringify(step.direction || "both");
        const body = [
            "var seen = {};",
            (reusable ? "return nodes" : "var nodes = [element]") + ".flatMap(current => {",
            "    var relations = (context.relationsByElement || {})[String(current.id)] || [];",
            "    return relations",
            "        .filter(rel => rel.diagramLink !== true &&",
            `            String(rel.kind || rel.metaClass || "").toLowerCase().includes(${relationType}))`,
            "        .flatMap(rel => {",
            "            var sources = rel.sourceIds?.length ? rel.sourceIds : (rel.sourceId ? [rel.sourceId] : []);",
            "            var targets = rel.targetIds?.length ? rel.targetIds : (rel.targetId ? [rel.targetId] : []);",
            "            var isSource = sources.some(id => String(id) === String(current.id));",
            "            var isTarget = targets.some(id => String(id) === String(current.id));",
            ...(reusable ? [
                '            if (direction === "out") return isSource ? targets : [];',
                '            if (direction === "in") return isTarget ? sources : [];',
                "            return (isSource ? targets : []).concat(isTarget ? sources : []);"
            ] : step.direction === "out" ? [
                "            return isSource ? targets : [];"
            ] : step.direction === "in" ? [
                "            return isTarget ? sources : [];"
            ] : [
                "            return (isSource ? targets : []).concat(isTarget ? sources : []);"
            ]),
            "        })",
            "        .flatMap(id => (context.elementsById || {})[String(id)] || []);",
            "}).filter(item => {",
            ...(reusable || String(step.targetType || "").trim() ? [
                `    if (!String(item.metaClass || "").toLowerCase().includes(${targetType})) return false;`
            ] : []),
            "    var id = String(item.id);",
            "    if (seen[id]) return false;",
            "    seen[id] = true;",
            "    return true;",
            "});"
        ];
        lines.push(...body.map(line => (reusable ? "    " : "") + line));
        if (reusable) {
            lines.push("}", "", "var nodes = [element];");
            steps.forEach(step => lines.push("nodes = follow(nodes, " + [
                String(step.relationType || "").toLowerCase(),
                String(step.targetType || "").trim().toLowerCase(),
                step.direction || "both"
            ].map(value => JSON.stringify(value)).join(", ") + ");"));
        }
        return lines;
    }

    function toScriptV2(definition) {
        /* 空步骤不是"没填"，它等价于"沿任意关系找任意对象"——方向默认 both，过滤不掉。
           与其让用户以为没生效，不如直接拦住。 */
        const blankStep = (definition.steps || []).find(step => step && !String(step.relationType || "").trim() && !String(step.targetType || "").trim());
        if (blankStep) throw new Error("关系步骤至少要填「关系类型」或「目标元素类型」；不需要路径请删掉该步骤");
        const steps = (definition.steps || []).filter(step => step && (step.relationType || step.targetType || step.direction));
        const conditions = (definition.conditions || []).filter(c => c && (c.field || c.op === "duplicateSiblingName"));
        /* 没有关系路径时，"数量比较"比较的是常量 1：值 ≥1 恒通过、=0 全报，都是空转。 */
        if ((definition.aggregate || "exists") === "count" && !steps.length) throw new Error("选了「数量比较」就必须先加一条关系路径，否则判据会退化成常量比较");
        const lines = compileSteps(steps);
        const join = definition.join === "OR" ? " || " : " && ";
        const aggregate = definition.aggregate || "exists";
        let hit;
        const requiredMetaClass = normalizeTypeGuard(definition.appliesMetaClass);
        if (requiredMetaClass) {
            /* 「检测对象」是包含匹配（宽），这里就该是精确（严），两个旋钮互补。
               元类在解析结果里是 uml:Class / uml:Port 这种全名，Block 只是构造型，
               所以两者都查：元类去 uml: 前缀后全等，或构造型里含该词。
               用全等而不是包含：PackageImport 也以 "port" 结尾，包含匹配分不开它。 */
            const expected = JSON.stringify(requiredMetaClass.replace(/^uml:/i, "").toLowerCase());
            lines.push(
                "var expectedType = " + expected + ";",
                'var metaClass = String(element.metaClass || "").toLowerCase();',
                'var applies = metaClass === expectedType || metaClass === "uml:" + expectedType ||',
                "    (element.stereotypes || []).some(",
                "        type => String(type).toLowerCase().includes(expectedType)",
                "    );",
                "if (!applies) return true;"
            );
        }
        if (aggregate === "count" && steps.length) {
            const op = ({ gt: ">", gte: ">=", eq: "===", lt: "<", lte: "<=" })[definition.countOp] || ">";
            hit = "nodes.length " + op + " " + Math.max(0, Number(definition.countValue) || 0);
        } else if (steps.length) {
            hit = "nodes.length > 0";
        } else if (aggregate === "count") {
            const op = ({ gt: ">", gte: ">=", eq: "===", lt: "<", lte: "<=" })[definition.countOp] || ">";
            hit = "1" + op + Math.max(0, Number(definition.countValue) || 0);
        } else {
            hit = "true";
        }
        if (conditions.length) {
            const variable = steps.length ? "item" : "element";
            const expressions = conditions.map(condition => propertyPredicate(condition, variable));
            if (steps.length) {
                lines.push("", "nodes = nodes.filter(item =>",
                    ...expressions.map((expression, index) => "    (" + expression + ")" + (index < expressions.length - 1 ? join.trimEnd() : "")),
                    ");");
                hit = aggregate === "count"
                    ? "nodes.length " + (({ gt: ">", gte: ">=", eq: "===", lt: "<", lte: "<=" })[definition.countOp] || ">") + " " + Math.max(0, Number(definition.countValue) || 0)
                    : "nodes.length > 0";
            } else {
                hit = expressions.length === 1 ? expressions[0] : "(\n    " + expressions.map(expression => "(" + expression + ")").join(join.trimEnd() + "\n    ") + "\n)";
            }
        }
        let result = definition.outcome === "pass" ? hit : "!(" + hit + ")";
        // For a single empty/not-empty check, emit the equivalent positive comparison.
        if (!steps.length && conditions.length === 1 && definition.outcome !== "pass") {
            if (conditions[0].op === "empty") result = hit.replace(/ === ""$/, ' !== ""');
            if (conditions[0].op === "notEmpty") result = hit.replace(/ !== ""$/, ' === ""');
        }
        const stored = { version: 2, steps, conditions, join: definition.join === "OR" ? "OR" : "AND", aggregate, countOp: definition.countOp || "gt", countValue: Number(definition.countValue) || 0, outcome: definition.outcome === "pass" ? "pass" : "issue" };
        /* 守卫值必须一起存回来，否则重开规则时输入框是空的、而脚本里的守卫还在，
           用户再保存一次就被抹掉了。留空时不写这个键，保持旧格式兼容。 */
        if (requiredMetaClass) stored.appliesMetaClass = requiredMetaClass;
        /* 定义是塞进块注释里的：值里一旦出现注释结束符，注释就提前闭合，脚本变成半截代码、
           定义也读不回来。JSON 的 \/ 是合法转义，JSON.parse 会自动还原成原来的两个字符。 */
        const meta = JSON.stringify(stored, null, 2).replace(/\*\//g, "*\\/");
        while (lines.length && !lines[0]) lines.shift();
        if (lines.length) lines.push("");
        lines.push(...("return " + result + ";").split("\n"));
        return MARKER + meta + "\n*/\nfunction main(element, context) {\n" + lines.map(line => line ? "    " + line : "").join("\n") + "\n}";
    }

    function executableScript(script) {
        const text = String(script || "");
        return decode(text) ? text.replace(/^\/\*[^]*?\*\/\s*/, "") : text;
    }

    function recoverGenerated(script) {
        const source = String(script || "").replace(/\r\n?/g, "\n").trim();
        if (!source || decode(source)) return null;
        // Older saves from the JavaScript tab dropped the definition comment. Never execute
        // a script to recover it: accept only code reproduced exactly by this compiler.
        const matches = definition => executableScript(toScript(definition)).trim() === source;
        for (const template of templates) {
            const candidate = fromTemplate(template.id);
            if (matches(candidate)) return candidate;
        }
        const fn = /^function main\(element, context\) \{\n([\s\S]*)\n\}$/.exec(source);
        if (!fn) return null;
        const lines = fn[1].split("\n").map(line => line.trim()).filter(Boolean);
        const candidate = { version: 3, steps: [], conditions: [], groups: [], join: "AND", aggregate: "exists", countOp: "gt", countValue: 0, outcome: "pass" };
        const guard = /^if \(!ruleIsType\(element, ("(?:[^"\\]|\\.)*")\)\) return true;$/.exec(lines[0] || "");
        try {
            if (guard) { candidate.appliesMetaClass = JSON.parse(guard[1]); lines.shift(); }
            if (lines.shift() !== "var nodes = [element];") return null;
            while (lines.length > 1) {
                const step = /^nodes = ruleQuery\(nodes, context, (\{.*\})\);$/.exec(lines.shift());
                if (!step) return null;
                candidate.steps.push(JSON.parse(step[1]));
            }
            if (!candidate.steps.length) return null;
            const result = /^return (.*);$/.exec(lines[0] || "");
            if (!result) return null;
            let expression = result[1];
            if (expression.startsWith("!(") && expression.endsWith(")")) {
                candidate.outcome = "issue";
                expression = expression.slice(2, -1);
            }
            if (expression === "nodes.length > 0") candidate.aggregate = "exists";
            else if (expression === "nodes.length === 0") candidate.aggregate = "none";
            else {
                const count = /^nodes\.length (>=|<=|===|!==|>|<) (0|[1-9]\d*)$/.exec(expression);
                if (!count) return null;
                candidate.aggregate = "count";
                candidate.countOp = Object.keys(comparisonOps).find(key => comparisonOps[key] === count[1]);
                candidate.countValue = Number(count[2]);
            }
            return matches(candidate) ? candidate : null;
        } catch (error) { return null; }
    }

    const stepKinds = [
        ["related", "沿关系找元素"], ["relations", "查找关系本身"],
        ["children", "直属子元素"], ["owner", "所属父元素"], ["siblings", "同级元素（排除自身）"],
        ["reference", "属性引用的元素"], ["diagramElements", "图内模型元素"],
        ["diagramRelations", "图内语义关系"], ["views", "图内可见图形"], ["diagrams", "元素出现的图"]
    ];
    const operators = [
        ["empty", "为空"], ["notEmpty", "不为空"], ["equals", "等于"], ["notEquals", "不等于"],
        ["contains", "包含"], ["notContains", "不包含"], ["startsWith", "开头是"], ["endsWith", "结尾是"],
        ["matches", "符合正则表达式"], ["notMatches", "不符合正则表达式"],
        ["inList", "属于列表"], ["notInList", "不属于列表"],
        ["greaterThan", "大于"], ["greaterOrEqual", "大于等于"], ["lessThan", "小于"], ["lessOrEqual", "小于等于"],
        ["isTrue", "为真（true）"], ["isFalse", "为假（false）"],
        ["typeIs", "属于元素类型（含特化）"], ["typeIsNot", "不属于元素类型"],
        ["referenceValid", "引用有效（含外部登记引用）"], ["referenceInvalid", "引用缺失或无效"],
        ["duplicateSiblingName", "同一父级重名"], ["duplicateTypedSiblingName", "同一父级同类型重名"],
        ["lengthEquals", "长度等于"], ["lengthGreaterThan", "长度大于"], ["lengthLessThan", "长度小于"]
    ];
    const noValueOps = new Set(["empty", "notEmpty", "isTrue", "isFalse", "referenceValid", "referenceInvalid", "duplicateSiblingName", "duplicateTypedSiblingName"]);
    const objectOps = new Set(["typeIs", "typeIsNot", "duplicateSiblingName", "duplicateTypedSiblingName"]);
    const numericOps = new Set(["greaterThan", "greaterOrEqual", "lessThan", "lessOrEqual", "lengthEquals", "lengthGreaterThan", "lengthLessThan"]);
    const comparisonOps = { gt: ">", gte: ">=", eq: "===", ne: "!==", lt: "<", lte: "<=" };
    function literal(value) { return JSON.stringify(String(value ?? "")); }
    function visualType(value) { return normalizeTypeGuard(value).split(":").pop().replace(/\s+/g, ""); }

    function predicateV3(condition, variable) {
        const c = condition;
        if (!operators.some(option => option[0] === c.op)) throw new Error("请选择有效的比较方式");
        const subject = c.source === "root" ? "element" : variable;
        const value = objectOps.has(c.op) ? subject : fieldExpression(c.field, subject);
        const text = `String(${value} ?? "")`;
        const valueSource = c.valueSource || "literal";
        if (!["literal", "field", "rootField"].includes(valueSource)) throw new Error("比较值来源无效");
        const right = valueSource === "literal" ? literal(c.value) : fieldExpression(c.value, valueSource === "rootField" ? "element" : subject);
        if (!noValueOps.has(c.op) && valueSource === "literal" && String(c.value ?? "").trim() === "") throw new Error("请填写比较值");
        if (["matches", "notMatches", "inList", "notInList", "typeIs", "typeIsNot"].includes(c.op) && valueSource !== "literal") throw new Error("该比较方式需要固定值");
        if (numericOps.has(c.op) && valueSource === "literal" && !Number.isFinite(Number(c.value))) throw new Error("数值比较需要有效数字");
        if (c.op.startsWith("length") && valueSource === "literal" && (!Number.isInteger(Number(c.value)) || Number(c.value) < 0)) throw new Error("长度需要非负整数");
        switch (c.op) {
            case "empty": return `${text}.trim() === ""`;
            case "notEmpty": return `${text}.trim() !== ""`;
            case "equals": return `${text} === String(${right} ?? "")`;
            case "notEquals": return `${text} !== String(${right} ?? "")`;
            case "contains": return `${text}.includes(String(${right} ?? ""))`;
            case "notContains": return `!${text}.includes(String(${right} ?? ""))`;
            case "startsWith": case "endsWith": return `${text}.${c.op}(String(${right} ?? ""))`;
            case "matches": case "notMatches": {
                try { new RegExp(String(c.value)); } catch (error) { throw new Error("正则表达式格式不正确"); }
                return (c.op === "notMatches" ? "!" : "") + `new RegExp(${literal(c.value)}).test(${text})`;
            }
            case "inList": case "notInList": {
                const values = String(c.value).split(/[,，\n]/).map(item => item.trim()).filter(Boolean);
                if (!values.length) throw new Error("列表至少填写一个值，用逗号分隔");
                return (c.op === "notInList" ? "!" : "") + `${JSON.stringify(values)}.includes(${text})`;
            }
            case "isTrue": return `(${value} === true || ${value} === "true")`;
            case "isFalse": return `(${value} === false || ${value} === "false")`;
            case "typeIs": case "typeIsNot":
                return (c.op === "typeIsNot" ? "!" : "") + `ruleIsType(${subject}, ${literal(visualType(c.value))})`;
            case "referenceValid": case "referenceInvalid":
                return (c.op === "referenceInvalid" ? "!" : "") + `ruleReferencesValid(${value}, context)`;
            case "duplicateSiblingName":
                return `${subject}.name != null && String(${subject}.name).trim() !== "" && Number(((context.siblingNameCount || {})[String(${subject}.ownerId)] || {})[String(${subject}.name)] || 0) > 1`;
            case "duplicateTypedSiblingName":
                return `${subject}.name != null && String(${subject}.name).trim() !== "" && Number(((context.typedSiblingNameCount || {})[String(${subject}.ownerId)] || {})[String(${subject}.siblingNameKey)] || 0) > 1`;
            case "lengthEquals": case "lengthGreaterThan": case "lengthLessThan": {
                const op = { lengthEquals: "===", lengthGreaterThan: ">", lengthLessThan: "<" }[c.op];
                return `(Array.isArray(${value}) ? ${value}.length : ${text}.length) ${op} Number(${right})`;
            }
            default: {
                const op = { greaterThan: ">", greaterOrEqual: ">=", lessThan: "<", lessOrEqual: "<=" }[c.op];
                return `${value} != null && String(${value}).trim() !== "" && Number.isFinite(Number(${value})) && ${right} != null && String(${right}).trim() !== "" && Number.isFinite(Number(${right})) && Number(${value}) ${op} Number(${right})`;
            }
        }
    }

    function groupPredicate(group, variable, depth = 0) {
        if (depth > 4) throw new Error("条件分组最多支持五层");
        const parts = (group.conditions || []).map(c => predicateV3(c, variable));
        (group.groups || []).forEach(child => {
            const expression = groupPredicate(child, variable, depth + 1);
            if (!expression) throw new Error("条件组不能为空，请添加条件或删除该组");
            parts.push(expression);
        });
        if (!parts.length) return "";
        const expression = parts.length === 1 ? parts[0] : parts.map(part => `(${part})`).join(group.join === "OR" ? " || " : " && ");
        return group.not ? `!(${expression})` : expression;
    }

    function toScriptV3(definition) {
        const d = JSON.parse(JSON.stringify(definition));
        d.version = 3;
        d.steps = d.steps || [];
        d.conditions = d.conditions || [];
        d.groups = d.groups || [];
        const aggregate = d.aggregate || "exists";
        if (!["exists", "none", "all", "count"].includes(aggregate)) throw new Error("判定方式无效");
        if (!d.steps.length && aggregate !== "exists") throw new Error("数量、全部或没有匹配对象的判定，需要先添加查找步骤");
        if (aggregate === "count" && (!comparisonOps[d.countOp] || String(d.countValue ?? "").trim() === "" || !Number.isInteger(Number(d.countValue)) || Number(d.countValue) < 0)) throw new Error("数量比较需要非负整数和有效比较方式");
        const lines = [];
        const type = visualType(d.appliesMetaClass);
        if (type) lines.push(`if (!ruleIsType(element, ${literal(type)})) return true;`);
        if (d.applicability) {
            const applies = groupPredicate(d.applicability, "element");
            if (applies) lines.push(`if (!(${applies})) return true;`);
        }
        const predicate = groupPredicate(d, d.steps.length ? "item" : "element");
        if (!d.steps.length && !predicate) throw new Error("请至少添加一个属性条件或查找步骤");
        if (aggregate === "all" && !predicate) throw new Error("全部满足需要设置终点对象条件");
        if (d.steps.length) {
            lines.push("", "var nodes = [element];");
            for (const step of d.steps) {
                if (!stepKinds.some(option => option[0] === step.kind)) throw new Error("请选择有效的查找方式");
                if (["related", "relations"].includes(step.kind) && !["in", "out", "both"].includes(step.direction || "both")) throw new Error("关系方向无效");
                if (step.kind === "reference") fieldExpression(step.field);
                lines.push(`nodes = ruleQuery(nodes, context, ${JSON.stringify(step)});`);
            }
        }
        let hit;
        if (!d.steps.length) hit = predicate;
        else if (aggregate === "all") hit = `nodes.length > 0 && nodes.every(item => ${predicate})`;
        else if (aggregate === "count") hit = (predicate ? `nodes.filter(item => ${predicate})` : "nodes") + `.length ${comparisonOps[d.countOp]} ${Number(d.countValue)}`;
        else if (aggregate === "none") hit = predicate ? `!nodes.some(item => ${predicate})` : "nodes.length === 0";
        else hit = predicate ? `nodes.some(item => ${predicate})` : "nodes.length > 0";
        if (lines.length) lines.push("");
        lines.push(`return ${d.outcome === "pass" ? hit : `!(${hit})`};`);
        const meta = JSON.stringify(d, null, 2).replace(/\*\//g, "*\\/");
        return MARKER + meta + "\n*/\nfunction main(element, context) {\n" + lines.map(line => line ? "    " + line : "").join("\n") + "\n}";
    }

    function toScript(definition) {
        return definition.version === 3 ? toScriptV3(definition) : toScriptV2(definition);
    }

    const templates = [
        { id: "name", label: "名称不能为空", targetType: "Block", definition: { appliesMetaClass: "Block", conditions: [{ field: "name", op: "notEmpty" }], outcome: "pass" } },
        { id: "portType", label: "端口必须填写类型", targetType: "Port", definition: { appliesMetaClass: "Port", conditions: [{ field: "type", op: "notEmpty" }], outcome: "pass" } },
        { id: "validType", label: "属性类型引用必须有效", targetType: "Property", definition: { appliesMetaClass: "Property", conditions: [{ field: "type", op: "referenceValid" }], outcome: "pass" } },
        { id: "duplicate", label: "同一父级同类型不能重名", targetType: "Model Element", definition: { conditions: [{ field: "name", op: "duplicateTypedSiblingName" }], outcome: "issue" } },
        { id: "requirement", label: "需求必须有文字描述", targetType: "Requirement", definition: { appliesMetaClass: "Requirement", conditions: [{ field: "text", op: "notEmpty" }], outcome: "pass" } },
        { id: "diagramBlock", label: "模块定义图必须包含 Block", targetType: "Block Definition Diagram", definition: { steps: [{ kind: "diagramElements", targetType: "Block" }], outcome: "pass" } },
        { id: "blockPort", label: "Block 至少包含一个端口", targetType: "Block", definition: { appliesMetaClass: "Block", steps: [{ kind: "children", targetType: "Port" }], outcome: "pass" } },
        { id: "allPorts", label: "Block 有端口且所有端口已填写类型", targetType: "Block", definition: { appliesMetaClass: "Block", steps: [{ kind: "children", targetType: "Port" }], conditions: [{ field: "type", op: "notEmpty" }], aggregate: "all", outcome: "pass" } },
        { id: "outgoing", label: "动作最多一条出向控制流", targetType: "Action", definition: { appliesMetaClass: "Action", steps: [{ kind: "relations", relationType: "ControlFlow", direction: "out" }], aggregate: "count", countOp: "lte", countValue: 1, outcome: "pass" } },
        { id: "association", label: "关联端必须命名", targetType: "Property", definition: { appliesMetaClass: "Property", applicability: { conditions: [{ field: "association", op: "notEmpty" }] }, conditions: [{ field: "name", op: "notEmpty" }], outcome: "pass" } },
        { id: "camelCase", label: "动作名称使用小写驼峰格式", targetType: "Action", definition: { appliesMetaClass: "Action", conditions: [{ field: "name", op: "matches", value: "^[a-z][A-Za-z0-9]*$" }], outcome: "pass" } },
        { id: "multiplicity", label: "属性上界不小于下界（允许 *）", targetType: "Property", definition: { appliesMetaClass: "Property", conditions: [{ field: "upper", op: "equals", value: "*" }], groups: [{ conditions: [{ field: "upper", op: "greaterOrEqual", valueSource: "field", value: "lower" }] }], join: "OR", outcome: "pass" } }
    ];
    function fromTemplate(id) {
        const template = templates.find(item => item.id === id);
        if (!template) throw new Error("规则模板不存在");
        return JSON.parse(JSON.stringify({ version: 3, steps: [], conditions: [], groups: [], join: "AND", aggregate: "exists", countOp: "gt", countValue: 0, ...template.definition }));
    }

    root.RuleDefinitionBuilder = { toScript, decode, executableScript, recoverGenerated, templates, fromTemplate, stepKinds, operators, noValueOps, objectOps };
})(typeof globalThis !== "undefined" ? globalThis : this);
