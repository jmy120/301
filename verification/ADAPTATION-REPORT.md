# parser Win7 适配与验证记录

日期：2026-11-25。

## 结论

已完成独立 parser 的 Node.js 12.22.12 x64 适配，并于 2026-11-25 在 **Windows 7 Professional SP1 64 位虚拟机中通过验证：27 项通过、0 项失败。** 当前适配版可在本次验证的 Win7 环境中运行。

开发机系统内核为 10.0.26300；源码回归使用 Node.js 24.13.0。目标虚拟机使用本机 E:\Oracle\VirtualBox 下的 VirtualBox 7.0.10，2 CPU、2048 MB 内存、40 GB 动态磁盘。实际交付产物测试使用 Node.js 12.22.12 x64。

## 范围和实现

仅包含解析库、命令行、解析器后端 API、输出 Schema 及脱敏样例。未包含模型校验模块和前端。原工程保留在 `../sysml-parser`，修改均在本适配副本。

运行时固定为 Node.js 12.22.12 x64；依赖随代码打包，构建工具不随运行程序部署。构建目标为 Node 12.22，输出 CommonJS；UUID 使用密码学随机字节实现 RFC 4122 v4。CLI 保持原 ES module 输出，并增加 JSON 输出选项。解析 API 保留原接口路径和默认 3000 端口，监听本机地址。

固定依赖：fast-xml-parser 5.10.1、@nodable/entities 3.0.0、fast-xml-builder 1.3.1、is-unsafe 2.0.0、strnum 2.4.2、anynum 1.0.1、path-expression-matcher 1.6.2、xml-naming 0.3.0。与原工程的解析依赖版本一致，未借此次适配升级 XML 解析器。

## 已完成的检查

- 原 parser 源码回归：88/88 通过，含九大图、内部资源、实际 MagicDraw XML 和 mdzip。
- 交付产物在 Node 12 上的运行时验证：24/24 通过。11 个基准样例覆盖 XML/XMI、两种 mdzip 压缩方式、内部资源、UTF-16 LE/BE 与 Latin-1；其余检查覆盖 UUID、异常输入、中文/空格路径、不同当前目录、批处理启动、JSON/ES module 导出及后端 API。
- 三个业务模型：在 Node 12 中运行编译后的命令行，并与原版源码的结果逐字段比较，全部一致。只排除每次随机生成的模型 UUID，其余字段及语义元素 ID 不排除。
- Win7 目标虚拟机：27/27 通过，包含上述 24 项运行时检查及 3 个业务模型的基准比对。普通用户在 `C:\Users\parserlab\sysml-parser_win7` 下运行，系统未额外安装运行库、Java、Node 或 Guest Additions。系统通过 WMIC 确认为 Microsoft Windows 7 Professional、64-bit、ServicePackMajorVersion=1、Version=6.1.7601。

| 输入 | 元素 | 关系 | 图 | 视图 | 与原版一致 |
|---|---:|---:|---:|---:|---|
| test1.xml | 849 | 246 | 54 | 711 | 是 |
| test2.xml | 18 | 6 | 1 | 20 | 是 |
| architecting-spacecraft（MagicDraw18.5）.mdzip | 4231 | 1777 | 181 | 5881 | 是 |

第三个模型保留原有 4 个悬空引用诊断，与原版一致。业务模型文件不放入便携交付包。

## 验证证据

- `development-runtime-report.json`：开发机 Node 12 的运行时检查结果。
- `win7-runtime-report.json`：Win7 虚拟机通过串口回传的完整验收报告（27/27）。
- `real-model-report.json`：三个业务模型的输入摘要、统计及比对结果。
- `baseline.json`：脱敏样例的输入 SHA-256 和原版输出 SHA-256。
- `../runtime/provenance.json`：Node 运行时来源与完整性摘要。
- `../runtime/NODE-BUILDING.md`：Node.js 12.22.12 官方源码的平台支持说明，列出 Windows 7。
- 便携包的 `SHA256SUMS.txt`：交付文件校验清单。

## 目标系统验证及适用范围

安装介质为用户提供的 `cn_windows_7_ultimate_with_sp1_x64_dvd_u_677408.iso`，选取内部第 3 个 Windows 7 专业版映像（6.1.7601.17514/x64/zh-CN）。镜像 SHA-1 为 `2CE0B2DB34D76ED3F697CE148CB7594432405E23`；本次记录摘要，未联网查询原发行方摘要。安装后 WMIC 确认实际系统为专业版 SP1 x64。

离线测试光盘将便携包及三个本地业务模型复制到用户目录，通过随包 Node 运行；全部语义输出与原版基准一致，仅排除随机模型 UUID。宿主机通过虚拟串口收取报告，测试截图保存在 `../virtualbox/win7-test-passed.png`。虚拟机名为 `SysML-Parser-Win7-SP1-x64`，配置和磁盘保存在本适配目录的 `virtualbox/machines` 中。

测试验证了解析库、命令行和后端 API 的功能兼容性，未覆盖校验模块、前端，也未做大型模型的专项性能压测。部署到其他 Win7 机器后仍可运行随包 `verify-win7.cmd` 确认具体机器的环境。

虚拟机可验证操作系统与运行时兼容性；CPU、磁盘和内存性能应按实际部署资源另行评估。
