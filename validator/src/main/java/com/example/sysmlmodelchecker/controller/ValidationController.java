package com.example.sysmlmodelchecker.controller;

import com.example.sysmlmodelchecker.model.Result;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import com.example.sysmlmodelchecker.model.dto.ValidationResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.example.sysmlmodelchecker.service.validation.ModelValidationService;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.HashSet;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 模型校验接口：接收解析模块产出的 JSON（ParsedModel），返回校验结果。
 */
@RestController
@RequestMapping("/api/models")
public class ValidationController {

    private final ModelValidationService validationService;
    private final ObjectMapper objectMapper;

    public ValidationController(ModelValidationService validationService, ObjectMapper objectMapper) {
        this.validationService = validationService;
        this.objectMapper = objectMapper;
    }

    /**
     * 完整校验：内置结构校验 + 规则库中已启用规则校验。
     * 请求体为解析模块输出的完整 JSON（与 ParsedModel 结构一致）。
     */
    @PostMapping("/validate")
    public Result<ValidationResult> validate(@RequestBody JsonNode request,
                                             @RequestParam(required = false) List<String> categories,
                                             @RequestParam(required = false) List<String> ruleCodes) {
        try {
            boolean scoped = request.has("model") && request.has("elementScope");
            JsonNode modelNode = request.has("model") ? request.get("model") : request;
            ParsedModel model = objectMapper.treeToValue(modelNode, ParsedModel.class);
            java.util.Set<String> elementIds = null;
            boolean includeOnly = true;
            if (scoped) {
                JsonNode scope = request.get("elementScope");
                includeOnly = !"exclude".equalsIgnoreCase(scope.path("mode").asString("include"));
                java.util.Set<String> scopedIds = new java.util.HashSet<>();
                JsonNode ids = scope.path("ids");
                if (ids.isArray()) ids.forEach(id -> scopedIds.add(id.asString()));
                elementIds = scopedIds;
            }
            ValidationResult result = ruleCodes != null
                    ? validationService.validateSelectedRules(model, ruleCodes, elementIds)
                    : validationService.validate(model, categories, elementIds, includeOnly);
            return Result.success(result,
                    "校验完成，共发现 " + result.getIssues().size() + " 个问题");
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        } catch (Exception e) {
            return Result.error("校验失败：" + e.getMessage());
        }
    }

    /** 返回当前范围下真正有候选对象的启用规则。 */
    @PostMapping("/validate/options")
    public Result<Map<String, Object>> applicableRules(@RequestBody JsonNode request) {
        try {
            boolean scoped = request.has("model") && request.has("elementScope");
            JsonNode modelNode = request.has("model") ? request.get("model") : request;
            ParsedModel model = objectMapper.treeToValue(modelNode, ParsedModel.class);
            Set<String> elementIds = null;
            if (scoped) {
                Set<String> scopedIds = new HashSet<>();
                JsonNode ids = request.path("elementScope").path("ids");
                if (ids.isArray()) ids.forEach(id -> scopedIds.add(id.asString()));
                elementIds = scopedIds;
            }
            return Result.success(validationService.applicableRules(model, elementIds), "规则加载成功");
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        } catch (Exception e) {
            return Result.error("规则加载失败：" + e.getMessage());
        }
    }

    /**
     * 仅内置结构校验（不依赖数据库规则），用于快速排查解析结果的引用/ID问题。
     */
    @PostMapping("/validate/builtin")
    public Result<ValidationResult> validateBuiltin(@RequestBody ParsedModel model) {
        try {
            ValidationResult result = validationService.validateBuiltin(model);
            return Result.success(result,
                    "结构校验完成，共发现 " + result.getIssues().size() + " 个问题");
        } catch (IllegalArgumentException e) {
            return Result.error(e.getMessage());
        } catch (Exception e) {
            return Result.error("校验失败：" + e.getMessage());
        }
    }
}
