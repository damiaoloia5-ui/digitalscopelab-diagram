# Diagram 触屏 ER 画布修复验收（2026-10-09）

## 问题与修复

触屏窄屏切为纵向 flex 后，外层画布虽声明 64vh，嵌套的 100% 高度仍解析为 0；底部工具栏落到侧栏 footer 区域，实际点击被拦截。移动工具栏同时存在宽度超过视口的问题。

- SqlToErPage.vue：仅在原有 max-width:860px / pointer:coarse 分支加入 flex:none，让画布具有确定高度。
- ErCanvas.vue：同一触屏断点内限制工具栏宽度并换行，按钮自身不压缩、不拆字。
- 未调整 SQL 解析、布局算法、共享包及服务器配置。

## 当前源码验证

- lint：0 错误；LoginDialog.vue 原有 vue/no-v-html 警告 1 项。
- typecheck、build、verify:production-build、verify:release-config、git diff --check：通过。
- 单元测试：34 文件 / 407 测试通过。
- 最终构建预览：Chrome、Edge、Firefox × zh/en × 320/375/390/414/768/1280/1440/1920，共 48/48 通过。宽度 ≤768 模拟触屏，其余为鼠标；高度 900。
- 验证实际 Fit、Reset、放大、Enter 操作；折叠/展开输入与更多面板后再次点击 Fit；所有启用工具按钮通过点击命中检测。画布高度、工具栏边界、页面横向溢出及 pageerror 均通过断言。
- Chrome 390×844 触屏：关系图与 Chen 图 SVG/PNG 共 4 次下载成功；两个 PNG 人工查看确认图形存在。

## 证据与限制

生态根 docs/audits/ecosystem-closure-20261007/diagram-mobile-*.log 保存检查输出；浏览器脚本与断言嵌在矩阵日志中。output/playwright/ 保存截图与导出样例。

Firefox 首次测试失败原因为默认 navigator.language=en-US，测试错误假定初始中文。保留 diagram-mobile-firefox-matrix-initial.log；显式 locale=zh-CN 后重跑全部三个浏览器，产品源码未因测试夹具调整。

这是 SQL→ER 页面受影响路径验收，不是全产品、真实手机或生产验收。外部 API/遥测在矩阵中主动阻断；云存储未验证。原有 390px 鼠标窗口固定侧栏溢出不在本次触屏修复范围。未修改服务器、push 或创建 tag。
