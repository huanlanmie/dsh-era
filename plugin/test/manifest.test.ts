/**
 * Manifest guard: the package stays installable through `dsh plugin add` and mountable as a
 * bundle (the same kind of check dsh-better-sidebar runs on its own manifest).
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

interface Manifest {
  name: string
  engines: { dsh: string }
  exports: Record<string, string | { default?: string }>
  peerDependencies: Record<string, string>
  devDependencies: Record<string, string>
  dsh: { bundle: { patch: string }; client: { platform: string } }
}

const root = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as Manifest
const patchFile = resolve(root, pkg.dsh.bundle.patch)

describe('dsh-era manifest', () => {
  it('declares the bundle patch and the browser half', () => {
    expect(pkg.dsh.client.platform).toBe('web')
    expect(pkg.exports['./cordis.patch.yml']).toBe('./cordis.patch.yml')
    expect(pkg.exports['.'] && typeof pkg.exports['.'] === 'object').toBe(true)
    expect(pkg.exports['./client']).toEqual({ types: './lib/types/client/index.d.ts', default: './lib/client.js' })
  })

  it('pins the DSH runtime range', () => {
    // `<0.4.0-0`, not `<0.4.0`: in semver 0.4.0-alpha.1 is below 0.4.0.
    expect(pkg.engines.dsh).toBe('>=0.3.0-rc.1 <0.4.0-0')
    // The browser half runs on the React the shell shares, which has been 19 since DSH 0.2.3.
    expect(pkg.peerDependencies.react).toBe('^19.3.1')
    expect(pkg.peerDependencies['react-dom']).toBe('^19.3.1')
  })

  it('mounts exactly one row that names this package', () => {
    const patch = readFileSync(patchFile, 'utf8')
    const rows = [...patch.matchAll(/^\s*- id:\s*(\S+)\s*\n\s*name:\s*'([^']+)'/gm)]
    expect(rows.map((row) => [row[1], row[2]])).toEqual([['era', pkg.name]])
    expect(patch).toMatch(/disabled: !!js /)
  })

  it('declares every dsh type dependency as an exact devDependency and as a peer', () => {
    const peers = Object.keys(pkg.peerDependencies).filter((name) => name.startsWith('@deepseek-ai/dsh-'))
    expect(peers.length).toBeGreaterThan(0)
    for (const name of peers) {
      expect(pkg.devDependencies[name]).toBeDefined()
      expect(pkg.devDependencies[name]).toMatch(/^\d+\.\d+\.\d+/)
    }
  })
})
