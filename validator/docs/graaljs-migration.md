# GraalJS 规则引擎

## 使用与回退

- 默认引擎是 `graal`，版本为 GraalJS `24.2.1`，要求 Java 17。
- `rule.engine=self` 可显式切回旧引擎；`rule.script.max-statements=100000` 控制每个候选的语句预算。
- 交付配置位于 `packaging/config/application.properties`，开发默认值位于 `ModelValidationService`。
- `true` 通过，`false` 记问题，其他返回值或异常记脚本错误。候选由 `targetType` 决定，这一契约没有变。
- 脚本入口保留 `function main(element, context)`，另外支持以下形式。

## 标准 JS 迁移注意

### 常见脚本形式

```javascript
// CommonJS：无第三方依赖的纯函数可直接使用
module.exports = (element, context) => element.name?.trim().length > 0;

// 命名函数：允许多个辅助函数，优先选择以 element 为首个参数的函数
function check(element) {
  return element.name?.trim().length > 0;
}

// 表达式
element.name?.trim().length > 0

// 顶层 return 小片段
const name = element.name?.trim() ?? "";
return name.length > 0;
```

`exports.check = ...` 也可使用。CommonJS 初始化时提供当前 `element/context`，因此顶层日志可读取它们。`console.log/info/warn/error` 映射到后端日志。

错误会附加原始脚本的行列号。`require()`、npm 包、Node 的 `process/fs`、浏览器 DOM 不在本次范围；使用这些能力的网上脚本仍需改写或接入受限 Node 执行器。

- 可使用 `const`、`let`、箭头函数、对象字面量、`?.`、`??`、数组方法等标准语法。
- 禁止 Java 宿主类、文件、进程、线程与环境变量访问；不要把 Nashorn 的 `Java.type(...)` 带入规则。
- 访问不存在的属性得到 `undefined`。需要同时接受空值与缺失值时用 `value == null`，不要用 `value === null`。
- `null` 和 `undefined` 作为整个规则的返回值都不是布尔值，会生成 `RULE_SCRIPT_ERROR`。
- 语句超限会取消当前 JS 上下文；适配器会重建上下文并继续下一候选。语法错误对应当前规则的全部候选，运行时错误只影响当前候选。
- 这不是标准代码编辑器改造；编辑器的补全、诊断、主题等仍是独立工作。

## 验证命令

在 `validator/` 下运行：

```powershell
$env:JAVA_HOME = 'C:\Users\MECHREVO\.jdks\ms-17.0.18'
.\mvnw.cmd -q -B test
.\mvnw.cmd -q -B dependency:build-classpath '-Dmdep.outputFile=target/graal-test-classpath.txt' '-Dmdep.includeScope=test'
.\mvnw.cmd -q -B -DskipTests test-compile
$cp = 'target\classes;target\test-classes;' + (Get-Content target/graal-test-classpath.txt -Raw).Trim()
& 'D:\huawang-daima\301\packaging\dist\Win7\runtime\jre\bin\java.exe' -cp $cp com.example.sysmlmodelchecker.service.validation.GraalSmokeProbe 'D:\huawang-daima\301\validator'
```

2026-10-29 实测：Win7 交付目录内的精简 JRE 能运行现代 JS、禁止 Java 宿主访问，两个 golden 均逐条一致。小模型 36 条，复杂模型 210 条；复杂模型一次校验约 445 ms，两次合计约 1.07 s。该数字是当前机器的结果，不是 Win7 实机性能承诺。

当前 JRE 没有 JVMCI/libgraal，运行时为解释器模式。仅添加 `-XX:+EnableJVMCI` 不足以开启编译，不要把它当成已解决的性能配置。

## 可选受限 Node 引擎

需要 CommonJS 的离线白名单包时，可设置 `rule.engine=node`。首批包为 `lodash@4.17.21`、`dayjs@1.11.19`，版本锁定且许可证随包交付。默认仍为 `graal`，不会自动切换。

```javascript
const _ = require('lodash');
module.exports = element => _.startCase(element.name) === 'Block';
```

不能加载 Node 内置模块、未白名单包、网络或文件；不支持异步返回。Win7 的 Node 12 不支持 `?.`/`??`。详细配置与边界见 `packaging/rule-runtime/README.md`。
