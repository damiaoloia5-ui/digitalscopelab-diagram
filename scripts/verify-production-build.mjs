#!/usr/bin/env node
/**
 * 生产构建产物校验（diagram 仓范围，ADR-026 拆分后）：
 * main-web（Diagram Landing）+ diagram-web（编辑器）dist 扫描。
 *
 * 禁止出现：localhost / 127.0.0.1 / digitalscopelab.example / mock-provider 端点 /
 *          devCode 调试入口
 * 必须出现：https://api.digitalscopelab.com（dist/config.js 运行时配置内）
 *
 * 任一违规 → 退出码 1（CI/打包前置门禁）。
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

const WEB_APPS = ['main-web', 'diagram-web']

// devCode 仅约束前端产物：登录页的开发验证码提示经 import.meta.env.DEV 门控，
// 生产构建被 DCE 剔除。
const FORBIDDEN_WEB = [
  { pattern: /https?:\/\/(?:[a-z0-9-]+\.)*localhost(?::\d+)?/i, label: 'localhost URL' },
  { pattern: /https?:\/\/127\.0\.0\.1(?::\d+)?/i, label: '127.0.0.1 URL' },
  { pattern: /digitalscopelab\.example/i, label: 'digitalscopelab.example' },
  { pattern: /mock-provider/i, label: 'mock-provider endpoint' },
  { pattern: /devCode/, label: 'devCode 调试入口' },
]

// ADR-018：生产 API 地址的单一来源是 dist/config.js（运行时配置）
const REQUIRED_CONFIG_FILES = WEB_APPS.map((app) => `apps/${app}/dist/config.js`)
const REQUIRED_API_URL = 'https://api.digitalscopelab.com'

const SCANNABLE = ['.js', '.css', '.html', '.json', '.svg']

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) yield* walk(full)
    else if (SCANNABLE.includes(path.extname(entry))) yield full
  }
}

function fail(messages) {
  console.error(JSON.stringify({ ok: false, violations: messages }, null, 2))
  process.exit(1)
}

function main() {
  const violations = []
  const targets = WEB_APPS.map((app) => `apps/${app}/dist`)

  for (const target of targets) {
    const dir = path.join(ROOT, target)
    if (!existsSync(dir)) {
      violations.push(`缺少构建产物目录：${target}（先执行 pnpm build）`)
      continue
    }
    for (const file of walk(dir)) {
      const text = readFileSync(file, 'utf8')
      for (const rule of FORBIDDEN_WEB) {
        if (rule.pattern.test(text)) {
          violations.push(`${path.relative(ROOT, file)} 含禁止内容：${rule.label}`)
        }
      }
    }
  }

  for (const configFile of REQUIRED_CONFIG_FILES) {
    const full = path.join(ROOT, configFile)
    if (!existsSync(full)) {
      violations.push(`缺少运行时配置 ${configFile}（public/config.js 应随构建进入 dist）`)
      continue
    }
    const text = readFileSync(full, 'utf8')
    if (!text.includes(REQUIRED_API_URL)) {
      violations.push(`${configFile} 未包含生产 API 地址 ${REQUIRED_API_URL}`)
    }
    if (text.includes('SECRET') || text.includes('PEPPER')) {
      violations.push(`${configFile} 疑似包含敏感键（仅允许 PUBLIC 值）`)
    }
  }

  if (violations.length > 0) fail(violations)
  console.log(
    JSON.stringify({ ok: true, scanned: targets, runtimeConfig: REQUIRED_CONFIG_FILES }, null, 2),
  )
}

main()
