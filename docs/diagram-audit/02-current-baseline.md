# 02 本地验证基线

## 版本与环境

- Windows / PowerShell；Node24.16.0、npm11.13.0；系统 pnpm11.19.0 与仓要求不一致，使用 `npx --yes pnpm@11.25.0` 执行基线。
- `install --frozen-lockfile` 成功，九个 workspace 项目；lockfile 与原文件校验未变化。
- 初次 npm cache 在 C 盘出现 EPERM；修复为仓内忽略目录 `tmp/audit-npm-cache`，store 为 `tmp/audit-pnpm-store` 后成功，没有降低检查。
- 仓内缺少正式 Playwright runner；工作区隔离安装 `@playwright/test@1.63.0`。复用已有 Chromium 可执行文件，实测浏览器 `151.0.7922.10`。没有把测试依赖写进产品 package.json。
- 本地 Vite：Landing `127.0.0.1:5173`，Editor `127.0.0.1:5174/editor/`；真实无头浏览器、1366×768；ER/Sequence/功能结构另查1920×1080与390×844；Landing另查390px。

## 实际命令结果

所有命令在 Diagram 仓根执行；日志在 evidence，`baseline-results.json` 为初次批处理原记录。

| 检查                                | 实际结果                             | 证据 / 限制                                                                                                                |
| ----------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| install --frozen-lockfile           | PASS                                 | [install](evidence/install.txt)                                                                                            |
| lint                                | PASS，32.70s                         | [lint](evidence/baseline-lint.txt)                                                                                         |
| typecheck                           | PASS，11.93s                         | [typecheck](evidence/baseline-typecheck.txt)                                                                               |
| test                                | PASS，22文件 / 228 tests，命令18.71s | [test](evidence/baseline-test.txt)；不等于浏览器正确                                                                       |
| build                               | PASS，20.55s，两应用                 | [build](evidence/baseline-build.txt)；未发布构建产物                                                                       |
| verify:production-build             | PASS，2.44s                          | [build verifier](evidence/baseline-verify-production-build.txt)；不是生产探测                                              |
| verify:release-config               | PASS                                 | [config verifier](evidence/baseline-verify-release-config.txt)；只证明当前脚本约束                                         |
| format:check 初次                   | FAIL                                 | 仅本轮新增 snapshot.mjs / baseline-results.json 未格式化；[日志](evidence/baseline-format-check.txt)，不能登记为原产品债务 |
| 调查回归                            | **7 FAIL / 2 PASS**，约19s           | [实际断言](evidence/regressions.spec.mjs)、[结果](evidence/regression-results.json)、[日志](evidence/regression-run.txt)   |
| 现有正式 integration / E2E / visual | NOT PRESENT（Diagram）               | 项目未提供对应命令，因此未执行正式套件；本轮补的是调查测试                                                                 |
| 云端 API/DB integration             | NOT RUN                              | 未启动本地 API/DB；生产冻结；不得写成 PASS                                                                                 |
| 契约镜像                            | PASS，5组79文件                      | 根 scripts/check-contracts-sync.mjs；不代表跨服务运行通过                                                                  |

最终文档/脚本格式与 lint 校验单独记录在 `evidence/delivery-checks.json`，不会改写初次失败日志。调查回归中的失败应保持可复现，不允许通过放宽断言“修绿”。

## 浏览器证据索引

- [browser-results.json](evidence/browser-results.json)：九图桌面、三个图额外两个尺寸、toolbar事件、ER undo、双语 Landing；[脚本](evidence/browser-audit.mjs)。
- [export-interaction-results.json](evidence/export-interaction-results.json)：27下载、再导入、方向/缩放/平移/fit、英文新增节点、404遗留元信息；[脚本](evidence/export-interaction-audit.mjs)。
- [final-probes.json](evidence/final-probes.json)：Chen LR/TB 相同、Chen拖动探测、稳定类图 bounds、独立 SVG 字体、真实英文按钮切换。
- [benchmarks/results.json](benchmarks/results.json)：32组规模测量和最小几何反例；[geometry-benchmark.mjs](evidence/geometry-benchmark.mjs)。
- [screenshots](screenshots/)：所有九图、Chen、长名称时序、架构压力及多尺寸、两语言首页。截图用于复现与人工检查，没有既有 approved golden，不称为“视觉回归通过”。

初次 Landing 英文探测误用了 apex 的 storage key；已改成真实 `dsl-landing-locale` 并重跑，同时用真实 English 按钮核对。英文 Landing 能切换，不把调查脚本错误计为产品故障。

类图早期下载紧跟 loadSample，第一张 SVG出现 `0 0 96 96`，随后PNG正常。等待布局稳定后 class bounds为 `-36 -36 486 530`。这提示生成中导出竞争窗口；稳定导出不是恒定96，需按 T05 的忙碌状态测试进一步确认。

## 性能样本（200规模，ms）

| 类型                       | parse |   layout（第3次，ER单次） |  route | render等待两帧 | SVG序列化 | 非容器重叠对 |
| -------------------------- | ----: | ------------------------: | -----: | -------------: | --------: | -----------: |
| UML Class                  |   1.2 |                      25.4 |   54.1 |          164.9 |      52.7 |            0 |
| Flowchart                  |   0.3 |                      24.1 |    5.9 |           44.6 |       7.9 |            0 |
| DFD                        |     — |                      24.7 |   25.8 |           81.2 |      30.1 |            0 |
| Architecture               |     — |                      26.0 |    8.3 |           63.4 |      11.6 |      **308** |
| Functional Module          |     — |                      24.4 |   13.8 |           47.1 |      15.1 |            0 |
| Activity                   |     — |                      32.7 |   23.3 |           60.9 |      27.5 |            0 |
| Use Case                   |     — |                      24.0 |   24.5 |           67.2 |      26.5 |            0 |
| ER                         |   1.5 | relational26.6 / Chen42.8 | 未单测 |         未单测 |      17.5 |         未测 |
| Sequence（6参与者200消息） |   0.3 |                      <0.1 |   专用 |            8.8 |       1.4 | 未纳入此指标 |

手绘图无 parser，不用0ms冒充通过。架构200指业务节点200加20容器。Sequence为隔离布局缺陷注入正确 positions 的调查 fixture，不是修复结果。Chen200表产生998个投影元素；该阶段只测布局，未测完整渲染/PNG。

单机、小样本、未CPU降速；每个通用布局3次，无p95推断。首个ELK冷加载布局112.4ms。heapUsed约31–84MB为同context累计且可能GC，不能当每图内存增量或泄漏证据。渲染包含Vue更新+两次rAF，非纯GPU耗时。当前最大观测热点是类图DOM/路由，不能归咎于Parser。正式性能方案见05。

Diagram产物 ELK懒加载块1439.24kB / gzip439.36kB；入口167.98 / gzip62.01kB；png-scale块134.23 / gzip36.96kB。不能将整个懒加载块都当首屏JS；未来记录cold/warm实际网络和长任务。

## 运行调查测试

先在两个独立 PowerShell 终端启动上述两app。包管理器缓存仍可使用本次D盘目录。禁止指向生产服务。

```powershell
# 在 Diagram 仓根；以下均为 INVESTIGATION ONLY
$env:npm_config_cache = Join-Path (Get-Location) 'tmp/audit-npm-cache'
npx --yes pnpm@11.25.0 --filter @digitalscopelab/diagram-web dev --host 127.0.0.1 --strictPort
# 另一终端
npx --yes pnpm@11.25.0 --filter @digitalscopelab/main-web dev --host 127.0.0.1 --strictPort
# 第三终端；runner由工作区隔离工具提供，不是产品现有依赖
node ../../.diagram-audit-tools/node_modules/@playwright/test/cli.js test --config docs/diagram-audit/evidence/playwright.config.mjs
node docs/diagram-audit/evidence/browser-audit.mjs
node docs/diagram-audit/evidence/geometry-benchmark.mjs
node docs/diagram-audit/evidence/export-interaction-audit.mjs
node docs/diagram-audit/evidence/final-probes.mjs
node docs/diagram-audit/evidence/snapshot.mjs --verify
```

换机器时显式设置 AUDIT_CHROMIUM 或更新调查脚本中的可执行路径、Vite @fs 根路径。目标正式测试应移入仓库受控依赖/CI配置，不能依赖这个绝对路径。不要再次运行 snapshot.mjs 无参数覆盖原始基线。
