/**
 * Vitest setupFile：为前端仓测试提供确定性的基础环境。
 * （本仓无服务端/数据库依赖；需要 DOM 的用例在文件内
 * 以 `// @vitest-environment happy-dom` 显式声明。）
 */
process.env.NODE_ENV = 'test'
