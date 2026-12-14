/**
 * Bringing a file of a run back to the user: the bytes of one answer of `files.get`, and a file
 * read as a stream — written where the browser's dialog says, or offered once it is all there.
 */
import { describe, expect, it } from 'vitest'
import { collectStream, fileBytes, offerBlob, saveStream } from '../src/client/filesave.ts'

const streamOf = (...chunks: Array<[string, number] | [string]>): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder()
  const parts = chunks.map(([text, delay]) => ({ bytes: encoder.encode(text), delay: delay ?? 0 }))
  let index = 0
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const part = parts[index]
      index += 1
      if (part === undefined) {
        controller.close()
        return
      }
      // Chunks come one after another in time, as they do over a connection.
      if (part.delay > 0) await new Promise((resolve) => setTimeout(resolve, part.delay))
      controller.enqueue(part.bytes)
    },
  })
}

/** What a browser is asked to do with a file: a link clicked, an address kept for a while. */
function browser() {
  const clicked: Array<{ href: string; download: string }> = []
  const revoked: string[] = []
  let made = 0
  const scope = {
    createElement: (): { href: string; download: string; click: () => void; remove: () => void } => {
      const link = {
        href: '',
        download: '',
        click: (): void => void clicked.push({ href: link.href, download: link.download }),
        remove: (): void => undefined,
      }
      return link
    },
    body: { appendChild: (): void => undefined },
  }
  const urls = { createObjectURL: (): string => `blob:test-${(made += 1)}`, revokeObjectURL: (url: string): void => void revoked.push(url) }
  return { scope, urls, clicked, revoked }
}

describe('the bytes of one answer', () => {
  it('are the text as it was read, or what the base64 held', () => {
    expect(new TextDecoder().decode(fileBytes({ encoding: 'utf-8', content: '周末销量\n' }))).toBe('周末销量\n')
    expect(Array.from(fileBytes({ encoding: 'base64', content: btoa('\u0000\u0001\u00ff') }))).toEqual([0, 1, 255])
  })
})

describe('a file read as a stream', () => {
  it('is held as it arrives, and is the whole file once it is all there', async () => {
    const blob = await collectStream(streamOf(['a,b\n', 2], ['1,2\n', 1], ['3,4\n']))
    expect(await blob.text()).toBe('a,b\n1,2\n3,4\n')
    expect((await collectStream(streamOf())).size).toBe(0)
  })

  it('is offered as one file under its name, and its address outlives the moment of the click', () => {
    const page = browser()
    const delayed: Array<() => void> = []
    const url = offerBlob(new Blob(['abc']), 'report.csv', page.scope as unknown as Pick<Document, 'createElement' | 'body'>, page.urls, (call) => void delayed.push(call))
    expect(url).toBe('blob:test-1')
    expect(page.clicked).toEqual([{ href: 'blob:test-1', download: 'report.csv' }])
    expect(page.revoked).toEqual([]) // not at once: the download has not begun
    expect(delayed).toHaveLength(1)
    delayed[0]?.()
    expect(page.revoked).toEqual(['blob:test-1'])
  })

  it('is written where the browser was asked to put it, as the bytes come', async () => {
    const got: string[] = []
    const into = new WritableStream<Uint8Array>({ write: (chunk) => void got.push(new TextDecoder().decode(chunk)) })
    const fetched: string[] = []
    const saved = await saveStream('report.csv', async () => {
      fetched.push('report.csv')
      return new Response(streamOf(['a\n', 1], ['b\n']))
    }, async (name) => {
      got.push(`where: ${name}`)
      return into
    })
    expect(saved).toBe(true)
    expect(fetched).toEqual(['report.csv'])
    expect(got.join('')).toBe('where: report.csva\nb\n')
  })

  it('is offered once it is all there where no place can be asked for', async () => {
    const offered: Array<[Blob, string]> = []
    const saved = await saveStream('big.bin', async () => new Response(streamOf(['x', 1], ['y'])), null, (blob, name) => void offered.push([blob, name]))
    expect(saved).toBe(true)
    expect(offered.map(([, name]) => name)).toEqual(['big.bin'])
    expect(offered[0] === undefined ? '' : await offered[0][0].text()).toBe('xy')
  })

  it('is not fetched at all when the user changes their mind about where it goes', async () => {
    let fetched = 0
    const saved = await saveStream('report.csv', async () => {
      fetched += 1
      return new Response(streamOf())
    }, async () => null)
    expect(saved).toBe(false)
    expect(fetched).toBe(0)
  })

  it('says so when the answer holds no file', async () => {
    await expect(saveStream('report.csv', async () => new Response(null))).rejects.toThrow('the answer holds no file')
  })
})
