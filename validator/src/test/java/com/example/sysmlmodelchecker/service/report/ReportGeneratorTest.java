package com.example.sysmlmodelchecker.service.report;

import com.example.sysmlmodelchecker.model.TaskStatus;
import com.example.sysmlmodelchecker.model.ValidationTask;
import com.example.sysmlmodelchecker.model.dto.ModelIssue;
import com.example.sysmlmodelchecker.model.dto.ModelStatistics;
import com.example.sysmlmodelchecker.model.dto.ValidationResult;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.assertTrue;

class ReportGeneratorTest {

    private static final ObjectMapper MAPPER = JsonMapper.builder().build();

    @Test
    void docxUsesFixedColumnsForLongIssueContent() throws Exception {
        ModelIssue issue = new ModelIssue();
        issue.setSeverity("ERROR");
        issue.setSource("builtin");
        issue.setCode("GN-N-002");
        issue.setRuleName("同一父级下元素名称不能重复");
        issue.setElementId("_2026x_4680178_1784721193996_317258_2943");
        issue.setMessage("同一父级下存在同名元素，应修改重复元素名称");
        issue.setXpath("/xmi:XMI/uml:Model/packagedElement/packagedElement/packagedElement/ownedAttribute");

        ModelStatistics statistics = new ModelStatistics();
        statistics.setElements(855);
        statistics.setRelations(430);
        statistics.setDiagrams(54);
        statistics.setViews(711);

        ValidationResult result = new ValidationResult();
        result.setModelId("layout-smoke-model");
        result.setIssues(List.of(issue));
        result.setStatistics(statistics);
        result.setRulesExecuted(1967);
        result.setRulesMatched(31);
        result.setDurationMs(87);
        result.setSeverityCounts(Map.of("BLOCKER", 0L, "ERROR", 1L, "WARNING", 0L, "INFO", 0L));

        ValidationTask task = new ValidationTask();
        task.setId(1L);
        task.setTaskName("Word 表格布局检查");
        task.setModelName("设计(1).mdxml");
        task.setModelJson("{}");
        task.setRuleSnapshot("[]");
        task.setStatus(TaskStatus.SUCCESS);
        task.setIssueCount(1);
        task.setDurationMs(87);
        task.setCreateTime(LocalDateTime.of(2026, 10, 12, 12, 0));
        task.setResultJson(MAPPER.writeValueAsString(result));

        byte[] docx = new ReportGenerator(MAPPER).renderDocx(task);
        Files.createDirectories(Path.of("target"));
        Files.write(Path.of("target", "report-layout-smoke.docx"), docx);

        String documentXml = documentXml(docx);
        assertTrue(documentXml.contains("<w:tblLayout w:type=\"fixed\"/>"));
        assertTrue(documentXml.contains("<w:gridCol w:w=\"700\"/>"));
        assertTrue(documentXml.contains("<w:gridCol w:w=\"2838\"/>"));
        assertTrue(documentXml.contains("<w:tcW w:w=\"2200\" w:type=\"dxa\"/>"));
    }

    private String documentXml(byte[] docx) throws Exception {
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(docx), StandardCharsets.UTF_8)) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if ("word/document.xml".equals(entry.getName())) {
                    return new String(zip.readAllBytes(), StandardCharsets.UTF_8);
                }
            }
        }
        throw new IllegalStateException("word/document.xml 不存在");
    }
}
