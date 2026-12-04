package com.example.sysmlmodelchecker.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 模型源文件预处理测试：工程包展开与编码归一。
 *
 * <p>夹具是<b>在测试里动态拼出来的最小 mdzip</b>，不依赖 MagicDraw 安装目录，
 * 也不依赖网络与数据库，因此在所内单机环境可稳定复现。
 * 结构与字段名严格对齐 No Magic 官方开发文档《MagicDraw file format》：
 * 语义模型放在 {@code com.nomagic.magicdraw.uml_model.shared_model}，
 * 图形资源是「名字只是 resource id」的独立条目，由 {@code streamContentID} 关联。
 * 真实工程包（数十张图）的端到端验证另行进行。
 */
class ModelSourceConverterTest {

    private static final String XMI_XMLNS =
            "xmlns:xmi=\"http://www.omg.org/spec/XMI/20131001\""
                    + " xmlns:uml=\"http://www.omg.org/spec/UML/20131001\"";

    private static final String SHARED_MODEL = "com.nomagic.magicdraw.uml_model.shared_model";
    private static final String MODEL = "com.nomagic.magicdraw.uml_model.model";
    private static final String SYMBOL_ENTRY = "BINARY-25b429ba-09d5-4fdd-8c55-9a318640a2c2";

    // ------------------------------------------------------------------
    // 一、编码归一
    // ------------------------------------------------------------------

    @Test
    @DisplayName("GB2312 声明的中文模型转成 UTF-8，并改写声明")
    void gb2312IsTranscodedToUtf8() {
        String xml = "<?xml version=\"1.0\" encoding=\"GB2312\"?>\n"
                + "<uml:Model xmlns:uml=\"http://www.omg.org/spec/UML/20131001\" name=\"卫星研制准备\"/>";
        byte[] source = xml.getBytes(Charset.forName("GB18030"));

        String result = new String(ModelSourceConverter.toParserPayload(source, "设计.xml"), StandardCharsets.UTF_8);

        assertTrue(result.contains("卫星研制准备"), "中文必须原样保留");
        assertTrue(result.contains("encoding=\"UTF-8\""), "声明必须改写为 UTF-8");
        assertFalse(result.contains("GB2312"), "旧编码声明不应残留");
    }

    @Test
    @DisplayName("声明写了 UTF-8 但内容实际是 GBK 时，按 GB18030 兜底（另存为漏改声明的常见坑）")
    void declarationSaysUtf8ButBytesAreGbk() {
        String xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<model name=\"发射入轨\"/>";
        byte[] source = xml.getBytes(Charset.forName("GB18030"));

        String result = new String(ModelSourceConverter.toParserPayload(source, "模型.xml"), StandardCharsets.UTF_8);

        assertTrue(result.contains("发射入轨"));
    }

    @Test
    @DisplayName("纯 ASCII 且声明 UTF-8 的内容原样返回，不做无谓转码")
    void plainUtf8IsUntouched() {
        byte[] source = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<model name=\"ok\"/>"
                .getBytes(StandardCharsets.UTF_8);

        assertSame(source, ModelSourceConverter.toParserPayload(source, "a.xml"), "应原样返回同一数组");
    }

    @Test
    @DisplayName("UTF-16 BOM 交给下游处理，不被误转码")
    void utf16BomIsLeftAlone() {
        byte[] source = "<?xml version=\"1.0\"?><model/>".getBytes(StandardCharsets.UTF_16LE);
        byte[] withBom = new byte[source.length + 2];
        withBom[0] = (byte) 0xff;
        withBom[1] = (byte) 0xfe;
        System.arraycopy(source, 0, withBom, 2, source.length);

        assertSame(withBom, ModelSourceConverter.toParserPayload(withBom, "b.xml"));
    }

    // ------------------------------------------------------------------
    // 二、工程包展开
    // ------------------------------------------------------------------

    @Test
    @DisplayName("mdzip 展开成合法的单文件 XMI：语义内联、图形条目不丢")
    void mdzipIsExpandedIntoSingleXmi() throws Exception {
        byte[] archive = archive(minimalArchiveEntries());

        byte[] result = ModelSourceConverter.toParserPayload(archive, "设计(1).mdzip");
        String xml = new String(result, StandardCharsets.UTF_8);

        // 输出必须是良构 XML —— 内层声明没剥干净的话这里就会炸
        assertDoesNotThrow(() -> parse(xml), "展开结果必须是良构 XML");

        assertEquals(1, countOccurrences(xml, "<?xml"), "只应有一个 XML 声明");
        assertTrue(xml.contains("<uml:Model xmi:id=\"m-root\""), "语义模型必须内联在根下");
        assertTrue(xml.contains("name=\"VehicleBlock\""), "语义元素必须保留");

        // 图形条目必须包成 filePart，且条目名一字不改 —— 解析模块靠它关联图元
        assertTrue(xml.contains("<filePart name=\"" + SYMBOL_ENTRY + "\""), "图形条目名必须原样保留");
        assertTrue(xml.contains("mdElement"), "图元内容必须保留");
        assertTrue(xml.contains("streamContentID=\"" + SYMBOL_ENTRY + "\""), "图与图元的关联链必须保留");

        // 语义模型不能落在 filePart 里（filePart 内的语义会被解析模块忽略）
        int filePartAt = xml.indexOf("<filePart");
        assertTrue(xml.indexOf("<uml:Model xmi:id=\"m-root\"") < filePartAt, "语义模型必须在 filePart 之前内联");
    }

    @Test
    @DisplayName("非 XML 条目（工程元数据、图片二进制）被跳过，不会破坏 XML")
    void binaryAndMetadataEntriesAreSkipped() throws Exception {
        Map<String, byte[]> entries = minimalArchiveEntries();
        entries.put("Records.properties", "http://www.nomagic.com/xmi\\nentry=1".getBytes(StandardCharsets.UTF_8));
        entries.put("BINARY-image", new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13});

        String xml = new String(
                ModelSourceConverter.toParserPayload(archive(entries), "x.mdzip"), StandardCharsets.UTF_8);

        assertDoesNotThrow(() -> parse(xml));
        assertFalse(xml.contains("Records.properties"), "非 XML 条目不应出现在结果里");
        assertFalse(xml.contains("BINARY-image"), "二进制条目不应出现在结果里");
    }

    @Test
    @DisplayName("官方条目名认不出时，按内容兜底挑最大的语义文档")
    void fallsBackToContentScan() throws Exception {
        Map<String, byte[]> entries = new LinkedHashMap<>();
        entries.put("some-future-name.model", sharedModelXml().getBytes(StandardCharsets.UTF_8));
        entries.put(SYMBOL_ENTRY, symbolXml().getBytes(StandardCharsets.UTF_8));

        String xml = new String(
                ModelSourceConverter.toParserPayload(archive(entries), "future.mdzip"), StandardCharsets.UTF_8);

        assertDoesNotThrow(() -> parse(xml));
        assertTrue(xml.contains("name=\"VehicleBlock\""), "兜底也要能把语义模型挑出来并内联");
        assertTrue(xml.contains("<filePart name=\"" + SYMBOL_ENTRY + "\""));
    }

    @Test
    @DisplayName("3.6~17.0 的老式「压缩 xmi」包：解压即完整 xmi，直接返回")
    void legacyCompressedXmiIsReturnedAsIs() {
        Map<String, byte[]> entries = new LinkedHashMap<>();
        entries.put("model.xml", sharedModelXml().getBytes(StandardCharsets.UTF_8));

        String xml = new String(
                ModelSourceConverter.toParserPayload(archive(entries), "legacy.mdzip"), StandardCharsets.UTF_8);

        assertTrue(xml.contains("<uml:Model xmi:id=\"m-root\""));
        assertFalse(xml.contains("<filePart"), "老式包不需要 filePart 包装");
        assertDoesNotThrow(() -> parse(xml));
    }

    @Test
    @DisplayName("压缩包里没有模型内容时给出可操作的中文提示，而不是抛底层异常")
    void archiveWithoutModelGivesActionableMessage() {
        Map<String, byte[]> entries = new LinkedHashMap<>();
        entries.put("readme.txt", "not a model".getBytes(StandardCharsets.UTF_8));

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> ModelSourceConverter.toParserPayload(archive(entries), "not-model.mdzip"));

        assertTrue(error.getMessage().contains(".mdxml"), "提示里要告诉用户改用 .mdxml 导出");
    }

    @Test
    @DisplayName("损坏的压缩包给出可读提示")
    void brokenArchiveGivesReadableMessage() {
        byte[] broken = "PK\u0003\u0004 this is not really a zip".getBytes(StandardCharsets.ISO_8859_1);

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> ModelSourceConverter.toParserPayload(broken, "broken.mdzip"));

        assertTrue(error.getMessage().contains("broken.mdzip"));
    }

    @Test
    @DisplayName("空文件被拒绝")
    void emptyFileIsRejected() {
        assertThrows(IllegalArgumentException.class, () -> ModelSourceConverter.toParserPayload(new byte[0], "a.xml"));
    }

    @Test
    @DisplayName("普通 XML 不会被误判成压缩包")
    void plainXmlIsNotTreatedAsArchive() {
        byte[] source = sharedModelXml().getBytes(StandardCharsets.UTF_8);

        assertSame(source, ModelSourceConverter.toParserPayload(source, "设计(1).mdxml"));
    }

    // ------------------------------------------------------------------
    // 夹具与工具
    // ------------------------------------------------------------------

    /** 由 {@link ZipOutputStream} 现场拼出的最小 mdzip，字段结构对齐官方文档。 */
    private static Map<String, byte[]> minimalArchiveEntries() {
        Map<String, byte[]> entries = new LinkedHashMap<>();
        entries.put(SHARED_MODEL, sharedModelXml().getBytes(StandardCharsets.UTF_8));
        entries.put(MODEL, diagramRegistryXml().getBytes(StandardCharsets.UTF_8));
        entries.put(SYMBOL_ENTRY, symbolXml().getBytes(StandardCharsets.UTF_8));
        return entries;
    }

    private static String sharedModelXml() {
        return "<?xml version='1.0' encoding='UTF-8'?>\n"
                + "<xmi:XMI " + XMI_XMLNS + ">\n"
                + "  <uml:Model xmi:id=\"m-root\" name=\"SpaceSystem\">\n"
                + "    <packagedElement xmi:type=\"uml:Class\" xmi:id=\"c-1\" name=\"VehicleBlock\"/>\n"
                + "  </uml:Model>\n"
                + "</xmi:XMI>";
    }

    /** 图形注册表：官方定位链 Diagram > DiagramRepresentationObject > ... > streamContentID。 */
    private static String diagramRegistryXml() {
        return "<?xml version='1.0' encoding='UTF-8'?>\n"
                + "<xmi:XMI " + XMI_XMLNS + ">\n"
                + "  <uml:Model xmi:id=\"m-diagrams\">\n"
                + "    <ownedDiagram xmi:id=\"d-1\" name=\"结构框图\">\n"
                + "      <DiagramRepresentationObject xmi:id=\"dro-1\">\n"
                + "        <diagramContents>\n"
                + "          <binaryObject streamContentID=\"" + SYMBOL_ENTRY + "\"/>\n"
                + "        </diagramContents>\n"
                + "      </DiagramRepresentationObject>\n"
                + "    </ownedDiagram>\n"
                + "  </uml:Model>\n"
                + "</xmi:XMI>";
    }

    private static String symbolXml() {
        return "<?xml version='1.0' encoding='UTF-8'?>\n"
                + "<mdOwnedViews>\n"
                + "  <mdElement elementClass=\"Class\" xmi:id=\"v-1\">\n"
                + "    <geometry>10,20,100,50</geometry>\n"
                + "    <elementID xmi:idref=\"c-1\"/>\n"
                + "  </mdElement>\n"
                + "</mdOwnedViews>";
    }

    private static byte[] archive(Map<String, byte[]> entries) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (ZipOutputStream zip = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
                for (Map.Entry<String, byte[]> entry : entries.entrySet()) {
                    zip.putNextEntry(new ZipEntry(entry.getKey()));
                    zip.write(entry.getValue());
                    zip.closeEntry();
                }
            }
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("构造测试夹具失败", e);
        }
    }

    /** 用 JDK 自带解析器验证良构性——这比字符串断言更能保证下游读得动。 */
    private static void parse(String xml) throws Exception {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
        factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        factory.newDocumentBuilder().parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
    }

    private static int countOccurrences(String text, String needle) {
        int count = 0;
        int at = text.indexOf(needle);
        while (at >= 0) {
            count++;
            at = text.indexOf(needle, at + needle.length());
        }
        return count;
    }
}
