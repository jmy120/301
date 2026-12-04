package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.service.RuleService;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * 2026-11-05 规则修订的回归断言：直接跑 {@link RuleService#defaultRules()} 里的种子脚本，
 * 保证"仓库里的脚本"和"被测脚本"是同一份，避免测试自带一份脚本副本后各改各的。
 *
 * <p>覆盖四条：STM-004（图形连线污染入度）、IBD-003（语义 Connector 没有端点）、
 * GEN-002（图只按名字查重）、ACT-006（调用行为动作靠 behavior 显示名字）。</p>
 */
class RuleScriptFixesTest {

    private final RuleScriptEngine engine = new RuleScriptEngine();
    private final List<ValidationRule> rules = new RuleService(null).defaultRules();

    private String script(String code) {
        for (ValidationRule r : rules) {
            if (code.equals(r.getRuleCode())) {
                return r.getScript();
            }
        }
        throw new IllegalStateException("规则不存在: " + code);
    }

    private Object run(String code, Map<String, Object> element, Map<String, Object> context) {
        return engine.execute(script(code), element, context);
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put(String.valueOf(kv[i]), kv[i + 1]);
        }
        return m;
    }

    private static List<Object> list(Object... items) {
        List<Object> l = new ArrayList<>();
        for (Object o : items) {
            l.add(o);
        }
        return l;
    }

    // ================= STM-004 =================

    @Test
    void stm004_ignoresDiagramLinkTransitions() {
        Map<String, Object> state = map(
                "id", "s1", "metaClass", "uml:State", "name", "现役稳定运行", "kind", null);

        Map<String, Object> semanticOut = map(
                "id", "t1", "kind", "uml:Transition", "diagramLink", false,
                "sourceId", "s1", "targetId", "s2");
        // 图形连线是同一批过渡的副本（且端点方向相反），计入后会把"只有出、没有入"的状态粉饰成正常
        Map<String, Object> diagramLinkIn = map(
                "id", "diagram-link:t1", "kind", "Transition", "diagramLink", true,
                "sourceId", "s2", "targetId", "s1");

        assertEquals(false, run("STM-004", state,
                map("relationsByElement", map("s1", list(semanticOut, diagramLinkIn)))));

        Map<String, Object> semanticIn = map(
                "id", "t2", "kind", "uml:Transition", "diagramLink", false,
                "sourceId", "s3", "targetId", "s1");
        assertEquals(true, run("STM-004", state,
                map("relationsByElement", map("s1", list(semanticOut, semanticIn, diagramLinkIn)))));
    }

    @Test
    void stm004_skipsFinalState() {
        Map<String, Object> finalState = map("id", "f1", "metaClass", "uml:FinalState", "name", "结束");
        assertEquals(true, run("STM-004", finalState, map("relationsByElement", map())));
    }

    // ================= IBD-003 =================

    /** 造一条 Connector：两个 ConnectorEnd 子元素，role 指向给定元素 */
    private static Map<String, Object> connectorContext(String endRoleA, String endRoleB,
                                                        String diagramType) {
        Map<String, List<Object>> eIdx = new LinkedHashMap<>();
        eIdx.put("ce1", list(map("id", "ce1", "metaClass", "uml:ConnectorEnd", "role", endRoleA)));
        eIdx.put("ce2", list(map("id", "ce2", "metaClass", "uml:ConnectorEnd", "role", endRoleB)));
        eIdx.put("pa", list(map("id", "pa", "metaClass", "uml:Property", "name", "部件A")));
        eIdx.put("pa2", list(map("id", "pa2", "metaClass", "uml:Property", "name", "可见星数")));
        eIdx.put("pt1", list(map("id", "pt1", "metaClass", "uml:Port", "name", "G-M")));
        eIdx.put("pt2", list(map("id", "pt2", "metaClass", "uml:Port", "name", "M-G")));

        Map<String, Object> link = map(
                "id", "diagram-link:x", "kind", "Connector", "diagramLink", true,
                "sourceId", endRoleA, "targetId", endRoleB, "ownerId", "d1");
        return map(
                "elementsById", eIdx,
                "relations", list(link),
                "diagrams", list(map("id", "d1", "type", diagramType, "name", "中高轨导航星座")));
    }

    private static Map<String, Object> connector() {
        // 语义 Connector 本身没有 sourceId/targetId，端点信息在 childrenIds 指向的 ConnectorEnd 里
        return map("id", "c1", "metaClass", "uml:Connector", "kind", "uml:Connector",
                "childrenIds", list("ce1", "ce2"),
                "sourceId", null, "targetId", null);
    }

    @Test
    void ibd003_usesConnectorEndRoles() {
        // 两端都是端口 → 通过
        assertEquals(true, run("IBD-003", connector(),
                connectorContext("pt1", "pt2", "Internal Block Diagram")));
        // 端口直连部件属性 → 报
        assertEquals(false, run("IBD-003", connector(),
                connectorContext("pt1", "pa", "Internal Block Diagram")));
    }

    @Test
    void ibd003_skipsParametricBinding() {
        // 参数图里的绑定连接（约束参数 → 值属性）是合法建模，不归 IBD-003 管
        assertEquals(true, run("IBD-003", connector(),
                connectorContext("pt1", "pa2", "Parametric Diagram")));
    }

    @Test
    void ibd003_withoutEndInfoIsSkipped() {
        Map<String, Object> bare = map("id", "c2", "metaClass", "uml:Connector",
                "childrenIds", list(), "sourceId", null, "targetId", null);
        assertEquals(true, run("IBD-003", bare, map(
                "elementsById", map(),
                "relations", list(),
                "diagrams", list())));
    }

    // ================= GEN-002 =================

    @Test
    void gen002_diagramKeyIncludesType() {
        Map<String, Object> ibd = map(
                "viewIds", list(), "id", "d1", "type", "Internal Block Diagram", "name", "低轨导航星座", "ownerId", "p1");

        Map<String, Object> sameTypeTwice = new LinkedHashMap<>();
        sameTypeTwice.put("Internal Block Diagram|低轨导航星座", 2);
        assertEquals(false, run("GEN-002", ibd,
                map("diagramTypeNameCount", map("p1", sameTypeTwice))));

        // 内部块图 + 参数图同名：两张图的键不同，各 1 次 → 不报
        Map<String, Object> mixed = new LinkedHashMap<>();
        mixed.put("Internal Block Diagram|低轨导航星座", 1);
        mixed.put("Parametric Diagram|低轨导航星座", 1);
        assertEquals(true, run("GEN-002", ibd,
                map("diagramTypeNameCount", map("p1", mixed))));
    }

    // ================= ACT-006 =================

    @Test
    void act006_acceptsCallBehaviorActionWithNamedBehavior() {
        Map<String, Object> call = map("id", "a1", "metaClass", "uml:CallBehaviorAction",
                "name", null, "behavior", "act1");
        Map<String, Object> ctx = map("elementsById",
                map("act1", list(map("id", "act1", "metaClass", "uml:Activity", "name", "构型状态采集"))));
        assertEquals(true, run("ACT-006", call, ctx));

        Map<String, Object> opaque = map("id", "a2", "metaClass", "uml:OpaqueAction", "name", "  ");
        assertEquals(false, run("ACT-006", opaque, map("elementsById", map())));

        Map<String, Object> unnamedBehavior = map("id", "a3", "metaClass", "uml:CallBehaviorAction",
                "name", null, "behavior", "act2");
        assertEquals(false, run("ACT-006", unnamedBehavior, map("elementsById",
                map("act2", list(map("id", "act2", "metaClass", "uml:Activity", "name", ""))))));
    }
}
