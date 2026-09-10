// INVESTIGATION ONLY — capture/verify the audited working tree without editing product code.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../../..')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trimEnd()
const files = git('ls-files', '-z')
  .split('\0')
  .filter(Boolean)
  .filter((f) => !f.startsWith('docs/diagram-audit/'))
const hashes = Object.fromEntries(
  files.map((f) => [
    f,
    createHash('sha256')
      .update(readFileSync(resolve(root, f)))
      .digest('hex'),
  ]),
)
const result = {
  capturedAt: new Date().toISOString(),
  head: git('rev-parse', 'HEAD'),
  branch: git('branch', '--show-current'),
  status: git('status', '--short', '--branch'),
  indexTree: git('write-tree'),
  remotes: git('remote', '-v'),
  history: git('log', '--oneline', '--decorate', '-20'),
  files: hashes,
}
if (process.argv.includes('--verify')) {
  const before = JSON.parse(readFileSync(resolve(here, 'initial-snapshot.json'), 'utf8'))
  result.changedProductFiles = Object.keys(before.files).filter(
    (f) => hashes[f] !== before.files[f],
  )
  result.indexUnchanged = before.indexTree === result.indexTree
  const protectedTree = (tree) =>
    git('ls-tree', '-r', '-z', tree)
      .split('\0')
      .filter(Boolean)
      .filter((entry) => !entry.split('\t')[1].startsWith('docs/diagram-audit/'))
      .sort()
      .join('\0')
  result.originalIndexEntriesUnchanged =
    protectedTree(before.indexTree) === protectedTree(result.indexTree)
  if (!process.argv.includes('--check-only'))
    writeFileSync(resolve(here, 'final-snapshot.json'), JSON.stringify(result, null, 2) + '\n')
  process.stdout.write(
    JSON.stringify({
      changedProductFiles: result.changedProductFiles,
      indexUnchanged: result.indexUnchanged,
      originalIndexEntriesUnchanged: result.originalIndexEntriesUnchanged,
    }) + '\n',
  )
} else {
  writeFileSync(resolve(here, 'initial-snapshot.json'), JSON.stringify(result, null, 2) + '\n')
  process.stdout.write(
    JSON.stringify({ trackedFiles: files.length, head: result.head, indexTree: result.indexTree }) +
      '\n',
  )
}
