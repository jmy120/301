package com.example.sysmlmodelchecker.controller;

import com.example.sysmlmodelchecker.model.Result;
import com.example.sysmlmodelchecker.model.Severity;
import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.model.dto.ModelIssue;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import com.example.sysmlmodelchecker.model.dto.ValidationResult;
import com.example.sysmlmodelchecker.service.RuleService;
import com.example.sysmlmodelchecker.service.validation.ModelValidationService;
import com.example.sysmlmodelchecker.service.validation.RuleScriptLibrary;
import com.example.sysmlmodelchecker.service.report.RuleCatalogRenderer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/rules")
public class RuleController {

    private final RuleService ruleService;
    private final ObjectMapper objectMapper;
    private final ModelValidationService validationService;

    public RuleController(RuleService ruleService, ObjectMapper objectMapper, ModelValidationService validationService) {
        this.ruleService = ruleService;
        this.objectMapper = objectMapper;
        this.validationService = validationService;
    }

    /** 执行未保存脚本，仅读取模型，不写规则、任务或问题记录。 */
    @PostMapping("/dry-run")
    public Result<Map<String, Object>> dryRun(@RequestBody JsonNode request) {
        try {
            JsonNode ruleNode = request.path("rule");
            String targetType = ruleNode.path("targetType").asString("").trim();
            String script = ruleNode.path("script").asString("");
            if (targetType.isEmpty()) return Result.error("检测对象不能为空");
            if (script.isBlank()) return Result.error("求解脚本不能为空");

            ValidationRule rule = new ValidationRule();
            String code = ruleNode.path("ruleCode").asString("").trim();
            rule.setRuleCode(code.isEmpty() ? "DRY-RUN" : code);
            String name = ruleNode.path("ruleName").asString("").trim();
            rule.setRuleName(name.isEmpty() ? "临时试跑规则" : name);
            rule.setTargetType(targetType);
            rule.setScript(script);
            rule.setMessage(ruleNode.path("message").asString(""));
            String severity = ruleNode.path("severity").asString("WARNING").trim();
            try { rule.setSeverity(severity.isEmpty() ? Severity.WARNING : Severity.valueOf(severity.toUpperCase(java.util.Locale.ROOT))); }
            catch (IllegalArgumentException e) { return Result.error("严重程度无效"); }
            rule.setEnabled(true);

            JsonNode modelNode = request.get("model");
            if (modelNode == null || modelNode.isNull()) return Result.error("模型数据不能为空");
            ParsedModel model = objectMapper.treeToValue(modelNode, ParsedModel.class);
            Set<String> scopeIds = null;
            boolean includeOnly = true;
            JsonNode scope = request.get("elementScope");
            if (scope != null && scope.isObject()) {
                includeOnly = !"exclude".equalsIgnoreCase(scope.path("mode").asString("include"));
                Set<String> idsSet = new HashSet<>();
                JsonNode ids = scope.path("ids");
                if (ids.isArray()) ids.forEach(id -> idsSet.add(id.asString()));
                scopeIds = idsSet;
            }

            ValidationResult result = validationService.validateRules(model, List.of(rule), scopeIds, includeOnly);
            return Result.success(dryRunSummary(result, rule.getRuleCode()), "试跑完成");
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        } catch (Exception e) {
            return Result.error("试跑失败：" + e.getMessage());
        }
    }

    private Map<String, Object> dryRunSummary(ValidationResult result, String code) {
        List<ModelIssue> issues = result.getIssues().stream()
                .filter(issue -> "rule".equals(issue.getSource()) && code.equals(issue.getRuleCode())).toList();
        List<ModelIssue> errors = issues.stream()
                .filter(issue -> ModelValidationService.CODE_RULE_SCRIPT_ERROR.equals(issue.getCode())).toList();
        List<ModelIssue> hits = issues.stream()
                .filter(issue -> !ModelValidationService.CODE_RULE_SCRIPT_ERROR.equals(issue.getCode())).toList();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("candidates", result.getRulesExecuted());
        data.put("hits", hits.size());
        data.put("scriptErrors", errors.size());
        data.put("passes", Math.max(0, result.getRulesExecuted() - hits.size() - errors.size()));
        data.put("elapsedMs", result.getDurationMs());
        data.put("samples", hits.stream().limit(20).map(issue -> Map.of(
                "elementId", issue.getElementId() == null ? "" : issue.getElementId(),
                "xpath", issue.getXpath() == null ? "" : issue.getXpath(),
                "message", issue.getMessage() == null ? "" : issue.getMessage())).toList());
        data.put("errorSamples", errors.stream().limit(5).map(issue -> Map.of(
                "elementId", issue.getElementId() == null ? "" : issue.getElementId(),
                "message", issue.getMessage() == null ? "" : issue.getMessage())).toList());
        return data;
    }

    /** 创建规则 */
    @PostMapping
    public Result<ValidationRule> create(@RequestBody ValidationRule rule) {
        try {
            return Result.success(ruleService.create(rule), "规则创建成功");
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 更新规则 */
    @PutMapping("/{id}")
    public Result<ValidationRule> update(@PathVariable Long id,
                                         @RequestBody ValidationRule rule) {
        try {
            return Result.success(ruleService.update(id, rule), "规则更新成功");
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 删除规则 */
    @DeleteMapping("/{id}")
    public Result<Void> delete(@PathVariable Long id) {
        try {
            ruleService.delete(id);
            return Result.success(null, "规则删除成功");
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 查询规则详情 */
    @GetMapping("/{id}")
    public Result<ValidationRule> detail(@PathVariable Long id) {
        try {
            return Result.success(ruleService.findById(id), "查询成功");
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 导出包含必要公共函数的完整脚本。 */
    @GetMapping("/{id}/script")
    public Result<String> standaloneScript(@PathVariable Long id) {
        try {
            return Result.success(RuleScriptLibrary.standalone(ruleService.findById(id).getScript()), "脚本已补齐公共函数");
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 分页查询规则列表，支持关键字/检测对象/严重程度/状态筛选 */
    @GetMapping
    public Result<Page<ValidationRule>> list(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String targetType,
            @RequestParam(required = false) Severity severity,
            @RequestParam(required = false) Boolean enabled,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return Result.success(
                ruleService.search(keyword, targetType, severity, enabled, page, size),
                "查询成功");
    }

    /** 启用/停用规则 */
    @PutMapping("/{id}/status")
    public Result<ValidationRule> setStatus(@PathVariable Long id,
                                           @RequestBody Map<String, Boolean> body) {
        try {
            boolean enabled = Boolean.TRUE.equals(body.get("enabled"));
            return Result.success(ruleService.setEnabled(id, enabled), "状态更新成功");
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        }
    }

    /** 批量启用/停用规则（前端勾选多条后一键操作） */
    @PutMapping("/batch/status")
    public Result<Integer> setBatchStatus(@RequestBody Map<String, Object> body) {
        try {
            List<Long> ids = new ArrayList<>();
            Object rawIds = body == null ? null : body.get("ids");
            if (rawIds instanceof List<?> list) {
                for (Object item : list) {
                    if (item instanceof Number number) {
                        ids.add(number.longValue());
                    } else if (item != null) {
                        try {
                            ids.add(Long.valueOf(item.toString()));
                        } catch (NumberFormatException ignored) {
                            // 忽略无法解析的ID
                        }
                    }
                }
            }
            boolean enabled = body != null && Boolean.TRUE.equals(body.get("enabled"));
            int count = ruleService.setEnabledBatch(ids, enabled);
            return Result.success(count, enabled ? "批量启用成功：" + count + " 条" : "批量停用成功：" + count + " 条");
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        }
    }

    @PostMapping("/batch/delete")
    public Result<Integer> deleteBatch(@RequestBody Map<String, List<Long>> body) {
        try {
            int count = ruleService.deleteBatch(body == null ? null : body.get("ids"));
            return Result.success(count, "删除成功：" + count + " 条");
        } catch (IllegalArgumentException e) { return Result.error(e.getMessage()); }
    }

    /** 严重程度选项（供前端下拉使用） */
    @GetMapping("/severities")
    public Result<List<Map<String, String>>> severities() {
        List<Map<String, String>> options = new ArrayList<>();
        for (Severity severity : Severity.values()) {
            Map<String, String> option = new LinkedHashMap<>();
            option.put("code", severity.name());
            option.put("label", severity.getLabel());
            options.add(option);
        }
        return Result.success(options, "查询成功");
    }

    /** 已使用的检测对象选项 */
    @GetMapping("/target-types")
    public Result<List<String>> targetTypes() {
        return Result.success(ruleService.listTargetTypes(), "查询成功");
    }

    /**
     * 规则目录（自动生成的交付文档，对标同类项目的 VALIDATION_REQS.md）。
     * format=markdown（默认）返回 RULES.md 文本，format=json 返回结构化目录。
     */
    @GetMapping("/catalog")
    public ResponseEntity<byte[]> catalog(@RequestParam(defaultValue = "markdown") String format) {
        List<ValidationRule> rules = ruleService.search(null, null, null, null, 0, 100).getContent();
        HttpHeaders headers = new HttpHeaders();
        String fmt = format == null ? "markdown" : format.trim().toLowerCase();
        if ("json".equals(fmt)) {
            try {
                byte[] body = objectMapper.writeValueAsString(RuleCatalogRenderer.renderJson(rules))
                        .getBytes(StandardCharsets.UTF_8);
                return ResponseEntity.ok()
                        .contentType(new MediaType("application", "json", StandardCharsets.UTF_8))
                        .body(body);
            } catch (Exception e) {
                return ResponseEntity.ok()
                        .contentType(new MediaType("application", "json", StandardCharsets.UTF_8))
                        .body("{\"total\":0,\"rules\":[]}".getBytes(StandardCharsets.UTF_8));
            }
        }
        byte[] body = RuleCatalogRenderer.renderMarkdown(rules).getBytes(StandardCharsets.UTF_8);
        headers.setContentDispositionFormData("inline", "RULES.md");
        return ResponseEntity.ok()
                .headers(headers)
                .contentType(new MediaType("text", "markdown", StandardCharsets.UTF_8))
                .body(body);
    }

    /** 初始化内置示例规则（幂等，仅补充缺失的规则编号） */
    @PostMapping("/init")
    public Result<Integer> init() {
        return Result.success(ruleService.seedDefaults(), "初始化完成");
    }
}
