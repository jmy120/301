package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.Severity;
import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.model.dto.ModelDiagram;
import com.example.sysmlmodelchecker.model.dto.ModelElement;
import com.example.sysmlmodelchecker.model.dto.ModelIssue;
import com.example.sysmlmodelchecker.model.dto.ModelRelation;
import com.example.sysmlmodelchecker.model.dto.ModelStatistics;
import com.example.sysmlmodelchecker.model.dto.ModelView;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import com.example.sysmlmodelchecker.model.dto.ValidationResult;
import com.example.sysmlmodelchecker.repository.RuleRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.Collection;
import java.util.stream.Collectors;

/**
 * 模型校验服务：接收解析模块产出的 ParsedModel，执行
 * 1) 内置结构校验（悬空引用、重复ID、关系端点等）；
 * 2) 规则库中已启用规则的脚本校验（按 targetType 匹配元素/关系/图/视图）；
 * 3) 合并解析器自带问题，输出 ValidationResult。
 */
@Service
public class ModelValidationService {

    public static final String CODE_RULE_SCRIPT_ERROR = "RULE_SCRIPT_ERROR";

    private final RuleRepository ruleRepository;
    private final RuleScriptExecutor scriptExecutor;
    private final StructuralValidator structuralValidator = new StructuralValidator();

    @Autowired
    public ModelValidationService(RuleRepository ruleRepository,
                                  @Value("${rule.engine:graal}") String engineName,
                                  @Value("${rule.script.max-statements:100000}") long maxStatements,
                                  @Value("${rule.node.exe:${parser.node-exe:node}}") String nodeExe,
                                  @Value("${rule.node.worker:../packaging/rule-runtime/worker.cjs}") String worker,
                                  @Value("${rule.node.modules:../packaging/rule-runtime/node_modules}") String modules,
                                  @Value("${rule.node.packages:}") String packages,
                                  @Value("${rule.node.timeout-ms:2000}") long nodeTimeoutMs,
                                  @Value("${rule.node.memory-mb:128}") int nodeMemoryMb) {
        this(ruleRepository, switch (engineName.toLowerCase(Locale.ROOT)) {
            case "graal" -> new GraalRuleScriptExecutor(maxStatements);
            case "self" -> new SelfRuleScriptExecutor();
            case "node" -> new NodeRuleScriptExecutor(nodeExe, worker, modules,
                    parsePackageAllowlist(packages), nodeTimeoutMs, nodeMemoryMb);
            default -> throw new IllegalArgumentException("不支持的规则脚本引擎: " + engineName);
        });
    }

    public ModelValidationService(RuleRepository ruleRepository) {
        this(ruleRepository, new SelfRuleScriptExecutor());
    }

    ModelValidationService(RuleRepository ruleRepository, RuleScriptExecutor scriptExecutor) {
        this.ruleRepository = ruleRepository;
        this.scriptExecutor = scriptExecutor;
    }

    private static List<String> parsePackageAllowlist(String packages) {
        if (packages == null || packages.isBlank()) {
            return List.of();
        }
        return java.util.Arrays.stream(packages.split(","))
                .map(String::trim).filter(value -> !value.isEmpty()).distinct().toList();
    }

    /** 完整校验：内置结构校验 + 数据库启用规则 */
    public ValidationResult validate(ParsedModel model) {
        return validate(model, enabledRules());
    }

    /** 完整校验，可按规则编号前缀选择类别；结构校验始终执行。 */
    public ValidationResult validate(ParsedModel model, Collection<String> categories) {
        if (categories == null) return validate(model);
        return validate(model, selectCategories(categories, enabledRules()), null, true);
    }

    /** 分类校验可选限制规则候选对象；规则上下文和模型结构始终保持完整。 */
    public ValidationResult validate(ParsedModel model, Collection<String> categories,
                                    Set<String> scopeIds, boolean includeOnly) {
        List<ValidationRule> available = enabledRules();
        List<ValidationRule> selected = categories == null ? available : selectCategories(categories, available);
        return validate(model, selected, expandScopeIds(model, scopeIds), includeOnly);
    }

    /** 仅返回当前模型范围内存在候选对象的启用规则，供规则选择器使用。 */
    public Map<String, Object> applicableRules(ParsedModel model, Set<String> scopeIds) {
        checkInput(model);
        Set<String> expandedScope = expandScopeIds(model, scopeIds);
        List<Map<String, Object>> rules = new ArrayList<>();
        for (ValidationRule rule : enabledRules()) {
            List<Object> candidates = collectCandidates(rule, model);
            if (expandedScope != null) candidates = filterScopedCandidates(candidates, expandedScope, true);
            if (candidates.isEmpty()) continue;
            String code = rule.getRuleCode() == null ? "" : rule.getRuleCode();
            int split = code.indexOf('-');
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("ruleCode", code);
            item.put("ruleName", rule.getRuleName());
            item.put("targetType", rule.getTargetType());
            item.put("category", split > 0 ? code.substring(0, split).toUpperCase(Locale.ROOT) : code);
            item.put("candidateCount", candidates.size());
            rules.add(item);
        }
        rules.sort(java.util.Comparator.comparing(item -> String.valueOf(item.get("ruleCode"))));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("rules", rules);
        result.put("scopeObjectCount", expandedScope == null ? 0 : expandedScope.size());
        return result;
    }

    /** 精确执行用户勾选的规则编号；范围展开逻辑与规则预览保持一致。 */
    public ValidationResult validateSelectedRules(ParsedModel model, Collection<String> ruleCodes,
                                                   Set<String> scopeIds) {
        Set<String> selected = ruleCodes == null ? Set.of() : ruleCodes.stream()
                .filter(java.util.Objects::nonNull).map(code -> code.trim().toUpperCase(Locale.ROOT))
                .collect(Collectors.toSet());
        List<ValidationRule> rules = enabledRules().stream()
                .filter(rule -> rule.getRuleCode() != null
                        && selected.contains(rule.getRuleCode().toUpperCase(Locale.ROOT)))
                .toList();
        return validate(model, rules, expandScopeIds(model, scopeIds), true);
    }

    private Set<String> expandScopeIds(ParsedModel model, Set<String> scopeIds) {
        if (scopeIds == null) return null;
        Map<String, List<String>> children = new HashMap<>();
        Set<String> packageIds = new HashSet<>();
        for (ModelElement element : model.getElements()) {
            if (element.getId() == null) continue;
            children.putIfAbsent(element.getId(), element.getChildrenIds());
            String meta = element.getMetaClass() == null ? "" : element.getMetaClass();
            if (meta.endsWith("Package") || meta.endsWith("Model") || meta.endsWith("Profile") || element.getStereotypes().stream()
                    .anyMatch(stereotype -> "Package".equalsIgnoreCase(stereotype))) {
                packageIds.add(element.getId());
            }
        }
        for (ModelRelation relation : model.getRelations()) {
            if (relation.getId() != null) children.putIfAbsent(relation.getId(), relation.getChildrenIds());
        }
        for (ModelDiagram diagram : model.getDiagrams()) {
            if (diagram.getId() != null) children.putIfAbsent(diagram.getId(), diagram.getChildrenIds());
        }

        Set<String> expanded = new HashSet<>(scopeIds);
        List<String> pending = new ArrayList<>();
        for (String id : scopeIds) if (packageIds.contains(id)) pending.add(id);
        for (int i = 0; i < pending.size(); i++) {
            for (String childId : children.getOrDefault(pending.get(i), List.of())) {
                if (childId != null && expanded.add(childId)) pending.add(childId);
            }
        }

        Set<String> selectedModelIds = new HashSet<>(expanded);
        for (ModelView view : model.getViews()) {
            if (selectedModelIds.contains(view.getModelElementId()) && view.getDiagramId() != null) {
                expanded.add(view.getDiagramId());
            }
        }
        return expanded;
    }

    ValidationResult validate(ParsedModel model, Collection<String> categories, List<ValidationRule> availableRules) {
        return validate(model, selectCategories(categories, availableRules));
    }

    private List<ValidationRule> selectCategories(Collection<String> categories, List<ValidationRule> availableRules) {
        Set<String> selected = categories.stream().filter(java.util.Objects::nonNull)
                .map(value -> value.trim().toUpperCase(Locale.ROOT)).filter(value -> !value.isEmpty())
                .collect(Collectors.toSet());
        return availableRules.stream()
                .filter(rule -> {
                    String code = rule.getRuleCode();
                    int separator = code == null ? -1 : code.indexOf('-');
                    String category = separator > 0 ? code.substring(0, separator) : code;
                    return selected.contains(category.toUpperCase(Locale.ROOT));
                }).toList();
    }

    /**
     * 用指定的规则集合执行校验（不访问数据库）。
     *
     * <p>把规则来源从「数据库」解耦出来，有两个用处：
     * 1) 回归测试可以用内置规则种子做完全确定性的比对，不需要数据库；
     * 2) 支持离线/无库场景下的校验，便于单机交付时脱离 MySQL 运行。</p>
     */
    public ValidationResult validate(ParsedModel model, List<ValidationRule> rules) {
        return validate(model, rules, null, true);
    }

    /** 试跑调用方提供的临时规则，不读取或写入规则库；范围展开与正式校验一致。 */
    public ValidationResult validateRules(ParsedModel model, List<ValidationRule> rules,
                                          Set<String> scopeIds, boolean includeOnly) {
        return validate(model, rules, expandScopeIds(model, scopeIds), includeOnly);
    }

    private ValidationResult validate(ParsedModel model, List<ValidationRule> rules,
                                      Set<String> scopeIds, boolean includeOnly) {
        long start = System.nanoTime();
        checkInput(model);

        StructuralValidator.StructuralResult structural = structuralValidator.run(model);
        List<ModelIssue> issues = new ArrayList<>(structural.issues);

        int rulesExecuted = 0;
        int rulesMatched = 0;
        int rulesEnabled = 0;
        if (rules != null && !rules.isEmpty()) {
            Map<String, Object> context = buildContext(model);
            try (RuleScriptExecutor.Session scriptSession = scriptExecutor.openSession(context)) {
                for (ValidationRule rule : rules) {
                    if (rule == null || !rule.isEnabled()) {
                        continue;
                    }
                    rulesEnabled++;
                    List<Object> candidates = collectCandidates(rule, model);
                    if (scopeIds != null) {
                        candidates = filterScopedCandidates(candidates, scopeIds, includeOnly);
                    }
                    if (candidates.isEmpty()) {
                        continue;
                    }
                    rulesMatched++;
                    List<Map<String, Object>> elements = new ArrayList<>(candidates.size());
                    for (Object candidate : candidates) {
                        rulesExecuted++;
                        @SuppressWarnings("unchecked")
                        Map<String, Object> element = (Map<String, Object>) candidate;
                        elements.add(element);
                    }
                    List<Map<String, Object>> results = scriptSession.executeBatch(
                            rule.getRuleCode(), rule.getScript(), elements);
                    for (int i = 0; i < elements.size(); i++) {
                        Map<String, Object> element = elements.get(i);
                        Map<String, Object> outcome = results.get(i);
                        if (outcome.containsKey("error")) {
                            issues.add(ruleScriptError(rule, element, String.valueOf(outcome.get("error"))));
                        } else {
                            Object result = outcome.get("result");
                            if (!(result instanceof Boolean passed)) {
                                issues.add(ruleScriptError(rule, element, "脚本未返回布尔值"));
                            } else if (!passed) {
                                issues.add(ruleViolation(rule, element));
                            }
                        }
                    }
                }
            }
        }

        mergeParserIssues(model, issues);
        return buildResult(model, structural.statistics, issues, rulesExecuted, rulesMatched, rulesEnabled, start);
    }

    private List<Object> filterScopedCandidates(List<Object> candidates, Set<String> scopeIds, boolean includeOnly) {
        return candidates.stream().filter(candidate -> {
            if (!(candidate instanceof Map<?, ?> map)) return false;
            Object id = map.get("id");
            if (id == null) return false;
            boolean selected = scopeIds.contains(String.valueOf(id));
            return includeOnly == selected;
        }).toList();
    }

    /** 仅执行内置结构校验（不依赖数据库），便于脱离数据库快速自测 */
    public ValidationResult validateBuiltin(ParsedModel model) {
        long start = System.nanoTime();
        checkInput(model);
        StructuralValidator.StructuralResult structural = structuralValidator.run(model);
        List<ModelIssue> issues = new ArrayList<>(structural.issues);
        mergeParserIssues(model, issues);
        return buildResult(model, structural.statistics, issues, 0, 0, 0, start);
    }

    // ================= 规则脚本执行 =================

    private List<ValidationRule> enabledRules() {
        return ruleRepository.findAll().stream()
                .filter(ValidationRule::isEnabled)
                .collect(Collectors.toList());
    }

    /** 按规则的 targetType 收集候选对象（已绑定为脚本可读的 Map） */
    private List<Object> collectCandidates(ValidationRule rule, ParsedModel model) {
        String target = rule.getTargetType();
        if (blank(target)) {
            return List.of();
        }
        String t = target.trim();
        if (t.equals("*") || t.equalsIgnoreCase("Model Element") || t.equals("元素")) {
            List<Object> all = new ArrayList<>();
            for (ModelElement e : model.getElements()) {
                all.add(bindElement(e));
            }
            for (ModelDiagram d : model.getDiagrams()) {
                all.add(bindDiagram(d));
            }
            return all;
        }
        if (t.equalsIgnoreCase("Relation") || t.equals("关系")) {
            List<Object> all = new ArrayList<>();
            for (ModelRelation r : model.getRelations()) {
                if (isDiagramLink(r)) {
                    continue; // 图形连线由视图派生，不是模型语义关系
                }
                all.add(bindRelation(r));
            }
            return all;
        }
        Map<String, Set<String>> diagramKindTypes = diagramKindTypes(model);
        List<Object> out = new ArrayList<>();
        for (ModelElement e : model.getElements()) {
            if (matchesSemanticTarget(bindElement(e), t)) {
                out.add(bindElement(e));
            }
        }
        for (ModelRelation r : model.getRelations()) {
            if (isDiagramLink(r)) {
                continue; // 图形连线由视图派生，不作为关系类规则的候选对象
            }
            if (matchesSemanticTarget(bindRelation(r), t)) {
                out.add(bindRelation(r));
            }
        }
        for (ModelDiagram d : model.getDiagrams()) {
            if (matchesDiagramType(d.getType(), t) || matchesDiagramType(d.getMetaClass(), t)
                    || matchesStereotype(d.getStereotypes(), t)
                    || matchesDiagramKind(diagramKindTypes.get(d.getId()), t)) {
                out.add(bindDiagram(d));
            }
        }
        // 视图(views)只作为脚本上下文参与判定（context.views），不作为规则候选对象，
        // 避免与元素/关系重名的视图（如 kind=Class/Port）被重复命中。
        return out;
    }

    /**
     * 汇总每张图在 views[].kind 中体现的图类型（如 SysML Block Definition Diagram）。
     * 解析结果的 diagrams[].type 统一为 uml:Diagram，真实图类型只出现在视图 kind 上，
     * 因此图级规则需要据此匹配，否则图级规则会全部空转。
     */
    private Map<String, Set<String>> diagramKindTypes(ParsedModel model) {
        Map<String, Set<String>> result = new HashMap<>();
        for (ModelView v : model.getViews()) {
            if (blank(v.getDiagramId()) || blank(v.getKind())) {
                continue;
            }
            if (!v.getKind().toLowerCase(Locale.ROOT).contains("diagram")) {
                continue;
            }
            result.computeIfAbsent(v.getDiagramId(), key -> new HashSet<>()).add(v.getKind());
        }
        return result;
    }

    /**
     * 解析模块把图上的连线也输出成 relations 条目（id 形如 diagram-link:uuid，
     * metaClass 不带 uml: 前缀，sourceXPath 指向 filePart/mdOwnedViews）。
     * 这类条目属于视图层数据，不是模型里的关系，规则校验不应把它当关系处理。
     */
    private static boolean isDiagramLink(ModelRelation relation) {
        return relation != null && relation.getId() != null
                && relation.getId().startsWith("diagram-link:");
    }

    /**
     * 图形视图：图上真实的一个图形（节点或连线）。
     * 每张图还会附带 3 条非图形记录——图表示(diagramRepresentation)、
     * 整图外框(DiagramFrame)、以及 kind 直接写成图类型名的图框。
     * 图级规则统计视图数量、比较元素尺寸时需要排除它们。
     */
    private static boolean isGraphicView(ModelView view) {
        if (view == null || view.getKind() == null || view.getKind().isBlank()) {
            return false;
        }
        String kind = view.getKind().trim();
        if (kind.equalsIgnoreCase("diagramRepresentation")) {
            return false;
        }
        return !kind.toLowerCase(Locale.ROOT).contains("diagram");
    }

    /**
     * 图类型名按“图类型”精确匹配（兼容 SysML 前缀与 Diagram 后缀），
     * 避免 target=Block 命中 Block Definition Diagram 这类子串误配。
     */
    private boolean matchesDiagramKind(Set<String> viewKinds, String target) {
        if (viewKinds == null) return false;
        for (String kind : viewKinds) if (matchesDiagramType(kind, target)) return true;
        return false;
    }

    private boolean matchesDiagramType(String actual, String target) {
        if (blank(actual) || blank(target)) return false;
        String a = actual.trim();
        if (a.regionMatches(true, 0, "SysML ", 0, 6)) a = a.substring(6);
        if (target.equalsIgnoreCase("Diagram"))
            return ModelTypeHierarchy.key(a).equals("diagram") || a.toLowerCase(Locale.ROOT).endsWith(" diagram");
        if (a.equalsIgnoreCase(target)) return true;
        return a.equalsIgnoreCase(target + " Diagram");
    }

    private boolean matchesType(String actual, String target) {
        return ModelTypeHierarchy.matches(actual, target);
    }

    /** Explicit union, e.g. Interface|InterfaceBlock; this is not UML inheritance. */
    private boolean matchesSemanticTarget(Map<String, Object> object, String target) {
        for (String type : target.split("[|]")) {
            if (ModelTypeHierarchy.is(object, type.trim())) return true;
        }
        return false;
    }

    private boolean matchesStereotype(List<String> stereotypes, String target) {
        if (stereotypes == null) {
            return false;
        }
        for (String s : stereotypes) {
            if (matchesType(s, target)) {
                return true;
            }
        }
        return false;
    }

    // ================= 对象绑定（DTO -> 脚本可读 Map） =================

    private Map<String, Object> buildContext(ParsedModel model) {
        Map<String, Object> context = new LinkedHashMap<>();
        List<Object> elements = new ArrayList<>();
        for (ModelElement e : model.getElements()) {
            elements.add(bindElement(e));
        }
        List<Object> relations = new ArrayList<>();
        for (ModelRelation r : model.getRelations()) {
            relations.add(bindRelation(r));
        }
        List<Object> diagrams = new ArrayList<>();
        for (ModelDiagram d : model.getDiagrams()) {
            diagrams.add(bindDiagram(d));
        }
        List<Object> views = new ArrayList<>();
        for (ModelView v : model.getViews()) {
            views.add(bindView(v));
        }
        context.put("elements", elements);
        context.put("relations", relations);
        context.put("diagrams", diagrams);
        context.put("views", views);
        Map<String, Boolean> externalReferenceIds = new LinkedHashMap<>();
        Object external = model.getIndexes().get("externalReferences");
        if (external instanceof List<?> refs) {
            for (Object ref : refs) {
                Object id = ref instanceof Map<?, ?> map ? map.get("id") : ref;
                if (id != null && !id.toString().isBlank()) externalReferenceIds.put(id.toString(), true);
            }
        }
        context.put("externalReferenceIds", externalReferenceIds);
        putScriptIndexes(context, elements, relations, diagrams, views);
        context.put("directRequirementViolations", DirectRequirementChecks.evaluate(model));
        return context;
    }

    /**
     * 预建索引并写入脚本上下文，供规则脚本按 key 直取。
     *
     * <p>规则脚本是树解释执行的，一次全表扫描的常数成本远高于 Java 侧的一次 Map 查找；
     * 而"规则数 × 候选数 × 全表长度"会让校验整体退化成 O(n²)~O(n³)。实测在
     * 840 元素/528 关系/1200 视图的模型上，GEN-005 一条规则就因重复全量扫描 views
     * 占到总耗时的 44.7%。索引化后复杂度回到 O(n)。</p>
     *
     * <p>键与值的约定必须和 {@link RuleScriptEngine} 一致：脚本做下标访问时引擎会执行
     * {@code map.get(String.valueOf(index))}，因此这里也用 {@link #indexKey(Object)} 生成键，
     * null 统一落成字符串 "null"，脚本里的 {@code idx[element.ownerId]} 才能命中。
     * 元素/关系/视图的 id 允许重复（解析结果里可能真有重复 ID），所以一律用列表承载，
     * 保证"存在性"判定与原来的线性扫描完全等价。</p>
     */
    private void putScriptIndexes(Map<String, Object> context, List<Object> elements,
                                  List<Object> relations, List<Object> diagrams,
                                  List<Object> views) {
        Map<String, List<Object>> elementsById = new LinkedHashMap<>();
        Map<String, List<Object>> childrenByOwner = new LinkedHashMap<>();
        Map<String, Map<String, Integer>> siblingNameCount = new LinkedHashMap<>();
        Map<String, Map<String, Integer>> typedSiblingNameCount = new LinkedHashMap<>();
        for (Object item : elements) {
            Map<String, Object> element = asMap(item);
            if (element == null) {
                continue;
            }
            elementsById.computeIfAbsent(indexKey(element.get("id")), k -> new ArrayList<>())
                    .add(element);
            childrenByOwner.computeIfAbsent(indexKey(element.get("ownerId")), k -> new ArrayList<>()).add(element);
            siblingNameCount
                    .computeIfAbsent(indexKey(element.get("ownerId")), k -> new LinkedHashMap<>())
                    .merge(indexKey(element.get("name")), 1, Integer::sum);
            String typeKey = indexKey(element.get("siblingNameKey"));
            typedSiblingNameCount
                    .computeIfAbsent(indexKey(element.get("ownerId")), k -> new LinkedHashMap<>())
                    .merge(typeKey, 1, Integer::sum);
        }

        Map<String, List<Object>> relationsById = new LinkedHashMap<>();
        Map<String, List<Object>> relationsByElement = new LinkedHashMap<>();
        Map<String, List<Object>> semanticRelationsByElement = new LinkedHashMap<>();
        for (Object item : relations) {
            Map<String, Object> relation = asMap(item);
            if (relation == null) {
                continue;
            }
            relationsById.computeIfAbsent(indexKey(relation.get("id")), k -> new ArrayList<>())
                    .add(relation);
            // 同一条关系最多在每个端点桶里出现一次：自环关系若重复计入，
            // 会让"按过渡次数统计"的规则（如 STM-004）把入度/出度算成两倍。
            String sourceKey = indexKey(relation.get("sourceId"));
            String targetKey = indexKey(relation.get("targetId"));
            relationsByElement.computeIfAbsent(sourceKey, k -> new ArrayList<>()).add(relation);
            if (!targetKey.equals(sourceKey)) relationsByElement.computeIfAbsent(targetKey, k -> new ArrayList<>()).add(relation);
            Set<String> endpointKeys = new LinkedHashSet<>();
            endpointKeys.add(indexKey(relation.get("sourceId")));
            endpointKeys.add(indexKey(relation.get("targetId")));
            for (String side : List.of("sourceIds", "targetIds")) {
                if (relation.get(side) instanceof List<?> ids) for (Object id : ids) endpointKeys.add(indexKey(id));
            }
            if (ModelTypeHierarchy.is(relation, "Generalization")) endpointKeys.add(indexKey(relation.get("ownerId")));
            if (!Boolean.TRUE.equals(relation.get("diagramLink"))) {
                for (String key : endpointKeys) semanticRelationsByElement.computeIfAbsent(key, k -> new ArrayList<>()).add(relation);
            }
        }

        Map<String, List<Object>> viewsByDiagram = new LinkedHashMap<>();
        Map<String, List<Object>> viewsByElement = new LinkedHashMap<>();
        Map<String, List<Object>> diagramsById = new LinkedHashMap<>();
        for (Object item : diagrams) {
            Map<String, Object> diagram = asMap(item);
            if (diagram != null) diagramsById.computeIfAbsent(indexKey(diagram.get("id")), k -> new ArrayList<>()).add(diagram);
        }
        Map<String, List<Object>> graphicViewsByDiagram = new LinkedHashMap<>();
        for (Object item : views) {
            Map<String, Object> view = asMap(item);
            if (view == null) {
                continue;
            }
            boolean part = ModelTypeHierarchy.key(view.get("kind")).equals("part");
            if (!part) for (Object element : elementsById.getOrDefault(indexKey(view.get("modelElementId")), List.of())) {
                Map<String, Object> e = asMap(element);
                if (e != null && ModelTypeHierarchy.is(e, "Property") && !ModelTypeHierarchy.is(e, "Port")
                        && (ModelTypeHierarchy.is(e, "PartProperty") || "composite".equals(e.get("aggregation")))) part = true;
            }
            view.put("_validationPart", part);
            String diagramKey = indexKey(view.get("diagramId"));
            viewsByDiagram.computeIfAbsent(diagramKey, k -> new ArrayList<>()).add(view);
            viewsByElement.computeIfAbsent(indexKey(view.get("modelElementId")), k -> new ArrayList<>()).add(view);
            if (Boolean.TRUE.equals(view.get("graphic"))) {
                graphicViewsByDiagram.computeIfAbsent(diagramKey, k -> new ArrayList<>())
                        .add(view);
            }
        }

        Map<String, Map<String, Integer>> diagramNameCount = new LinkedHashMap<>();
        // 图名索引有两套键：diagramNameCount 只按名字（历史口径，自定义规则可能还在用），
        // diagramTypeNameCount 按「类型|名字」。不同图种同名（内部块图 + 参数图成对出现）
        // 是合法建模，用只按名字的索引会把成对图误报成重名。
        Map<String, Map<String, Integer>> diagramTypeNameCount = new LinkedHashMap<>();
        for (Object item : diagrams) {
            Map<String, Object> diagram = asMap(item);
            if (diagram == null) {
                continue;
            }
            String ownerKey = indexKey(diagram.get("ownerId"));
            diagramNameCount
                    .computeIfAbsent(ownerKey, k -> new LinkedHashMap<>())
                    .merge(indexKey(diagram.get("name")), 1, Integer::sum);
            diagramTypeNameCount
                    .computeIfAbsent(ownerKey, k -> new LinkedHashMap<>())
                    .merge(indexKey(diagram.get("type")) + "|" + indexKey(diagram.get("name")).trim(),
                            1, Integer::sum);
        }

        Map<String, Boolean> connectedPortIds = new LinkedHashMap<>();
        for (Object item : relations) {
            Map<String, Object> r = asMap(item);
            if (r == null || Boolean.TRUE.equals(r.get("diagramLink"))
                    || !ModelTypeHierarchy.is(r, "Connector")) continue;
            for (String field : List.of("sourceId", "targetId")) {
                if (r.get(field) != null) connectedPortIds.put(indexKey(r.get(field)), true);
            }
            Object children = r.get("childrenIds");
            if (!(children instanceof List<?> ids)) continue;
            for (Object id : ids) {
                for (Object endItem : elementsById.getOrDefault(indexKey(id), List.of())) {
                    Map<String, Object> end = asMap(endItem);
                    if (end != null && ModelTypeHierarchy.is(end, "ConnectorEnd")
                            && end.get("role") != null) connectedPortIds.put(indexKey(end.get("role")), true);
                }
            }
        }
        Map<String, String> diagramTypes = new LinkedHashMap<>();
        for (Object item : diagrams) {
            Map<String, Object> d = asMap(item);
            if (d != null) diagramTypes.put(indexKey(d.get("id")), indexKey(d.get("type")));
        }
        for (Object item : views) {
            Map<String, Object> v = asMap(item);
            if (v != null && matchesDiagramType(indexKey(v.get("kind")), "Internal Block Diagram"))
                diagramTypes.put(indexKey(v.get("diagramId")), "Internal Block Diagram");
        }
        Map<String, Boolean> ibdPartIds = new LinkedHashMap<>();
        for (Object item : diagrams) {
            Map<String, Object> d = asMap(item);
            if (d == null || !matchesDiagramType(diagramTypes.get(indexKey(d.get("id"))), "Internal Block Diagram")) continue;
            for (Object viewItem : viewsByDiagram.getOrDefault(indexKey(d.get("id")), List.of())) {
                Map<String, Object> v = asMap(viewItem);
                if (v != null && Boolean.TRUE.equals(v.get("_validationPart")) && v.get("modelElementId") != null)
                    ibdPartIds.put(indexKey(v.get("modelElementId")), true);
            }
        }
        Set<String> ibdViewElementIds = new HashSet<>();
        for (Object item : views) {
            Map<String, Object> v = asMap(item);
            if (v != null && diagramTypes.getOrDefault(indexKey(v.get("diagramId")), "").contains("Internal Block Diagram"))
                ibdViewElementIds.add(indexKey(v.get("modelElementId")));
        }
        Set<String> ibdEndpointPairs = new HashSet<>();
        for (Object item : relations) {
            Map<String, Object> r = asMap(item);
            if (r != null && Boolean.TRUE.equals(r.get("diagramLink"))
                    && ModelTypeHierarchy.is(r, "Connector")
                    && diagramTypes.getOrDefault(indexKey(r.get("ownerId")), "").contains("Internal Block Diagram")) {
                ibdEndpointPairs.add(indexKey(r.get("sourceId")) + "|" + indexKey(r.get("targetId")));
                ibdEndpointPairs.add(indexKey(r.get("targetId")) + "|" + indexKey(r.get("sourceId")));
            }
        }
        Map<String, Boolean> ibdConnectorIds = new LinkedHashMap<>();
        for (Object item : relations) {
            Map<String, Object> r = asMap(item);
            if (r == null || Boolean.TRUE.equals(r.get("diagramLink")) || !ModelTypeHierarchy.is(r, "Connector")) continue;
            List<String> roles = new ArrayList<>();
            if (r.get("childrenIds") instanceof List<?> ids) {
                for (Object id : ids) {
                    for (Object endItem : elementsById.getOrDefault(indexKey(id), List.of())) {
                        Map<String, Object> end = asMap(endItem);
                        if (end != null && ModelTypeHierarchy.is(end, "ConnectorEnd") && end.get("role") != null)
                            roles.add(indexKey(end.get("role")));
                    }
                }
            }
            String a = roles.size() >= 2 ? roles.get(0) : indexKey(r.get("sourceId"));
            String b = roles.size() >= 2 ? roles.get(1) : indexKey(r.get("targetId"));
            if (ibdViewElementIds.contains(indexKey(r.get("id"))) || ibdEndpointPairs.contains(a + "|" + b))
                ibdConnectorIds.put(indexKey(r.get("id")), true);
        }
        Map<String, List<String>> specializations = new LinkedHashMap<>();
        for (Object item : relations) {
            Map<String, Object> r = asMap(item);
            if (r == null || Boolean.TRUE.equals(r.get("diagramLink")) || !ModelTypeHierarchy.is(r, "Generalization")) continue;
            Object specific = r.get("sourceId");
            // UML owned generalizations may omit an explicit specific/source: the classifier owns the edge.
            if (specific == null) specific = r.get("ownerId");
            if (specific != null && r.get("targetId") != null && elementsById.containsKey(indexKey(specific)))
                specializations.computeIfAbsent(indexKey(r.get("targetId")), k -> new ArrayList<>()).add(indexKey(specific));
        }
        Map<String, Boolean> typesWithPort = new LinkedHashMap<>();
        java.util.ArrayDeque<String> portOwners = new java.util.ArrayDeque<>();
        for (Object item : elements) {
            Map<String, Object> e = asMap(item);
            if (e == null) continue;
            if (ModelTypeHierarchy.is(e, "Port") && e.get("ownerId") != null) portOwners.add(indexKey(e.get("ownerId")));
            if (e.get("childrenIds") instanceof List<?> children) {
                for (Object id : children) for (Object child : elementsById.getOrDefault(indexKey(id), List.of()))
                    if (ModelTypeHierarchy.is(asMap(child), "Port")) portOwners.add(indexKey(e.get("id")));
            }
        }
        while (!portOwners.isEmpty()) {
            String id = portOwners.removeFirst();
            if (typesWithPort.putIfAbsent(id, true) != null) continue;
            portOwners.addAll(specializations.getOrDefault(id, List.of()));
        }
        context.put("typesWithPort", typesWithPort);
        context.put("ibdConnectorIds", ibdConnectorIds);
        context.put("connectedPortIds", connectedPortIds);
        context.put("ibdPartIds", ibdPartIds);
        context.put("cyclicDependencyIds", cyclicRelationIds(relations, "Dependency"));
        context.put("cyclicGeneralizationIds", cyclicRelationIds(relations, "Generalization"));
        Map<String, List<String>> compositeGraph = new LinkedHashMap<>();
        for (Object item : elements) {
            Map<String, Object> e = asMap(item);
            if (e != null && "composite".equals(e.get("aggregation"))
                    && e.get("ownerId") != null && e.get("type") != null)
                compositeGraph.computeIfAbsent(indexKey(e.get("ownerId")), k -> new ArrayList<>())
                        .add(indexKey(e.get("type")));
        }
        Map<String, Boolean> cyclicCompositeIds = new LinkedHashMap<>();
        for (String id : compositeGraph.keySet()) {
            if (graphReachable(compositeGraph, id).contains(id)) cyclicCompositeIds.put(id, true);
        }
        context.put("cyclicCompositeIds", cyclicCompositeIds);

        context.put("elementsById", elementsById);
        context.put("childrenByOwner", childrenByOwner);
        context.put("viewsByElement", viewsByElement);
        context.put("diagramsById", diagramsById);
        context.put("relationsById", relationsById);
        context.put("relationsByElement", relationsByElement);
        context.put("semanticRelationsByElement", semanticRelationsByElement);
        context.put("viewsByDiagram", viewsByDiagram);
        context.put("graphicViewsByDiagram", graphicViewsByDiagram);
        context.put("siblingNameCount", siblingNameCount);
        context.put("typedSiblingNameCount", typedSiblingNameCount);
        context.put("diagramNameCount", diagramNameCount);
        context.put("diagramTypeNameCount", diagramTypeNameCount);
    }

    private static String relationKind(Map<String, Object> relation) {
        Object kind = relation.get("kind");
        return indexKey(kind == null ? relation.get("metaClass") : kind);
    }

    /** 按目标节点缓存完整可达集合；不截断深度，不在脚本中递归扫描全表。 */
    private static Map<String, Boolean> cyclicRelationIds(List<Object> relations, String kind) {
        Map<String, List<String>> graph = new LinkedHashMap<>();
        for (Object item : relations) {
            Map<String, Object> r = asMap(item);
            if (r == null || Boolean.TRUE.equals(r.get("diagramLink"))
                    || !ModelTypeHierarchy.is(r, kind)
                    || r.get("sourceId") == null || r.get("targetId") == null) continue;
            graph.computeIfAbsent(indexKey(r.get("sourceId")), k -> new ArrayList<>())
                    .add(indexKey(r.get("targetId")));
        }
        Map<String, Boolean> result = new LinkedHashMap<>();
        Map<String, Set<String>> reachable = new LinkedHashMap<>();
        for (Object item : relations) {
            Map<String, Object> r = asMap(item);
            if (r == null || Boolean.TRUE.equals(r.get("diagramLink"))
                    || !ModelTypeHierarchy.is(r, kind)
                    || r.get("sourceId") == null || r.get("targetId") == null) continue;
            String source = indexKey(r.get("sourceId"));
            String target = indexKey(r.get("targetId"));
            Set<String> seen = reachable.computeIfAbsent(target, key -> graphReachable(graph, key));
            if (source.equals(target) || seen.contains(source)) result.put(indexKey(r.get("id")), true);
        }
        return result;
    }

    private static Set<String> graphReachable(Map<String, List<String>> graph, String from) {
        Set<String> seen = new HashSet<>();
        java.util.ArrayDeque<String> pending = new java.util.ArrayDeque<>(graph.getOrDefault(from, List.of()));
        while (!pending.isEmpty()) {
            String id = pending.removeFirst();
            if (!seen.add(id)) continue;
            pending.addAll(graph.getOrDefault(id, List.of()));
        }
        return seen;
    }

    /** 与脚本引擎 {@code map.get(String.valueOf(index))} 的取值约定保持一致 */
    private static String indexKey(Object key) {
        return String.valueOf(key);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> asMap(Object value) {
        return value instanceof Map<?, ?> ? (Map<String, Object>) value : null;
    }

    private Map<String, Object> bindElement(ModelElement e) {
        Map<String, Object> m = new LinkedHashMap<>();
        if (e.getAttributes() != null) {
            m.putAll(e.getAttributes());
        }
        m.put("id", e.getId());
        m.put("metaClass", e.getMetaClass());
        m.put("name", e.getName());
        m.put("qualifiedName", e.getQualifiedName());
        m.put("ownerId", e.getOwnerId());
        m.put("childrenIds", listOrEmpty(e.getChildrenIds()));
        m.put("stereotypes", listOrEmpty(e.getStereotypes()));
        List<String> nameStereotypes = new ArrayList<>(listOrEmpty(e.getStereotypes()));
        nameStereotypes.sort(String::compareTo);
        m.put("siblingNameKey", e.getMetaClass() + "|" + String.join(",", nameStereotypes)
                + "|" + (e.getName() == null ? "" : e.getName().trim()));
        m.put("_validationTypes", ModelTypeHierarchy.types(e.getMetaClass(), e.getStereotypes()));
        m.put("sourceXPath", e.getSourceXPath());
        return m;
    }

    private Map<String, Object> bindRelation(ModelRelation r) {
        Map<String, Object> m = new LinkedHashMap<>();
        if (r.getAttributes() != null) {
            m.putAll(r.getAttributes());
        }
        m.put("id", r.getId());
        m.put("metaClass", r.getMetaClass());
        m.put("kind", r.getKind());
        m.put("name", r.getName());
        m.put("qualifiedName", r.getQualifiedName());
        m.put("ownerId", r.getOwnerId());
        m.put("childrenIds", listOrEmpty(r.getChildrenIds()));
        m.put("stereotypes", listOrEmpty(r.getStereotypes()));
        m.put("sourceXPath", r.getSourceXPath());
        m.put("sourceId", r.getSourceId());
        m.put("targetId", r.getTargetId());
        m.put("sourceIds", listOrEmpty(r.getSourceIds()));
        m.put("targetIds", listOrEmpty(r.getTargetIds()));
        m.put("endIds", listOrEmpty(r.getEndIds()));
        m.put("direction", r.getDirection());
        m.put("diagramLink", isDiagramLink(r));
        m.put("_validationTypes", ModelTypeHierarchy.types(r.getMetaClass(), r.getKind(), r.getStereotypes()));
        return m;
    }

    private Map<String, Object> bindDiagram(ModelDiagram d) {
        Map<String, Object> m = new LinkedHashMap<>();
        if (d.getAttributes() != null) {
            m.putAll(d.getAttributes());
        }
        m.put("id", d.getId());
        m.put("metaClass", d.getMetaClass());
        m.put("type", d.getType());
        m.put("name", d.getName());
        m.put("qualifiedName", d.getQualifiedName());
        m.put("ownerId", d.getOwnerId());
        m.put("childrenIds", listOrEmpty(d.getChildrenIds()));
        m.put("stereotypes", listOrEmpty(d.getStereotypes()));
        m.put("sourceXPath", d.getSourceXPath());
        m.put("imageRef", d.getImageRef());
        m.put("rootViewId", d.getRootViewId());
        m.put("viewIds", listOrEmpty(d.getViewIds()));
        return m;
    }

    private Map<String, Object> bindView(ModelView v) {
        Map<String, Object> m = new LinkedHashMap<>();
        if (v.getStyle() != null) {
            m.putAll(v.getStyle());
        }
        m.put("id", v.getId());
        m.put("diagramId", v.getDiagramId());
        m.put("modelElementId", v.getModelElementId());
        m.put("kind", v.getKind());
        m.put("_validationKind", ModelTypeHierarchy.key(v.getKind()));
        m.put("bounds", v.getBounds());
        m.put("waypoints", v.getWaypoints());
        m.put("label", v.getLabel());
        m.put("sourceXPath", v.getSourceXPath());
        m.put("graphic", isGraphicView(v));
        m.put("_validationTypes", ModelTypeHierarchy.types(v.getKind()));
        return m;
    }

    // ================= 问题合并与结果组装 =================

    private void mergeParserIssues(ParsedModel model, List<ModelIssue> issues) {
        if (model.getIssues() == null || model.getIssues().isEmpty()) {
            return;
        }
        Set<String> seen = new HashSet<>();
        for (ModelIssue issue : issues) {
            seen.add(dedupKey(issue));
        }
        for (ModelIssue parserIssue : model.getIssues()) {
            if (parserIssue == null) {
                continue;
            }
            if (seen.contains(dedupKey(parserIssue))) {
                continue; // 与内置/规则问题重复，跳过
            }
            parserIssue.setSeverity(normalizeSeverity(parserIssue.getSeverity()));
            if (blank(parserIssue.getSource())) {
                parserIssue.setSource("parser");
            }
            issues.add(parserIssue);
            seen.add(dedupKey(parserIssue));
        }
    }

    private String dedupKey(ModelIssue issue) {
        return (issue.getCode() == null ? "" : issue.getCode())
                + "|" + (issue.getElementId() == null ? "" : issue.getElementId())
                + "|" + (issue.getReferenceId() == null ? "" : issue.getReferenceId());
    }

    private String normalizeSeverity(String severity) {
        if (severity == null) {
            return "WARNING";
        }
        String s = severity.trim().toUpperCase(Locale.ROOT);
        if (s.equals("BLOCKER") || s.equals("ERROR") || s.equals("WARNING") || s.equals("INFO")) {
            return s;
        }
        return "WARNING";
    }

    private ValidationResult buildResult(ParsedModel model, ModelStatistics stats, List<ModelIssue> issues,
                                         int rulesExecuted, int rulesMatched, int rulesEnabled, long startNanos) {
        long dangling = issues.stream()
                .filter(i -> StructuralValidator.CODE_DANGLING_REFERENCE.equals(i.getCode())).count();
        long duplicates = issues.stream()
                .filter(i -> StructuralValidator.CODE_DUPLICATE_ID.equals(i.getCode())).count();
        stats.setDanglingReferences((int) dangling);
        stats.setDuplicateIds((int) duplicates);

        ValidationResult result = new ValidationResult();
        result.setModelId(model.getId());
        result.setIssues(issues);
        result.setStatistics(stats);
        result.setRulesExecuted(rulesExecuted);
        result.setRulesMatched(rulesMatched);
        result.setRulesEnabled(rulesEnabled);
        Map<String, Long> severityCounts = countBySeverity(issues);
        result.setSeverityCounts(severityCounts);
        result.setDurationMs((System.nanoTime() - startNanos) / 1_000_000);
        return result;
    }

    private Map<String, Long> countBySeverity(List<ModelIssue> issues) {
        Map<String, Long> counts = new LinkedHashMap<>();
        for (Severity severity : Severity.values()) {
            counts.put(severity.name(), 0L);
        }
        for (ModelIssue issue : issues) {
            String severity = issue.getSeverity() != null ? issue.getSeverity() : "WARNING";
            counts.merge(severity, 1L, Long::sum);
        }
        return counts;
    }

    private ModelIssue ruleViolation(ValidationRule rule, Map<String, Object> element) {
        ModelIssue issue = new ModelIssue();
        issue.setStage("validate");
        issue.setCode(rule.getRuleCode());
        issue.setSeverity(rule.getSeverity().name());
        issue.setMessage(rule.getMessage() != null ? rule.getMessage() : rule.getRuleName());
        issue.setXpath(str(element.get("sourceXPath")));
        issue.setElementId(str(element.get("id")));
        issue.setSource("rule");
        issue.setRuleCode(rule.getRuleCode());
        issue.setRuleName(rule.getRuleName());
        return issue;
    }

    private ModelIssue ruleScriptError(ValidationRule rule, Map<String, Object> element, String detail) {
        ModelIssue issue = new ModelIssue();
        issue.setStage("validate");
        issue.setCode(CODE_RULE_SCRIPT_ERROR);
        issue.setSeverity(Severity.ERROR.name());
        issue.setMessage("规则脚本执行失败 [" + rule.getRuleCode() + "]：" + detail);
        issue.setXpath(str(element.get("sourceXPath")));
        issue.setElementId(str(element.get("id")));
        issue.setSource("rule");
        issue.setRuleCode(rule.getRuleCode());
        issue.setRuleName(rule.getRuleName());
        return issue;
    }

    private void checkInput(ParsedModel model) {
        if (model == null) {
            throw new IllegalArgumentException("校验输入不能为空");
        }
    }

    private List<String> listOrEmpty(List<String> list) {
        return list != null ? list : List.of();
    }

    private String str(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
