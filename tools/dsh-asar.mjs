#!/usr/bin/env node
/**
 * Read files inside the DSH desktop app's `app.asar` without extracting it.
 *
 * The desktop app bundles every `@deepseek-ai/dsh-*` package of the installed version inside
 * the archive, so this is the ground truth for "what API does the pinned DSH version ship"
 * (M0 of the plan: the version check table). Re-run it after every DSH upgrade.
 *
 *   node tools/dsh-asar.mjs packages              name@version of every bundled @deepseek-ai package
 *   node tools/dsh-asar.mjs find <regex>          entry paths matching a regex (limited output)
 *   node tools/dsh-asar.mjs ls <dir>              direct children of a directory
 *   node tools/dsh-asar.mjs read <path> [lines]   print a file (optionally only the first N lines)
 *   node tools/dsh-asar.mjs grep <regex> <prefix> search file CONTENTS under a prefix
 *
 * `path` is relative to the archive root, for example
 * `dsh/node_modules/@deepseek-ai/dsh-client-ui-sidebar/README.zh.md`.
 *
 * Environment: DSH_ASAR overrides the archive location (default: the standard install path).
 */
import { openSync, readSync } from 'node:fs'

const ASAR =
  process.env.DSH_ASAR ?? 'E:/development/DeepSeek Harness/resources/app.asar'

function open() {
  const fd = openSync(ASAR, 'r')
  const head = Buffer.alloc(16)
  readSync(fd, head, 0, 16, 0)
  const headerSize = head.readUInt32LE(4)
  const jsonLen = head.readUInt32LE(12)
  const json = Buffer.alloc(jsonLen)
  readSync(fd, json, 0, jsonLen, 16)
  const header = JSON.parse(json.toString('utf8'))
  const base = 8 + headerSize
  const entries = []
  ;(function walk(node, prefix) {
    for (const [name, child] of Object.entries(node.files ?? {})) {
      const path = `${prefix}/${name}`
      if (child.files) walk(child, path)
      else entries.push([path, child])
    }
  })(header, '')
  const text = (entry) => {
    if (entry.unpacked || entry.offset === undefined) {
      throw new Error('entry is stored outside the archive (app.asar.unpacked)')
    }
    const buf = Buffer.alloc(entry.size)
    readSync(fd, buf, 0, entry.size, base + Number(entry.offset))
    return buf.toString('utf8')
  }
  return { entries, text }
}

function usage(code = 1) {
  console.error(
    'usage: dsh-asar.mjs packages | find <regex> | ls <dir> | read <path> [lines] | grep <regex> <prefix>',
  )
  process.exit(code)
}

const [command, ...args] = process.argv.slice(2)
if (!command) usage()

const { entries, text } = open()

switch (command) {
  case 'packages': {
    for (const [path, entry] of entries) {
      const match = path.match(/^\/dsh\/node_modules\/(@deepseek-ai\/[^/]+)\/package\.json$/)
      if (!match || entry.unpacked || entry.offset === undefined) continue
      const pkg = JSON.parse(text(entry))
      console.log(`${pkg.name}@${pkg.version}`)
    }
    break
  }
  case 'find': {
    const regex = new RegExp(args[0] ?? '')
    let shown = 0
    for (const [path] of entries) {
      if (!regex.test(path)) continue
      if (shown++ >= 400) {
        console.log('... (output limited to 400 entries)')
        break
      }
      console.log(path)
    }
    break
  }
  case 'ls': {
    const dir = `/${(args[0] ?? '').replace(/^\/+|\/+$/g, '')}`
    const seen = new Set()
    for (const [path] of entries) {
      if (!path.startsWith(`${dir}/`)) continue
      const rest = path.slice(dir.length + 1)
      const child = rest.includes('/') ? `${rest.split('/')[0]}/` : rest
      seen.add(child)
    }
    for (const child of [...seen].sort()) console.log(child)
    break
  }
  case 'read': {
    const path = `/${(args[0] ?? '').replace(/^\/+/, '')}`
    const entry = entries.find(([candidate]) => candidate === path)?.[1]
    if (!entry) {
      console.error(`no such entry: ${path}`)
      process.exit(2)
    }
    const limit = Number(args[1] ?? Number.POSITIVE_INFINITY)
    console.log(text(entry).split('\n').slice(0, limit).join('\n'))
    break
  }
  case 'grep': {
    const regex = new RegExp(args[0] ?? '')
    const prefix = args.length > 1 ? `/${args[1].replace(/^\/+|\/+$/g, '')}/` : '/'
    let hits = 0
    for (const [path, entry] of entries) {
      if (!path.startsWith(prefix) || entry.unpacked || path.endsWith('.map')) continue
      if (!/\.(m?js|cjs|ts|json|md|ya?ml)$/.test(path)) continue
      for (const line of text(entry).split('\n')) {
        if (!regex.test(line)) continue
        if (hits++ >= 200) {
          console.log('... (output limited to 200 hits)')
          process.exit(0)
        }
        console.log(`${path.slice(1)}: ${line.trim().slice(0, 240)}`)
      }
    }
    break
  }
  default:
    usage()
}
