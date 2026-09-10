// INVESTIGATION ONLY. Validate this handoff, never alter original product files or baseline evidence.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const reports = readdirSync(root).filter((f) => /^\d\d-.*\.md$/.test(f))
const errors = []
if (reports.length !== 11) errors.push('Expected exactly 11 main reports')
for (const f of reports) {
  const body = readFileSync(resolve(root, f), 'utf8')
  for (const match of body.matchAll(/\]\(([^)]+)\)/g)) {
    const link = match[1]
    if (/^(https?:|#)/.test(link)) continue
    if (!existsSync(resolve(root, link.split('#')[0]))) errors.push(f + ': missing ' + link)
  }
}
const handoff = readFileSync(resolve(root, '09-zcode-handoff.md'), 'utf8')
const tasks = handoff.split(/^## T\d\d /m).slice(1)
if (tasks.length !== 18) errors.push('Expected 18 tasks')
const fields = [
  'TASK ID',
  'Objective',
  'Why',
  'Current behavior',
  'Expected behavior',
  'Root cause',
  'Files',
  'Symbols',
  'Implementation approach',
  'Do NOT change',
  'Tests',
  'Acceptance criteria',
  'Dependencies',
  'Risk',
  'Rollback',
]
for (const [i, body] of tasks.entries())
  for (const f of fields)
    if (!body.includes('**' + f + '**:')) errors.push('T' + (i + 1) + ': missing ' + f)
const regression = JSON.parse(readFileSync(resolve(here, 'regression-results.json'), 'utf8'))
const result = {
  investigationOnly: true,
  reportCount: reports.length,
  taskCount: tasks.length,
  taskFieldCount: fields.length,
  linksValid: errors.length === 0,
  regressionStats: regression.stats,
  errors,
}
writeFileSync(resolve(here, 'report-validation.json'), JSON.stringify(result, null, 2) + '\n')
process.stdout.write(JSON.stringify(result, null, 2) + '\n')
if (errors.length) process.exitCode = 1
