/**
 * No hook may run after an early return. React does not check this at compile time: a component
 * that returns before its last hook works until the two shapes meet, and then the whole slot
 * stops rendering — which, inside the host, is its main area. The panel's own pages did exactly
 * that once (opening "新建实验" from the desk), so the rule is read out of the sources here.
 *
 * It is a reading of the text, not of the program: a hook called at the top level of a function
 * (two spaces in, below a function that starts at the margin) after that function has returned
 * early. Hooks inside a branch are fine and are not counted.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { menuOffset } from '../src/client/hooks.ts'

const client = fileURLToPath(new URL('../src/client/', import.meta.url))

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.tsx$/.test(name) ? [path] : []
  })
}

const FUNCTION_START = /^(?:export )?(?:async )?function (\w+)\(|^(?:export )?const (\w+) = \(.*\) => \{$/
const FUNCTION_END = /^\}$/
/** A hook called at the top level of the function: `useStore(x)` or `const x = useMemo(...)`. */
const HOOK = /^ {2}(?:(?:const|let) \w+ = )?use[A-Z]\w*\(/
/** `return …` or `if (…) return …`, at the top level of the function. */
const EARLY_RETURN = /^ {2}(?:if \(.*\) )?return\b/
/** `if (…) {`, whose block may hold the return on its own line. */
const BRANCH_OPEN = /^ {2}(?:if \(.*\)|else) \{$/
const BRANCH_CLOSE = /^ {2}\}$/
const RETURN_IN_BRANCH = /^ {4}return\b/

function offences(text: string, file: string): string[] {
  const found: string[] = []
  const lines = text.split('\n')
  let fn: string | null = null
  let returned = false
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const start = FUNCTION_START.exec(line)
    if (start?.[1] ?? start?.[2]) {
      fn = (start[1] ?? start[2]) ?? null
      returned = false
      continue
    }
    if (fn === null) continue
    if (FUNCTION_END.test(line)) {
      fn = null
      continue
    }
    if (EARLY_RETURN.test(line)) returned = true
    else if (BRANCH_OPEN.test(line)) {
      // What the branch holds is not the function's top level; only whether it returns early is.
      let ahead = index + 1
      while (ahead < lines.length && !BRANCH_CLOSE.test(lines[ahead] ?? '')) {
        if (RETURN_IN_BRANCH.test(lines[ahead] ?? '')) returned = true
        ahead += 1
      }
    } else if (returned && HOOK.test(line)) found.push(`${file}: \`${line.trim()}\` runs after an early return in ${fn}`)
  }
  return found
}

describe('hooks in the panel', () => {
  it('are never called after an early return', () => {
    const problems = sources(client).flatMap((file) => offences(readFileSync(file, 'utf8'), file.slice(client.length).replaceAll('\\', '/')))
    expect(problems).toEqual([])
  })

  it('are caught by the reading when they are', () => {
    const bad = [
      'function Page({ open }: Props): ReactElement {',
      '  const a = useStore(store)',
      '  if (open) return <Other />',
      '  const b = useNow(true)',
      '  return <div />',
      '}',
    ].join('\n')
    expect(offences(bad, 'bad.tsx')).toEqual(['bad.tsx: `const b = useNow(true)` runs after an early return in Page'])
    const inBranch = [
      'function Page({ open }: Props): ReactElement {',
      '  const a = useStore(store)',
      '  if (open) {',
      '    return <Other />',
      '  }',
      '  if (open) {',
      '    const b = useNow(true)',
      '    return <div>{b}</div>',
      '  }',
      '  return <div />',
      '}',
    ].join('\n')
    // (A hook inside a branch is its own mistake; this reading is only about the early return.)
    expect(offences(inBranch, 'branch.tsx')).toEqual([])
  })

  it('put a row menu under its ⋯, and never past the panel', () => {
    const wide = { left: 1000, right: 2280 }
    // At the far right of a wide row: hung from the right edge of the ⋯, as it always was.
    expect(menuOffset({ left: 2235, right: 2265 }, wide, 246)).toBe(-216)
    // A row of few buttons: the ⋯ sits at the left, and hung from it the menu would reach 33px past the panel.
    expect(menuOffset({ left: 1183, right: 1213 }, wide, 246)).toBe(1012 - 1183)
    // A narrow panel, whose buttons wrap: the ⋯ anywhere on its line, and the menu past neither edge.
    const narrow = { left: 1000, right: 1320 }
    expect(menuOffset({ left: 1183, right: 1213 }, narrow, 246)).toBe(1012 - 1183)
    expect(menuOffset({ left: 1035, right: 1065 }, narrow, 246)).toBe(1012 - 1035)
    expect(menuOffset({ left: 1285, right: 1315 }, narrow, 246)).toBe(1062 - 1285)
  })
})
