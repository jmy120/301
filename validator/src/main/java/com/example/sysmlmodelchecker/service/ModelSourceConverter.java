package com.example.sysmlmodelchecker.service;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * 模型源文件预处理：把上传的字节流整理成解析模块能直接读的单文件 XML。
 *
 * <p>做两件事：
 *
 * <ol>
 *   <li><b>编码归一</b>：GB2312 / GBK / GB18030 统一转成 UTF-8（同时改写 XML 声明）。
 *       解析模块只认 UTF-8 / UTF-16 / latin1，遇到国内工具链常见的 GBK 导出会整篇乱码。</li>
 *   <li><b>工程包展开</b>：MagicDraw 的 {@code .mdzip}（以及 {@code .xml.zip}）本身是一个 zip。
 *       按 No Magic 官方开发文档《MagicDraw file format》的定义，
 *       「项目是一组 xmi / text / binary 资源，打包进一个 zip」，
 *       而 {@code .mdxml} 是「把所有 zip 条目组合成一个明文 xmi」。
 *       这里做逆向组合，产出与 {@code .mdxml} 等价的单文件 XML，下游解析模块无需任何改动。</li>
 * </ol>
 *
 * <p>条目归类同样依据官方文档：
 *
 * <ul>
 *   <li>语义模型在 {@code com.nomagic.magicdraw.uml_model.shared_model} 与
 *       {@code com.nomagic.magicdraw.uml_model.model}；在 .mdxml 里它们是内联在根下的
 *       uml model 正文，因此这里也必须内联（解析模块会忽略 filePart 内的语义）。</li>
 *   <li>图形与其他资源「条目名不含任何语义，只是 resource id」（官方原文），
 *       在 .mdxml 里包成 {@code xmi:Extension/filePart}，其 name 与 zip 条目名一一对应。
 *       解析模块正是靠这个 name 把 {@code mdElement} 关联到所属图
 *       （定位链：Diagram &gt; DiagramRepresentationObject &gt; DiagramContentsDescriptor
 *       &gt; BinaryObject &gt; streamContentID），所以条目名必须原样保留。</li>
 * </ul>
 *
 * <p>本类是纯函数式的，不做 IO，便于单测。
 */
public final class ModelSourceConverter {

    /** 官方文档明确列出的语义模型条目。 */
    private static final String SHARED_MODEL_ENTRY = "com.nomagic.magicdraw.uml_model.shared_model";
    private static final String MODEL_ENTRY = "com.nomagic.magicdraw.uml_model.model";

    /** 判断是否为 MagicDraw 工程包的条目名前缀（用于区分「老式压缩 xmi」）。 */
    private static final String MAGICDRAW_ENTRY_PREFIX = "com.nomagic.";

    /** 兜底挑主模型时排除的代理快照条目。 */
    private static final String PROXY_PREFIX = "proxy.";

    /**
     * 解压后总字节上限。既是防御 zip 炸弹，也是防止超大工程包打爆堆内存
     * （默认堆装不下时，不如早点给出可读的提示让用户改用 .mdxml）。
     */
    private static final long MAX_UNCOMPRESSED_BYTES = 512L * 1024 * 1024;

    private static final int MAX_ENTRIES = 5000;

    private static final String XML_DECLARATION = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>";

    private static final String DEFAULT_XMI_ROOT =
            "<xmi:XMI xmlns:xmi=\"http://www.omg.org/spec/XMI/20131001\""
                    + " xmlns:uml=\"http://www.omg.org/spec/UML/20131001\">";

    private static final Pattern XML_DECL = Pattern.compile("<\\?xml[^>]*\\?>");

    private static final Pattern DECL_ENCODING =
            Pattern.compile("encoding\\s*=\\s*[\"']([^\"']+)[\"']", Pattern.CASE_INSENSITIVE);

    private static final Pattern XMI_ROOT = Pattern.compile("<xmi:XMI\\b[^>]*>");

    /** 声明为 GBK 系时的别名。GB18030 是 GBK/GB2312 的超集，用它解码不会更差。 */
    private static final Set<String> GB_FAMILY = Set.of("gb2312", "gbk", "gb18030", "cp936", "ms936", "x-gbk");

    private static final String GB18030 = "GB18030";

    /** 提示里带上文件名，用户能立刻确认是哪一次导入出的问题。 */
    private static String notAProjectMessage(String fileName) {
        return "压缩包「" + fileName + "」里没有找到 MagicDraw 模型内容，无法解析。"
                + "请在 MagicDraw / Cameo 里用 File > Save As 另存为 .mdxml 后再导入。";
    }

    private static final String MSG_TOO_LARGE =
            "工程包解压后体积过大，已超出处理上限。请改用 File > Save As 导出的 .mdxml 文件导入。";

    private ModelSourceConverter() {
    }

    /** 压缩包魔数：「PK」，后两字节区分本地文件头 / 中央目录结束 / 分卷。 */
    private static final byte[][] ZIP_MAGICS = {
            {'P', 'K', 3, 4}, {'P', 'K', 5, 6}, {'P', 'K', 7, 8}
    };

    /**
     * 把上传的原始字节整理成可转发给解析模块的 XML 字节。
     *
     * @param raw      上传的原始字节
     * @param fileName 原始文件名（可为 null，用于辅助判断是否为压缩包）
     * @return 单文件 XML 字节；非压缩包且无需转码时原样返回入参
     */
    public static byte[] toParserPayload(byte[] raw, String fileName) {
        if (raw == null || raw.length == 0) {
            throw new IllegalArgumentException("文件内容为空，无法解析。");
        }
        // 压缩包判定必须排在编码归一之前：zip 是二进制，
        // 一旦按文本转码就会把压缩结构整体破坏掉（表现为读取时报 invalid code lengths set）。
        if (isArchive(raw, fileName)) {
            return expandArchive(raw, fileName);
        }
        return normalizeTextEncoding(raw);
    }

    // ------------------------------------------------------------------
    // 一、编码归一
    // ------------------------------------------------------------------

    /**
     * GBK 系编码转 UTF-8 并改写声明。
     *
     * <p>策略偏保守——只在能确认（或高度确信）不是 UTF-8 时才转码，其余一律原样透传，
     * 避免误伤 UTF-16、latin1 等下游本就能处理的编码。
     */
    static byte[] normalizeTextEncoding(byte[] raw) {
        if (hasByteOrderMark(raw)) {
            // UTF-8 BOM / UTF-16 BOM：下游已能识别，不动
            return raw;
        }

        String declared = declaredEncoding(raw);
        if (declared != null) {
            String lower = declared.toLowerCase(Locale.ROOT);
            if (GB_FAMILY.contains(lower)) {
                return transcodeToUtf8(raw, Charset.forName(GB18030));
            }
            if (lower.contains("utf-8") || lower.contains("utf8")) {
                // 声明写 UTF-8，但「另存为」时声明漏改的情况很常见，
                // 解不开才按 GB18030 兜底（GB18030 与 ASCII 兼容，纯英文内容不受影响）
                return isStrictUtf8(raw) ? raw : transcodeToUtf8(raw, Charset.forName(GB18030));
            }
            // 其它声明（iso-8859-1 等）下游能处理，尊重原样
            return raw;
        }

        // 没有 XML 声明：严格 UTF-8 解不开就按 GB18030 兜底
        return isStrictUtf8(raw) ? raw : transcodeToUtf8(raw, Charset.forName(GB18030));
    }

    private static boolean hasByteOrderMark(byte[] data) {
        if (data.length >= 3 && (data[0] & 0xff) == 0xef && (data[1] & 0xff) == 0xbb && (data[2] & 0xff) == 0xbf) {
            return true;
        }
        return data.length >= 2 && (data[0] & 0xff) == 0xff && (data[1] & 0xff) == 0xfe
                || data.length >= 2 && (data[0] & 0xff) == 0xfe && (data[1] & 0xff) == 0xff;
    }

    /** 只在前 512 字节里找 XML 声明——声明必然在最前面，没必要全文扫描。 */
    private static String declaredEncoding(byte[] raw) {
        int length = Math.min(raw.length, 512);
        String head = new String(raw, 0, length, StandardCharsets.ISO_8859_1);
        Matcher declaration = XML_DECL.matcher(head);
        if (!declaration.find()) {
            return null;
        }
        Matcher encoding = DECL_ENCODING.matcher(declaration.group());
        return encoding.find() ? encoding.group(1) : null;
    }

    private static boolean isStrictUtf8(byte[] data) {
        CharsetDecoder decoder = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT);
        try {
            decoder.decode(ByteBuffer.wrap(data));
            return true;
        } catch (CharacterCodingException e) {
            return false;
        }
    }

    private static byte[] transcodeToUtf8(byte[] raw, Charset source) {
        String text = new String(raw, source);
        String rewritten = XML_DECL.matcher(text)
                .replaceFirst(declaration -> DECL_ENCODING.matcher(declaration.group())
                        .replaceFirst("encoding=\"UTF-8\""));
        return rewritten.getBytes(StandardCharsets.UTF_8);
    }

    // ------------------------------------------------------------------
    // 二、工程包展开
    // ------------------------------------------------------------------

    static boolean isArchive(byte[] data, String fileName) {
        for (byte[] magic : ZIP_MAGICS) {
            if (data.length >= magic.length) {
                boolean hit = true;
                for (int i = 0; i < magic.length; i++) {
                    if (data[i] != magic[i]) {
                        hit = false;
                        break;
                    }
                }
                if (hit) {
                    return true;
                }
            }
        }
        String name = fileName == null ? "" : fileName.toLowerCase(Locale.ROOT);
        return name.endsWith(".mdzip") || name.endsWith(".xml.zip") || name.endsWith(".zip");
    }

    private static byte[] expandArchive(byte[] raw, String fileName) {
        List<ArchiveEntry> entries = readEntries(raw, fileName);

        Map<String, String> documents = new LinkedHashMap<>();
        for (ArchiveEntry entry : entries) {
            String document = asInlineXml(entry.data());
            if (document != null) {
                documents.put(entry.name(), document);
            }
        }
        if (documents.isEmpty()) {
            throw new IllegalArgumentException(notAProjectMessage(fileName));
        }

        boolean magicDrawArchive = entries.stream()
                .anyMatch(entry -> entry.name().startsWith(MAGICDRAW_ENTRY_PREFIX));

        // MagicDraw 3.6–17.0 的 .mdzip 是「压缩过的 xmi」，解压出来就是一个完整 xmi，
        // 既没有 com.nomagic.* 条目，也不存在需要拼装的多个资源。
        if (!magicDrawArchive && documents.size() == 1) {
            return (XML_DECLARATION + "\n" + documents.values().iterator().next())
                    .getBytes(StandardCharsets.UTF_8);
        }

        List<String> mainEntries = pickMainEntries(documents);
        if (mainEntries.isEmpty()) {
            throw new IllegalArgumentException(notAProjectMessage(fileName));
        }

        return assemble(documents, mainEntries);
    }

    /** 语义模型条目：先认官方条目名，认不出再按内容兜底挑最大的一个。 */
    private static List<String> pickMainEntries(Map<String, String> documents) {
        List<String> picked = new ArrayList<>();
        for (String candidate : List.of(SHARED_MODEL_ENTRY, MODEL_ENTRY)) {
            if (documents.containsKey(candidate)) {
                picked.add(candidate);
            }
        }
        if (!picked.isEmpty()) {
            return picked;
        }
        return documents.entrySet().stream()
                .filter(entry -> !entry.getKey().startsWith(PROXY_PREFIX))
                .filter(entry -> entry.getValue().contains("<uml:Model"))
                .max(Comparator.comparingInt(entry -> entry.getValue().length()))
                .map(entry -> List.of(entry.getKey()))
                .orElse(List.of());
    }

    private static byte[] assemble(Map<String, String> documents, List<String> mainEntries) {
        StringBuilder xml = new StringBuilder(estimateSize(documents));
        xml.append(XML_DECLARATION).append('\n');

        // 内联语义模型：沿用主模型的根标签，保留它声明的全部命名空间前缀
        XmiDocument primary = XmiDocument.of(documents.get(mainEntries.get(0)));
        xml.append(primary.rootTag());
        for (String name : mainEntries) {
            xml.append(XmiDocument.of(documents.get(name)).body());
        }

        // 其余资源包成 filePart：条目名必须原样保留，解析模块靠它关联图元
        xml.append("<xmi:Extension extender=\"MagicDraw\">");
        for (Map.Entry<String, String> document : documents.entrySet()) {
            if (mainEntries.contains(document.getKey())) {
                continue;
            }
            xml.append("<filePart name=\"").append(escapeAttribute(document.getKey()))
                    .append("\" type=\"XML\">")
                    .append(document.getValue())
                    .append("</filePart>");
        }
        xml.append("</xmi:Extension>");
        xml.append("</xmi:XMI>");

        return xml.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static int estimateSize(Map<String, String> documents) {
        long total = documents.values().stream().mapToLong(String::length).sum() + 512L;
        return (int) Math.min(total, Integer.MAX_VALUE - 8);
    }

    private record ArchiveEntry(String name, byte[] data) {
    }

    /** 一个 {@code <xmi:XMI>} 文档的根标签与正文。 */
    private record XmiDocument(String rootTag, String body) {

        static XmiDocument of(String document) {
            Matcher root = XMI_ROOT.matcher(document);
            if (!root.find()) {
                return new XmiDocument(DEFAULT_XMI_ROOT, document);
            }
            int closing = document.lastIndexOf("</xmi:XMI>");
            String body = closing > root.end() ? document.substring(root.end(), closing) : document.substring(root.end());
            return new XmiDocument(root.group(), body);
        }
    }

    /**
     * 条目内容转成可内联的 XML 片段。
     *
     * <p>必须剥掉内层 XML 声明——直接拼进外层文档会成为非法 XML
     * （.mdxml 的做法是把它转义后塞进 filePart 的 header 属性，解析模块只读 name，丢掉即可）。
     *
     * @return 可内联的 XML；二进制资源（图片等）返回 null
     */
    private static String asInlineXml(byte[] data) {
        String text = new String(data, StandardCharsets.UTF_8).trim();
        if (text.isEmpty() || text.charAt(0) != '<') {
            return null;
        }
        if (text.startsWith("<?xml")) {
            int end = text.indexOf("?>");
            if (end >= 0) {
                text = text.substring(end + 2).trim();
            }
        }
        return text.isEmpty() ? null : text;
    }

    private static String escapeAttribute(String value) {
        StringBuilder escaped = new StringBuilder(value.length() + 8);
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '&' -> escaped.append("&amp;");
                case '<' -> escaped.append("&lt;");
                case '>' -> escaped.append("&gt;");
                case '"' -> escaped.append("&quot;");
                default -> escaped.append(c);
            }
        }
        return escaped.toString();
    }

    private static List<ArchiveEntry> readEntries(byte[] raw, String fileName) {
        List<ArchiveEntry> entries = new ArrayList<>();
        long total = 0;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(raw), StandardCharsets.UTF_8)) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if (entry.isDirectory()) {
                    continue;
                }
                if (entries.size() >= MAX_ENTRIES) {
                    throw new IllegalArgumentException(MSG_TOO_LARGE);
                }
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[64 * 1024];
                int read;
                while ((read = zip.read(chunk)) > 0) {
                    total += read;
                    if (total > MAX_UNCOMPRESSED_BYTES) {
                        throw new IllegalArgumentException(MSG_TOO_LARGE);
                    }
                    buffer.write(chunk, 0, read);
                }
                entries.add(new ArchiveEntry(entry.getName(), buffer.toByteArray()));
            }
        } catch (IOException e) {
            throw new IllegalArgumentException("读取工程包失败（" + fileName + "）：" + e.getMessage()
                    + "。如果这不是 MagicDraw 工程包，请改用 File > Save As 导出的 .mdxml 文件。");
        }
        if (entries.isEmpty()) {
            throw new IllegalArgumentException("压缩包「" + fileName + "」读不出任何条目，可能已损坏或不是有效的 zip 文件。"
                    + "如果这是 MagicDraw 工程包，请确认它在传输过程中没有被截断。");
        }
        return entries;
    }
}
