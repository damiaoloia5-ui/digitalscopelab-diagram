/**
 * DigitalScopeLab Staging 运行时公共配置模板（仅 PUBLIC 值，禁止 Secret）。
 * 用法：替换 <...> 占位符为真实 Staging 域名后，覆盖目标站点的 config.js。
 * 校验（scripts/verify-release-config.mjs）：本文件不得引用生产 API 地址。
 */
window.__DIGITALSCOPE_CONFIG__ = {
  environment: 'staging',
  apiBaseUrl: '<STAGING_API_ORIGIN>',
  siteUrl: '<DIAGRAM_WEB_ORIGIN>',
}
