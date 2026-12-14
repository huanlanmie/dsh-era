import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'
import { injectTag } from '../tsdown.config.ts'

it('replaces stale panel CSS on reload without accumulating or rewriting identical styles', () => {
  let writes = 0
  const createElement = () => ({
    dataset: {} as Record<string, string>,
    css: '',
    get textContent() { return this.css },
    set textContent(value: string) { writes++; this.css = value },
  })
  const tags: ReturnType<typeof createElement>[] = []
  const document = {
    createElement,
    head: { appendChild: (tag: ReturnType<typeof createElement>) => tags.push(tag) },
    querySelector: (selector: string) => tags.find(tag => selector === `style[data-plugin-css="${tag.dataset.pluginCss}"]`) ?? null,
  }
  const load = (css: string, id = 'dsh-era') =>
    runInNewContext(injectTag(id, 'src/client/EraPanel.module.css', css), { document })
  load('unrelated', 'other')
  load('old')
  const panel = tags[1]
  load('new')
  load('new')
  expect(tags).toHaveLength(2)
  expect(tags[1]).toBe(panel)
  expect(panel?.textContent).toBe('new')
  expect(tags[0]?.textContent).toBe('unrelated')
  expect(writes).toBe(3)
})
