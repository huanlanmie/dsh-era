/**
 * tsdown build for dsh-era: the host half (lib/index.js, ESM, Node) and the browser half
 * (lib/client.js). Adapted from dsh-better-sidebar's tsdown.config.ts (MIT), which replicates
 * the official DSH client-bundle preset (packages/client/tsdown.client.ts):
 *
 * - the browser bundle is a CJS closure factory registered through
 *   `window.__ModuleLoader__.load({ id, factory: (require) => ... })`,
 * - platform modules resolve through the loader module table at runtime (external);
 *   everything else is inlined,
 * - the purity gate rejects Node builtins and any `@deepseek-ai` value import that is not a
 *   platform module: cross-plugin collaboration goes through cordis services, never value
 *   imports (type-only imports are erased and never reach the gate),
 * - CSS Modules compile to hashed class maps and inject one `<style data-plugin>` tag per file.
 *
 * Types ship from lib/types (tsc -p tsconfig.build.json), not from tsdown.
 *
 * TODO(M0): confirm CLIENT_EXTERNALS against the module table of the pinned DSH version
 * (0.2.2-rc.5) before the first mount.
 */
import { readFile } from 'node:fs/promises'
import { builtinModules, createRequire } from 'node:module'
import { basename, dirname, relative, resolve as resolvePath } from 'node:path'
import type { UserConfig } from 'tsdown'
import { transform } from 'lightningcss'

const require = createRequire(import.meta.url)

/** Keep in sync with package.json "name": the loader composes the bundle id from it. */
const PLUGIN_ID = 'dsh-era'

/** Node builtins must never survive into the browser module-loader factory. */
const NODE_BUILTINS = new Set([...builtinModules, ...builtinModules.map((id) => `node:${id}`)])

/**
 * Module specifiers the web shell shares into its module table at 0.2.2-rc.5 — package-root
 * ids, verified against the official client bundles shipped in the desktop app:
 * `node tools/dsh-asar.mjs read dsh/node_modules/@deepseek-ai/dsh-client-ui-plugin-manager/lib/client.js`.
 * Re-verify after a DSH upgrade (0.2.3 moved to `<package>/client` ids).
 * Other client packages (ui-layout, ui-locale, ui-sidebar...) are NOT in the table: reach them
 * through cordis services (`ctx.layout`, `ctx.locale`, `ctx.slots`), never through imports.
 */
export const CLIENT_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-slots',
]

const CSS_VIRTUAL_PREFIX = '\0dsh-era-css:'
const CSS_VIRTUAL_SUFFIX = '.mjs'

type BuildPlugin = NonNullable<UserConfig['plugins']>

/** Prologue that injects one style tag per stylesheet (idempotent per file). */
function injectTag(pluginId: string, fileId: string, cssText: string): string {
  const tagId = `${pluginId}/${basename(fileId)}`
  return [
    `const css = ${JSON.stringify(cssText)};`,
    `const tagId = ${JSON.stringify(tagId)};`,
    `if (typeof document !== 'undefined' && document.querySelector('style[data-plugin-css=' + JSON.stringify(tagId) + ']') === null) {`,
    `  const tag = document.createElement('style');`,
    `  tag.dataset.plugin = ${JSON.stringify(pluginId)};`,
    `  tag.dataset.pluginCss = tagId;`,
    `  tag.textContent = css;`,
    `  document.head.appendChild(tag);`,
    `}`,
  ].join('\n')
}

/** Reject anything the browser module table cannot load. */
function purityGate(): BuildPlugin {
  return {
    name: 'dsh-era-client-purity',
    resolveId(source: string) {
      if (NODE_BUILTINS.has(source)) {
        throw new Error(
          `client bundle purity: Node builtin "${source}" cannot run in the browser module table`,
        )
      }
      if (source.startsWith('@deepseek-ai/') && !CLIENT_EXTERNALS.includes(source)) {
        throw new Error(
          `client bundle purity: "${source}" is not a platform module (CLIENT_EXTERNALS) — `
          + 'cross-plugin value imports are forbidden; collaborate through cordis services',
        )
      }
      return null
    },
  }
}

/** CSS Modules become hashed class maps; plain css is inlined verbatim. */
function cssPlugin(pluginId: string): BuildPlugin {
  return {
    name: 'dsh-era-css',
    resolveId(source: string, importer: string | undefined) {
      if (!source.endsWith('.css')) return null
      const physicalImporter = importer?.startsWith(CSS_VIRTUAL_PREFIX)
        ? resolvePath(process.cwd(), importer.slice(CSS_VIRTUAL_PREFIX.length, -CSS_VIRTUAL_SUFFIX.length))
        : importer
      const abs = source.startsWith('.')
        ? resolvePath(dirname(physicalImporter ?? import.meta.filename), source)
        : require.resolve(source)
      const rel = relative(process.cwd(), abs).split('\\').join('/')
      return CSS_VIRTUAL_PREFIX + rel + CSS_VIRTUAL_SUFFIX
    },
    async load(virtualId: string) {
      if (!virtualId.startsWith(CSS_VIRTUAL_PREFIX)) return null
      const relId = virtualId.slice(CSS_VIRTUAL_PREFIX.length, -CSS_VIRTUAL_SUFFIX.length)
      const fileId = resolvePath(process.cwd(), relId)
      const source = await readFile(fileId)
      if (fileId.endsWith('.module.css')) {
        const { code, exports: cssExports } = transform({
          filename: relId,
          code: source,
          cssModules: { pattern: '[hash]_[local]' },
          minify: true,
        })
        const entries = Object.entries(cssExports ?? {}).map(
          ([local, exp]) => `${JSON.stringify(local)}: ${JSON.stringify(exp.name)}`,
        )
        return [
          injectTag(pluginId, fileId, code.toString()),
          `export default {${entries.join(', ')}};`,
        ].join('\n')
      }
      return [injectTag(pluginId, fileId, source.toString('utf8')), 'export default "";'].join('\n')
    },
  }
}

function clientBundle(): UserConfig {
  return {
    entry: { client: 'src/client/index.tsx' },
    outDir: 'lib',
    format: 'cjs',
    platform: 'browser',
    dts: false,
    sourcemap: true,
    // clean stays off: the build script removes lib/ before tsc, and a tsdown clean
    // here would wipe the lib/types declarations tsc just emitted.
    clean: false,
    // Platform modules stay external (resolved through the loader module table at runtime);
    // every other dependency is inlined.
    deps: {
      neverBundle: CLIENT_EXTERNALS,
      alwaysBundle: (id: string) => !CLIENT_EXTERNALS.includes(id),
    },
    define: {
      'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV ?? 'production'),
      'import.meta.env.MODE': JSON.stringify(process.env.NODE_ENV ?? 'production'),
      'import.meta.env': JSON.stringify({ MODE: process.env.NODE_ENV ?? 'production' }),
      'import.meta.resolve': 'undefined',
    },
    inputOptions: {
      resolve: {
        conditionNames: ['browser', 'import', 'require', 'default'],
      },
    },
    plugins: [purityGate(), cssPlugin(PLUGIN_ID)],
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PLUGIN_ID)}, factory: (require) => {`,
      footer: 'return module.exports; } });',
      intro: 'var module = { exports: {} }; var exports = module.exports;',
      // The factory's `require` only resolves module-table entries; keep one script.
      codeSplitting: false,
    },
  }
}

const hostBundle: UserConfig = {
  entry: { index: 'src/index.ts' },
  outDir: 'lib',
  format: ['esm'],
  platform: 'node',
  target: 'es2024',
  fixedExtension: false,
  dts: false,
  clean: false,
  // Dependencies and peer dependencies of package.json stay external so the host
  // shares the runtime's own instances (cordis, schemastery, zod).
}

export default [hostBundle, clientBundle()] satisfies UserConfig[]
