// The private gif shelf on a character page. /api is mocked; the routes have their own tests.
import { expect, test, type Page } from '@playwright/test'
import gifenc from 'gifenc' // CommonJS in Node

const GIF = (() => {
  const gif = gifenc.GIFEncoder()
  for (const [i, colour] of [[196, 120, 90], [110, 140, 100]].entries()) gif.writeFrame(new Uint8Array(64 * 64), 64, 64, { palette: [colour, [0, 0, 0]], delay: 200, ...(i ? {} : { repeat: 0 }) })
  gif.finish(); return Buffer.from(gif.bytes())
})()
const gif = (id: string, tags: string[], sourceUrl: string | null = null) => ({ id, tags, sourceUrl, bytes: GIF.length, createdAt: '2026-12-29T00:00:00.000Z' })
const files = (...names: string[]) => names.map(name => ({ name, mimeType: 'image/gif', buffer: GIF }))

async function open(page: Page, gifs: ReturnType<typeof gif>[] = [], failUpload = 0) {
  const uploads: string[] = [], deletes: string[] = []
  let inFlight = 0, overlapped = false
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url()), method = route.request().method(), path = url.pathname
    if (path.endsWith('/file')) return route.fulfill({ contentType: 'image/gif', headers: url.searchParams.has('download') ? { 'content-disposition': 'attachment; filename="gif-a.gif"' } : {}, body: GIF })
    if (path === '/api/characters/c1/gifs' && method === 'POST') {
      overlapped ||= inFlight++ > 0
      uploads.push(route.request().postDataBuffer()!.toString('latin1'))
      const n = uploads.length
      await new Promise(done => setTimeout(done, 50))
      inFlight--
      if (n === failUpload) return route.fulfill({ status: 415, json: { error: 'Use a GIF image' } })
      return route.fulfill({ status: 201, json: gif(`new${n}`, ['soft', 'rain']) })
    }
    if (method === 'DELETE') { deletes.push(path); return route.fulfill({ status: 204 }) }
    let body: unknown = []
    if (path === '/api/auth/session') body = { user: { id: 'u1', name: 'Tester' } }
    else if (path === '/api/characters') body = [{ id: 'c1', name: 'Sable Vane', color: null, state: 'active', notes: null, iconObjectKey: null, portraitObjectKey: null }]
    else if (path === '/api/characters/c1/gifs') body = gifs
    else if (path === '/api/inbox') body = { branches: [], yourTurnCount: 0, overdueDraftCount: 0, dueSoonCount: 0 }
    else if (path === '/api/starters/options') body = { characters: [], partners: [] }
    else if (path === '/api/tumblr-activity/unread-count') body = { count: 0 }
    return route.fulfill({ json: body })
  })
  await page.goto('/#character/c1')
  const shelf = page.getByRole('region', { name: 'Gif shelf' })
  await expect(shelf).toBeVisible()
  return { shelf, uploads, deletes, overlapped: () => overlapped }
}
const two = [gif('a', ['soft', 'rain'], 'https://example.test/hunt'), gif('b', ['angry'])]
const save = 'Save gif, tagged soft, rain'

test('an empty shelf invites the first gifs', async ({ page }) => {
  const { shelf } = await open(page)
  await expect(shelf.getByText('No gifs yet. Add the ones you reach for.')).toBeVisible()
  await expect(shelf.getByRole('button', { name: 'Add gifs' })).toBeVisible()
})

test('three files upload one after another with both tags; a failure names the file and retries', async ({ page }) => {
  const { shelf, uploads, overlapped } = await open(page, [], 2)
  await shelf.getByLabel('Gif files').setInputFiles(files('one.gif', 'two.gif', 'three.gif'))
  await shelf.getByLabel('Tags').fill('soft, rain')
  await shelf.getByRole('button', { name: 'Upload 3 gifs' }).click()
  await expect(shelf.getByRole('alert')).toContainText('two.gif was not added. Use a GIF image')
  await expect(shelf.getByRole('link', { name: save })).toHaveCount(2)
  expect(uploads).toHaveLength(3)
  expect(overlapped()).toBe(false)
  for (const body of uploads) expect(body).toContain('["soft","rain"]')
  await shelf.getByRole('button', { name: 'Try again' }).click()
  await expect(shelf.getByRole('link', { name: save })).toHaveCount(3)
  await expect(shelf.getByRole('alert')).toHaveCount(0)
  expect(uploads[3]).toContain('two.gif')
  expect(uploads[3]).toContain('["soft","rain"]')
})

test('tag chips filter, existing tags are suggested, and save downloads the original', async ({ page }) => {
  const { shelf } = await open(page, two)
  await expect(shelf.getByRole('link', { name: 'Open the source' })).toHaveAttribute('href', 'https://example.test/hunt')
  const chip = shelf.getByRole('button', { name: 'angry', exact: true })
  await expect(chip).toHaveAttribute('aria-pressed', 'false')
  await chip.click()
  await expect(chip).toHaveAttribute('aria-pressed', 'true')
  await expect(shelf.getByRole('link', { name: save })).toHaveCount(0)
  await chip.click()
  const [download] = await Promise.all([page.waitForEvent('download'), shelf.getByRole('link', { name: save }).click()])
  // A browser download skips page.route, so only its address is checked here; the bytes are the route tests'.
  expect(download.url()).toContain('/api/characters/c1/gifs/a/file?download=1')
  await shelf.getByLabel('Gif files').setInputFiles(files('one.gif'))
  await shelf.getByLabel('Tags').fill('rain, ')
  await expect(shelf.locator('datalist option[value="rain, angry"]')).toBeAttached()
  const link = shelf.getByLabel('Source link (optional)')
  await link.fill('tumblr')
  await link.blur()
  await expect(shelf.getByRole('alert')).toHaveText('Start the link with https:// or http://.')
  await link.focus()
  await expect(shelf.getByRole('alert')).toHaveCount(0)
})

test('remove asks first, and an emptied filter offers every gif again', async ({ page }) => {
  const { shelf, deletes } = await open(page, two)
  await shelf.getByRole('button', { name: 'angry', exact: true }).click()
  await shelf.getByRole('button', { name: 'Remove gif, tagged angry' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText("Sable Vane's shelf")
  expect(deletes).toHaveLength(0)
  await dialog.getByRole('button', { name: 'Remove gif', exact: true }).click()
  await expect(shelf.getByText('No gifs tagged angry.')).toBeVisible()
  await expect(shelf.getByRole('heading', { name: 'Gif shelf' })).toBeFocused()
  expect(deletes).toEqual(['/api/characters/c1/gifs/b'])
  await shelf.getByRole('button', { name: 'Show all' }).click()
  await expect(shelf.getByRole('link', { name: save })).toBeVisible()
})

for (const level of ['reduce', 'gentle', 'off'] as const) test(`with ${level} motion, tiles stay still until Play gifs`, async ({ page }) => {
  if (level === 'reduce') await page.emulateMedia({ reducedMotion: 'reduce' })
  else await page.addInitScript(motion => localStorage.setItem('puffin-post.theme', JSON.stringify({ mode: 'light', motion })), level)
  const { shelf } = await open(page, two)
  const image = shelf.getByRole('link', { name: save }).locator('img')
  await shelf.getByRole('link', { name: save }).scrollIntoViewIfNeeded() // tiles decode as they near the screen
  await expect(image).toHaveAttribute('src', /^data:image\/png/)
  await shelf.getByRole('button', { name: 'Play gifs' }).click()
  await expect(image).toHaveAttribute('src', '/api/characters/c1/gifs/a/file')
  await expect(image).toHaveAttribute('loading', 'lazy')
  await shelf.getByRole('button', { name: 'Pause gifs' }).click()
  await expect(image).toHaveAttribute('src', /^data:image\/png/)
})

test('motion turned off in the OS while the page is open stops the gifs', async ({ page }) => {
  const { shelf } = await open(page, two)
  await expect(shelf.getByRole('button', { name: 'Pause gifs' })).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(shelf.getByRole('button', { name: 'Play gifs' })).toBeVisible()
})

test('a too-long tag or hopeless file is named before anything is sent', async ({ page }) => {
  const { shelf, uploads } = await open(page)
  await shelf.getByLabel('Gif files').setInputFiles([...files('one.gif'), { name: 'photo.png', mimeType: 'image/png', buffer: GIF }, { name: 'huge.gif', mimeType: 'image/gif', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) }])
  await expect(shelf.getByRole('alert')).toHaveText([/photo\.png was not added\. Use a GIF image/, /huge\.gif was not added\. GIFs can be up to 10 MB/])
  await expect(shelf.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await shelf.getByRole('button', { name: 'Dismiss' }).first().click()
  await shelf.getByRole('button', { name: 'Dismiss' }).click()
  await expect(shelf.getByRole('alert')).toHaveCount(0)
  await expect(shelf.getByLabel('Source link (optional)')).toHaveAttribute('maxlength', '2000')
  const tags = shelf.getByLabel('Tags'), long = 'a'.repeat(41)
  await tags.fill(long)
  await shelf.getByRole('button', { name: 'Upload 1 gif' }).click()
  await expect(shelf.getByRole('alert')).toHaveText('Keep each tag to 40 characters or fewer.')
  await expect(tags).toHaveValue(long)
  await tags.fill(Array.from({ length: 13 }, (_, i) => `t${i}`).join(','))
  await shelf.getByRole('button', { name: 'Upload 1 gif' }).click()
  await expect(shelf.getByRole('alert')).toHaveText('Use up to 12 tags.')
  expect(uploads).toHaveLength(0)
})

test('a second removal leaves the first button disabled', async ({ page }) => {
  const { shelf } = await open(page, two)
  await page.route('**/api/characters/c1/gifs/a', () => {}) // never answers
  for (const name of ['Remove gif, tagged soft, rain', 'Remove gif, tagged angry']) {
    await shelf.getByRole('button', { name }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove gif', exact: true }).click()
  }
  await expect(shelf.getByRole('button', { name: 'Remove gif, tagged angry' })).toHaveCount(0)
  await expect(shelf.getByRole('button', { name: 'Remove gif, tagged soft, rain' })).toBeDisabled()
})

test('without ImageDecoder a still tile shows its tags until played', async ({ page }) => {
  await page.addInitScript(() => { delete (window as { ImageDecoder?: unknown }).ImageDecoder })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { shelf } = await open(page, two)
  const tile = shelf.getByRole('link', { name: save })
  await expect(tile).toHaveText('soft, rain')
  await expect(tile.locator('img')).toHaveCount(0)
  await shelf.getByRole('button', { name: 'Play gifs' }).click()
  await expect(tile.locator('img')).toBeVisible()
})

test.describe('phone', () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })

  test('a share the browser refused goes through on the next tap without fetching again', async ({ page }) => {
    await page.addInitScript(() => {
      const shared: number[] = []
      Object.assign(window, { shared })
      Object.defineProperty(navigator, 'canShare', { value: () => true })
      Object.defineProperty(navigator, 'share', { value: async ({ files }: { files: File[] }) => { shared.push(files[0].size); if (shared.length === 1) throw new DOMException('too late', 'NotAllowedError') } })
    })
    let fetched = 0
    page.on('request', request => { if (request.resourceType() === 'fetch' && request.url().endsWith('/file')) fetched++ })
    const { shelf } = await open(page, two)
    await shelf.getByRole('link', { name: save }).click()
    await expect(shelf.getByRole('alert')).toHaveText('The gif is ready. Choose it again to share it.')
    await shelf.getByRole('link', { name: save }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { shared: number[] }).shared)).toEqual([GIF.length, GIF.length])
    await expect(shelf.getByRole('alert')).toHaveCount(0)
    expect(fetched).toBe(1)
  })

  test('save opens the share sheet, a cancel is quiet, targets are 44px and nothing scrolls sideways', async ({ page }) => {
    await page.addInitScript(() => {
      const shared: string[] = []
      Object.assign(window, { shared })
      Object.defineProperty(navigator, 'canShare', { value: () => true })
      Object.defineProperty(navigator, 'share', { value: async ({ files }: { files: File[] }) => { shared.push(`${files[0].name} ${files[0].size}`); throw new DOMException('cancelled', 'AbortError') } })
    })
    const { shelf } = await open(page, two)
    await shelf.getByRole('link', { name: save }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { shared: string[] }).shared)).toEqual([`gif-a.gif ${GIF.length}`])
    await expect(shelf.getByRole('alert')).toHaveCount(0)
    for (const control of [shelf.getByRole('button', { name: 'Pause gifs' }), shelf.getByRole('button', { name: 'angry', exact: true }), shelf.getByRole('button', { name: 'Remove gif, tagged angry' }), shelf.getByRole('link', { name: 'Open the source' }), shelf.getByRole('button', { name: 'Add gifs' })])
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    const tops = await Promise.all([shelf.getByRole('link', { name: 'Open the source' }), shelf.getByRole('button', { name: 'Remove gif, tagged soft, rain' })].map(async control => (await control.boundingBox())!.y))
    expect(tops[0]).toBe(tops[1])
    await shelf.getByLabel('Gif files').setInputFiles(files('one.gif'))
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await shelf.screenshot({ path: '.superpowers/shots/B2-shelf-375.png', animations: 'disabled' })
    await page.screenshot({ path: '.superpowers/shots/B2-page-375.png', fullPage: true, animations: 'disabled' })
  })
})

test('the shelf at 1280px', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
  const { shelf } = await open(page, [...two, gif('c', ['soft']), gif('d', [])])
  await expect(shelf.locator('img')).toHaveCount(4)
  const tops = await Promise.all([shelf.getByRole('link', { name: 'Open the source' }), shelf.getByRole('button', { name: 'Remove gif, tagged soft, rain' })].map(async control => (await control.boundingBox())!.y))
  expect(Math.abs(tops[0] - tops[1])).toBeLessThan(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: '.superpowers/shots/B2-page-1280.png', fullPage: true })
  await shelf.screenshot({ path: '.superpowers/shots/B2-shelf-1280.png' })
  await page.close()
})
