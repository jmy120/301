package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.model.dto.ModelIssue;
import com.example.sysmlmodelchecker.model.dto.ModelStatistics;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import com.example.sysmlmodelchecker.model.dto.ValidationResult;
import com.example.sysmlmodelchecker.service.RuleService;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 基线回归测试：把「内置规则 + 冻结模型」的判定结果固化成可复核的清单。
 *
 * <p>做法参考同类项目的两种实践：mbse-lab 用 fixture 做确定性评估（不依赖外部服务即可快速回归），
 * OpenSysML 用 pilot differential（把诊断结果与基线逐条比对）证明改动没有改变结论。</p>
 *
 * <p>与其它测试的区别：本测试<b>不依赖数据库、不依赖网络</b>。规则直接取内置种子
 * （{@link RuleService#defaultRules()}），模型取自 {@code src/test/resources/golden/}，
 * 因此在所内单机环境也能稳定复现，正好补上「基线输入容易丢失」这个风险点。</p>
 *
 * <p>若某次改动确实要改变判定结论（例如修订规则语义），用
 * {@code mvnw test -Dtest=GoldenRegressionTest -Dgolden.record=true} 重新生成基线，
 * 并逐条复核清单差异后再提交——差异本身就是这次改动的评审依据。</p>
 */
class GoldenRegressionTest {

    private static final ObjectMapper MAPPER = JsonMapper.builder().build();
    private static final Path GOLDEN_DIR = Paths.get("src/test/resources/golden");

    /** 用例：夹具模型 → 基线清单 */
    private static final String[][] CASES = {
            {"model-sample.json", "expected-sample.txt"},
            {"model-complex-k3.json", "expected-complex-k3.txt"},
    };

    private final ModelValidationService service = new ModelValidationService(null);
    private final List<ValidationRule> builtinRules = new RuleService(null).defaultRules();

    @Test
    @DisplayName("冻结模型 + 内置规则：判定清单不得漂移")
    void judgementMustNotDrift() throws Exception {
        boolean record = Boolean.getBoolean("golden.record");
        for (String[] c : CASES) {
            ParsedModel model = loadModel(c[0]);
            ValidationResult result = service.validate(model, builtinRules);
            List<String> actual = fingerprint(result);
            Path expectedPath = GOLDEN_DIR.resolve(c[1]);

            if (record) {
                Files.createDirectories(GOLDEN_DIR);
                Files.write(expectedPath, actual, StandardCharsets.UTF_8);
                continue;
            }

            assertTrue(Files.exists(expectedPath),
                    "缺少基线文件 " + expectedPath + "，请用 -Dgolden.record=true 生成");
            List<String> expected = Files.readAllLines(expectedPath, StandardCharsets.UTF_8);
            assertEquals(expected, actual,
                    "【" + c[0] + "】判定结果与基线不一致。"
                            + "若确认是有意变更，用 -Dgolden.record=true 重新生成基线并逐条复核差异。");
        }
    }

    @Test
    @DisplayName("规则脚本不得产生执行错误")
    void ruleScriptsMustNotFail() throws Exception {
        for (String[] c : CASES) {
            ValidationResult result = service.validate(loadModel(c[0]), builtinRules);
            List<String> failures = new ArrayList<>();
            for (ModelIssue issue : result.getIssues()) {
                if (ModelValidationService.CODE_RULE_SCRIPT_ERROR.equals(issue.getCode())) {
                    failures.add(issue.getMessage());
                }
            }
            assertTrue(failures.isEmpty(),
                    "【" + c[0] + "】存在规则脚本执行错误：" + failures);
        }
    }

    // ================= 辅助 =================

    private ParsedModel loadModel(String resourceName) throws Exception {
        try (InputStream in = getClass().getResourceAsStream("/golden/" + resourceName)) {
            if (in == null) {
                throw new IllegalStateException("找不到测试夹具：" + resourceName);
            }
            return MAPPER.readValue(in, ParsedModel.class);
        }
    }

    /**
     * 判定投影：只取判定要点，忽略耗时、顺序与内部字段。
     * 每行一条，便于 diff 时直接看出是哪条判定发生了变化。
     */
    private List<String> fingerprint(ValidationResult result) {
        List<String> lines = new ArrayList<>();
        List<String> issues = new ArrayList<>();
        for (ModelIssue i : result.getIssues()) {
            issues.add(String.join(" | ",
                    nz(i.getCode()), nz(i.getElementId()), nz(i.getReferenceId()),
                    nz(i.getSeverity()), oneLine(i.getMessage())));
        }
        issues.sort(String::compareTo);
        lines.add("issues.total=" + issues.size());
        lines.addAll(issues);
        lines.add("rulesMatched=" + result.getRulesMatched());
        lines.add("rulesExecuted=" + result.getRulesExecuted());
        ModelStatistics st = result.getStatistics();
        lines.add("statistics=" + (st == null ? "-" : st.getElements() + "/" + st.getRelations()
                + "/" + st.getDiagrams() + "/" + st.getViews()
                + "/dangling=" + st.getDanglingReferences() + "/dupId=" + st.getDuplicateIds()));
        return lines;
    }

    private String nz(String s) {
        return s == null ? "" : s;
    }

    private String oneLine(String s) {
        if (s == null) {
            return "";
        }
        return s.replace("\r", " ").replace("\n", " ").trim();
    }
}
