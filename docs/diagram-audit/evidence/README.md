# 调查证据说明

所有本目录脚本为 **INVESTIGATION ONLY**；没有生产修复。脚本需要02所述本地Vite端口、隔离Playwright工具和现有Chromium。除了明确的隔离fixture注入，浏览器输入均为仓内样例，非用户私有数据。

- initial-snapshot.json：初始HEAD、原index tree、238个产品跟踪文件SHA-256、Git状态与历史。保存时已存在审计目录，但35个产品暂存改动在此前已存在。
- final-snapshot.json：交付前源文件与index保护结果；snapshot --verify --check-only可不改证据地再次核对。indexUnchanged仅比较整棵树；文档单独提交后增加了审计文件，这个值可变false，originalIndexEntriesUnchanged必须仍true。
- baseline-*：原有产品命令的原始输出。初次format失败只因两个审计新增文件；不是原产品格式失败。
- regression-results.json / regression-run.txt：9条浏览器断言的红基线，7FAIL/2PASS；retries0。用于ZCode修复后转绿。
- browser-results / export-interaction-results / final-probes：运行时状态、几何、下载与独立SVG检查。browser-results中Landing两locale已按真实storage key重跑；final-probes还验证了实际语言按钮。
- ../benchmarks/results.json：32个规模样本与最小反例。Sequence另4个消息规模样本在export-interaction-results，不把不足40次的小样本称p95。
- exports/：九类型27份SVG/PNG/JSON下载。只证明下载路径，图形错误以04为准。
- sequence-long.txt：隔离D03之后复现长头盒重叠的输入；positions注入不是已实现修复。
- report-validation.json / delivery-checks.json：文档链接/任务字段、审计脚本lint/格式等交付校验。

当前脚本已在navigation前abort非localhost请求。初期export-interaction-results记录的是未加网络阻断前的失败生产auth/capabilities读取；保存该记录说明风险来源。没有执行账户登录、云端图文保存或数据库操作。自动遥测的早期接收状态未被完整记录，不能声称历史请求全部只读。不能把这份历史网络失败与当前脚本策略混为一谈。

重建工具（从Diagram仓根，安装位置在工作区，产品package/lock不改）：

```powershell
npm install --prefix ../../.diagram-audit-tools --no-audit --no-fund --ignore-scripts --package-lock=false @playwright/test@1.63.0
```

Chromium路径通过Playwright配置的AUDIT_CHROMIUM可覆盖；另外四个调查脚本中路径及Vite@fs根路径需按机器调整。正式CI必须用T01迁移后的受控运行器，不能长期依赖这些绝对路径。原报告对应特定dirty工作树，不把审计文件中的历史结果覆盖成修复后结果；新结果放独立revision目录。

日志仅规范换行与行尾空格，JSON作格式化，均未改变语义内容或结果；下载时原字节数保留在结果JSON。artifact-manifest中的SHA-256对应本机交付文件字节，Git检出时若启用换行转换应先统一LF再比较。
