/**
 * Every style the panel asks for is one its stylesheet defines, and nothing in the stylesheet is
 * left over. A misspelled class does not fail to compile: it only leaves an element unstyled, so
 * the two are read against each other here.
 *
 * `styles.name` and `styles['name']` are read out of the sources. The few classes chosen at run
 * time are not written as `styles.x` anywhere, so each is named below with where it is chosen.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const client = fileURLToPath(new URL('../src/client/', import.meta.url))

function sources(dir: string): Array<{ file: string; text: string }> {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.tsx?$/.test(name) ? [{ file: path.slice(client.length).replaceAll('\\', '/'), text: readFileSync(path, 'utf8') }] : []
  })
}

const stylesheet = readFileSync(join(client, 'EraPanel.module.css'), 'utf8')
const defined = new Set([...stylesheet.matchAll(/\.([A-Za-z_][A-Za-z0-9_-]*)/g)].flatMap((match) => (match[1] === undefined ? [] : [match[1]])))

const used = new Map<string, Set<string>>()
for (const { file, text } of sources(client)) {
  for (const match of text.matchAll(/\bstyles(?:\.([A-Za-z_][A-Za-z0-9_]*)|\[\s*'([^']+)'\s*\])/g)) {
    const name = match[1] ?? match[2]
    if (name === undefined) continue
    const where = used.get(name) ?? new Set<string>()
    where.add(file)
    used.set(name, where)
  }
}

/** The classes chosen at run time: where, and the ones there are. */
const RUN_TIME: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['components/DiffView.tsx', ['diff_add', 'diff_del', 'diff_hunk', 'diff_meta', 'diff_ctx']],
  ['components/StateBadge.tsx', ['badgeQuiet', 'badgeWarn', 'badgeBusy', 'badgeOk', 'badgeBad']],
]

describe('the panel styles', () => {
  it('defines every style a component asks for', () => {
    const missing = [...used.keys()].filter((name) => !defined.has(name)).sort()
    expect(missing, `not in EraPanel.module.css (used in: ${missing.map((name) => `${name}: ${[...(used.get(name) ?? [])].join(', ')}`).join('; ')})`).toEqual([])
  })

  it('defines every class chosen at run time', () => {
    const files = new Map(sources(client).map((source) => [source.file, source.text]))
    for (const [file, names] of RUN_TIME) {
      // Guard against the list above going stale: the file still builds a class name itself.
      expect(files.get(file) ?? '', `${file} still chooses classes at run time`).toMatch(/\bstyles\[/)
      expect(names.filter((name) => !defined.has(name)), file).toEqual([])
    }
  })

  it('has no class nothing asks for', () => {
    const runTime = new Set(RUN_TIME.flatMap(([, names]) => names))
    const unused = [...defined].filter((name) => !used.has(name) && !runTime.has(name)).sort()
    expect(unused, `defined but never asked for: ${unused.join(', ')}`).toEqual([])
  })
})
