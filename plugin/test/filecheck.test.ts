/**
 * File paths and the machine they belong to: what the picker may hand back, and what a typed
 * path is worth on the machine the experiment runs on. A path of another machine is the mistake
 * this catches before anything is sent.
 */
import { describe, expect, it } from 'vitest'
import type { FsEntry, FsListing } from '../src/wire.ts'
import { canChoose, checkFiles, chosenFile, fileProblemText, splitPath, type FileCheck } from '../src/client/filecheck.ts'
import type { Translate } from '../src/client/locales.ts'

const file = (path: string): FsEntry => ({ name: path.split('/').at(-1) ?? path, path, kind: 'file', size: 12 })
const folder = (path: string): FsEntry => ({ name: path.split('/').at(-1) ?? path, path, kind: 'dir' })
const listing = (path: string, entries: FsEntry[], truncated = false): FsListing => ({ path, parent: '/', home: '/home/cx', entries, truncated })

/** A machine with a few folders on it; each call to look at one is counted. `~` is the home folder there. */
function machine(folders: Record<string, FsListing | Error>) {
  const asked: string[] = []
  const list = async (path: string): Promise<FsListing> => {
    const resolved = path.replace(/^~(?=\/|$)/, '/home/cx')
    asked.push(resolved)
    // A folder is found the way its machine would find it: on a Windows drive, whatever the case.
    const drive = /^[A-Za-z]:/.test(resolved)
    const found = drive ? (Object.entries(folders).find(([key]) => key.toLowerCase() === resolved.toLowerCase())?.[1] as FsListing | Error | undefined) : folders[resolved]
    if (found instanceof Error) throw found
    if (found === undefined) throw new Error(`no such folder: ${resolved}`)
    return found
  }
  return { list, asked }
}

const t: Translate = (key, params) => `${key}(${Object.values(params ?? {}).join(',')})`

describe('what the picker may hand back', () => {
  it('is a file in file mode and a folder in folder mode, never the other', () => {
    expect(canChoose('file', file('/a.csv'))).toBe(true)
    expect(canChoose('file', folder('/a'))).toBe(false)
    expect(canChoose('dir', folder('/a'))).toBe(true)
    expect(canChoose('dir', file('/a.csv'))).toBe(false)
  })

  it('confirms a listed file only, so a folder is never handed back as one', () => {
    const listed = listing('/data', [file('/data/a.csv'), folder('/data/out')])
    expect(chosenFile(listed, '/data/a.csv')?.path).toBe('/data/a.csv')
    expect(chosenFile(listed, '/data/out')).toBeNull()
    expect(chosenFile(listed, '/data/gone.csv')).toBeNull()
    expect(chosenFile(null, '/data/a.csv')).toBeNull()
    expect(chosenFile(listed, null)).toBeNull()
  })
})

describe('a typed file path on the machine it must be on', () => {
  it('is split into its folder and its name the way either system writes it', () => {
    expect(splitPath('/data/train.csv')).toEqual({ parent: '/data', name: 'train.csv' })
    expect(splitPath('~/data/train.csv')).toEqual({ parent: '~/data', name: 'train.csv' })
    expect(splitPath('D:\\work\\train.csv')).toEqual({ parent: 'D:\\work', name: 'train.csv' })
    expect(splitPath('D:\\train.csv')).toEqual({ parent: 'D:\\', name: 'train.csv' })
    // A root or a bare name: there is no folder to ask about.
    expect(splitPath('/train.csv')).toBeNull()
    expect(splitPath('train.csv')).toBeNull()
    expect(splitPath('/data/')).toBeNull()
  })

  it('is fine when the machine has it, however the machine spells its folder', async () => {
    const gpu = machine({
      '/data': listing('/data', [file('/data/train.csv'), folder('/data/raw')]),
      '/home/cx/data': listing('/home/cx/data', [file('/home/cx/data/train.csv')]),
    })
    const inputs = [{ id: 'data', type: 'file' }, { id: 'config', type: 'file' }]
    expect(await checkFiles(inputs, { data: '/data/train.csv', config: '/data/train.csv' }, gpu.list)).toEqual([
      { id: 'data', value: '/data/train.csv', problem: null, detail: null },
      { id: 'config', value: '/data/train.csv', problem: null, detail: null },
    ])
    // Both were in one folder: the machine was asked about it once.
    expect(gpu.asked).toEqual(['/data'])
    // `~` is the user's home on that machine, not on this one: the machine spells the folder where the file is.
    expect((await checkFiles([{ id: 'data', type: 'file' }], { data: '~/data/train.csv' }, gpu.list))[0]?.problem).toBeNull()
    expect(gpu.asked.at(-1)).toBe('/home/cx/data')
  })

  it('is told apart from a path of another machine', async () => {
    // Typed on Windows for an experiment that runs on Linux: that folder is not there.
    const gpu = machine({ 'D:\\work': new Error('no such folder: D:\\work') })
    const [other] = await checkFiles([{ id: 'data', type: 'file' }], { data: 'D:\\work\\train.csv' }, gpu.list)
    expect(other?.problem).toBe('unreadable')
    expect(fileProblemText(other!, t, 'GPU')).toBe(`filePlaceUnreadable(GPU,no such folder: D:\\work)`)

    const empty = machine({ '/data': listing('/data', [folder('/data/raw')]) })
    const [absent, isFolder] = await checkFiles([{ id: 'a', type: 'file' }, { id: 'b', type: 'file' }], { a: '/data/train.csv', b: '/data/raw' }, empty.list)
    expect(absent?.problem).toBe('missing')
    expect(isFolder?.problem).toBe('not-a-file')
    expect(fileProblemText(absent!, t, 'GPU')).toBe('fileNotOnMachine(GPU)')
    expect(fileProblemText(isFolder!, t, 'GPU')).toBe('fileIsFolder()')
  })

  it('is not called missing on the strength of a listing that was cut short', async () => {
    const many = machine({ '/data': listing('/data', [file('/data/000.csv')], true) })
    const [check] = await checkFiles([{ id: 'data', type: 'file' }], { data: '/data/999.csv' }, many.list)
    expect(check?.problem).toBe('too-many')
    expect(fileProblemText(check!, t, 'GPU')).toBe('fileTooMany(GPU)')
  })

  it('spells case and slashes the way a Windows machine does', async () => {
    const windows = machine({ 'C:\\data': listing('c:\\data', [file('c:\\data\\Train.csv')]) })
    const [check] = await checkFiles([{ id: 'data', type: 'file' }], { data: 'C:\\Data\\train.csv' }, windows.list)
    expect(check?.problem).toBeNull()
    // On a Linux machine the same difference is a different file.
    const linux = machine({ '/data': listing('/data', [file('/data/Train.csv')]) })
    expect((await checkFiles([{ id: 'data', type: 'file' }], { data: '/data/train.csv' }, linux.list))[0]?.problem).toBe('missing')
  })

  it('leaves alone what holds nothing, and what is not a file input', async () => {
    const gpu = machine({})
    expect(await checkFiles([{ id: 'data', type: 'file' }, { id: 'text', type: 'text' }], { data: '', text: '/data/train.csv' }, gpu.list)).toEqual([])
    expect(await checkFiles([{ id: 'data', type: 'file' }], {}, gpu.list)).toEqual([])
    expect(await checkFiles([{ id: 'data', type: 'file' }], { data: 'train.csv' }, gpu.list)).toEqual([{ id: 'data', value: 'train.csv', problem: null, detail: null }])
    expect(gpu.asked).toEqual([])
    const fine: FileCheck = { id: 'data', value: '/data/train.csv', problem: null, detail: null }
    expect(fileProblemText(fine, t, 'GPU')).toBeNull()
  })
})
