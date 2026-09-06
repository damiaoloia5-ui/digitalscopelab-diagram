/**
 * DigitalScopeLab 运行时公共配置（仅 PUBLIC 值，禁止放置任何 Secret）。
 * 部署模型：同一个静态 Artifact + 环境特定本文件覆盖（ADR-018）。
 * - Staging：部署时以 config.staging.js 的内容覆盖本文件（Staging 域名占位符替换后）。
 * - Production：保持本文件内容不变。
 */
window.__DIGITALSCOPE_CONFIG__ = {
  environment: 'production',
  apiBaseUrl: 'https://api.digitalscopelab.com',
  siteUrl: 'https://diagram.digitalscopelab.com',
}
