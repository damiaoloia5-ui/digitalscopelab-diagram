import type { ParseIssue } from '@digitalscopelab/diagram-core'

/**
 * SQL-MESSAGE-UX-01：解析问题双语格式化。
 * 词典键来自 diagram-core 的 messageKey（sql.* 命名空间），params 走 {token} 插值；
 * 词典缺失时回退 core 的中文兜底文案（不静默丢信息）。
 */

export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    params[key] !== undefined ? String(params[key]) : match,
  )
}

export function sqlIssueText(
  issue: Pick<ParseIssue, 'message' | 'messageKey' | 'params'>,
  issuesDict: Record<string, string>,
): string {
  const key = issue.messageKey.replace(/^sql\./, '')
  const template = issuesDict[key]
  if (template === undefined) return issue.message
  return interpolate(template, issue.params)
}
