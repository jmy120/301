# 解析器遗留项续改（2026-11-22）

依据 `WORKLOG.md` 中 2026-11-09 至 2026-11-12 的解析器遗留记录，继续处理归档内部 URI 与资源条目对应、同名 ID 作用域、内部对象加载及明确的引用绑定状态。此次修改范围为解析核心、解析测试、Schema 与接口说明。

## 修改后的行为

给定主模型引用 `libs/a.uml#T`，且归档中 `libs/a.uml`、`libs/b.uml` 和主模型都包含 `T`：现在仅从完整 URI 对应的 `libs/a.uml` 解析目标，不用片段 ID 去绑定主模型或其他库。主模型仍保留本地 `T`，被请求库的对象存放在 `indexes.resourceModels`；调用方通过 `indexes.resourceBindings[].target` 中的 `filePart + collection + id` 查询目标。

多个资源声明同一 URI、filePart 作用域重复，或资源内出现重复 ID 时，返回 `ambiguous`。资源缺失、对象缺失、仅有 XML 定义但没有语义对象、资源解析失败分别保留独立状态，不将“索引中有 ID”视为“解析已完成”。

按资源加载：从主模型实际引用出发，解析被请求资源，继续跟踪其跨资源依赖，缓存已解析资源并对请求去重。未引用的资源仍只保留来源索引。资源模型的元素、关系、图、视图及问题与主模型隔离，不改变原统计口径。`#id` 本地引用仍只在所属模型内处理。

支持精确 filePart 名、显式 URI 别名，以及实际归档中观察到的 MagicDraw `proxy.local__PROJECT…_resource_…$dsnapshot` 编码。共享快照中的 `xsi:type` 可用于元类识别。MDZIP 回退主条目、非固定前缀的 XMI 根以及自闭合模型根也保留附属资源；图形分片名写入 XML 时进行转义。

## 输出与兼容性

继续使用 ParsedModel v1.2.0；在可选 `indexes` 下增加 `resourceBindings` 和 `resourceModels`。已有主数组、关系端点、视图分类及原始引用 URI 的含义保持不变。严格按 Schema 接收数据的消费者需要同步 Schema。新字段和状态的完整定义见 `parsed-model-contract.md`。

示例：`examples/internal-resources.sysml.xml` 与对应 JSON。新增测试覆盖跨库同名 ID、歧义、缺失目标、作用域内重复定义、依赖循环、相对路径、编码 URI、快照别名、xsi:type、本地引用，以及 MDZIP 输入的附属资源保留。

## 尚需真实样本的部分

未提供的磁盘外部库、没有来源信息的裸 ID、未知快照转义和厂商特有 URI 映射不进行推测。资源语义模型仍受当前元类／特征覆盖范围限制，绑定成功不代表其中所有语义特征均完整。尚缺 MagicDraw 2021/2022 的真实导出样本，不将合成兼容用例当作这两个版本的实测通过。

## 验证结果

- `npm test`：88/88 通过，新增 14 项解析回归；`npm run build`、`git diff --check` 通过。
- 8 个真实模型和 1 个脱敏样例的完整输出，加上示例 JSON，均通过 Draft 2020-12 Schema 校验。7 个有历史快照的真实模型，其 elements、relations、diagrams、views、statistics 与 2026-10-31 保存结果逐项一致。
- MagicDraw 18.5 MDZIP 加载 4 个内部资源、6 个 URI 请求成功绑定，主模型仍为 4231 个元素、1777 条关系、181 张图、5881 个视图；未包含的资源仍保留缺失状态。
- 验证所有成功绑定的目标在对应资源作用域及集合中唯一存在。结果保存在 `E:\301\模型\解析器遗留项验证_20261122/summary.json`、`verification.json` 及各模型完整输出中。
