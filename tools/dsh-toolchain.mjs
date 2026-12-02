#!/usr/bin/env node
/**
 * Run the DSH-bundled pnpm — the toolchain the host itself uses — inside the plugin directory.
 *
 * Building the plugin with the same Node and pnpm as the pinned DSH version keeps the output
 * aligned with what loads it. It also sidesteps machine-specific package-manager setups
 * (for example an nvm installation whose package-manager execution is blocked).
 *
 *   node tools/dsh-toolchain.mjs install            (defaults to the plugin directory)
 *   node tools/dsh-toolchain.mjs run build
 *   node tools/dsh-toolchain.mjs --dir ../some/dir install
 *
 * Locations, each overridable by environment variable:
 *   DSH_RUNTIME_HOME   primary runtime home  (default: <DSH_HOME or ~/.dsh>/dsh-runtimes/dsh-primary-runtime)
 *   DSH_NODE           node executable       (default: <DSH_RUNTIME_HOME>/dependencies/node/bin/node[.exe])
 *   DSH_PNPM           pnpm entry            (default: <DSH_RUNTIME_HOME>/dependencies/pnpm/bin/pnpm.cjs)
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = resolve(fileURLToPath(new URL('.', import.meta.url)))
const args = process.argv.slice(2)

let dir = resolve(here, '..', 'plugin')
if (args[0] === '--dir') {
  const value = args[1]
  if (value === undefined || value.startsWith('-')) {
    console.error('dsh-toolchain: --dir needs a path')
    process.exit(1)
  }
  args.splice(0, 2)
  dir = resolve(value)
}

if (!existsSync(dir)) {
  console.error(`dsh-toolchain: directory not found: ${dir}`)
  process.exit(1)
}

const dshHome = process.env.DSH_HOME ?? join(homedir(), '.dsh')
const runtimeHome = process.env.DSH_RUNTIME_HOME ?? join(dshHome, 'dsh-runtimes', 'dsh-primary-runtime')
const isWindows = process.platform === 'win32'
const node = process.env.DSH_NODE ?? join(runtimeHome, 'dependencies', 'node', 'bin', isWindows ? 'node.exe' : 'node')
const pnpm = process.env.DSH_PNPM ?? join(runtimeHome, 'dependencies', 'pnpm', 'bin', 'pnpm.cjs')

if (!existsSync(node) || !existsSync(pnpm)) {
  console.error(
    `DSH runtime toolchain not found.\n  node: ${node}\n  pnpm: ${pnpm}\n` +
      'Set DSH_RUNTIME_HOME (or DSH_NODE / DSH_PNPM) to the location of the pinned DSH runtime.',
  )
  process.exit(1)
}

const result = spawnSync(node, [pnpm, ...args], {
  cwd: dir,
  stdio: 'inherit',
  env: {
    ...process.env,
    // Make sure the bundled node is the one scripts see, not another installation on PATH.
    PATH: `${join(node, '..')}${delimiter}${process.env.PATH ?? ''}`,
  },
})

// Never fail silently: a tool that prints nothing and builds nothing looks like success.
if (result.error) {
  console.error(`dsh-toolchain: cannot run the bundled node: ${result.error.message}`)
  process.exit(1)
}

process.exit(result.status ?? 1)
