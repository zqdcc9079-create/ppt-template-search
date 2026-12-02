import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const extensionPath = await realpath(resolve(root, process.argv[2] ?? '.output/chrome-mv3'))
const screenshotPath = resolve(root, process.env.PPT_SMOKE_SCREENSHOTS ?? '.qa/live')
const manifest = JSON.parse(await readFile(join(extensionPath, 'manifest.json'), 'utf8'))
const packagedFiles = await readdir(extensionPath, { recursive: true })
assert.equal(manifest.manifest_version, 3)
assert.ok(manifest.version.startsWith('0.2.'), 'Use the current live-search build')
assert.ok(manifest.side_panel?.default_path)
assert.deepEqual(manifest.permissions, ['sidePanel'])
assert.deepEqual(manifest.host_permissions, ['https://www.ypppt.com/*'])
assert.equal(manifest.content_scripts?.length ?? 0, 0)
assert.ok(!packagedFiles.some(file => /catalog\.json$/i.test(file)), 'The package must not ship a resource catalog')

const moduleName = process.env.PPT_SMOKE_PLAYWRIGHT
const { chromium } = moduleName ? await import(pathToFileURL(resolve(moduleName)).href) : await import('playwright')
const profileParent = await realpath(tmpdir())
const profile = await mkdtemp(join(profileParent, 'ppt-live-smoke-'))
const branded = process.env.PPT_SMOKE_BRANDED
const buildName = basename(extensionPath)

const approvedArticle = 'https://www.ypppt.com/article/2021/7379.html'
const externalPattern = /^https?:\/\//
const publisherRequests = []
const navigations = []
const networkRequests = []
const pageErrors = []
let context

function gate() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, release: resolve }
}

const clearFixture = gate()
const staleFixture = gate()
const detailFixture = '<!doctype html><title>受控发布方页面</title><main>导航测试</main>'
const templatePage = (rows = '') => '<!doctype html><title>受控响应</title><ul class="posts">' + rows + '</ul>'
const listItem = (href, title, category) => (
  '<li><a class="p-title" href="' + href + '">' + title + '</a>' +
  '<span class="left"><a href="/moban/lunwen/">' + category + '</a></span></li>'
)

async function mockRemote(route) {
  const request = route.request()
  const url = new URL(request.url())
  if (url.origin !== 'https://www.ypppt.com' || url.pathname !== '/p/search.php') {
    if (request.isNavigationRequest()) navigations.push(url.href)
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: detailFixture })
    return
  }

  const keyword = url.searchParams.get('q')
  publisherRequests.push(url)
  const fulfill = (body, status = 200) => route.fulfill({ contentType: 'text/html; charset=utf-8', body, status })
  if (keyword === '答辩') {
    await fulfill(templatePage(
      listItem('/article/2021/7436.html', '稳重侧边导航论文答辩PPT模板', '论文答辩PPT') +
      listItem('/article/2024/16452.html', '极简蓝色商务计划书PPT模板', '商务PPT模板') +
      listItem('/article/2021/7379.html?tracking=fixtures', '极简<font color="red">留白</font>毕业答辩PPT模板', '论文答辩PPT') +
      listItem('/article/2021/7379.html?tracking=duplicate', '极简留白毕业答辩PPT模板重复项', '论文答辩PPT') +
      listItem('https://outside.invalid/article/2021/9.html', '极简留白毕业答辩PPT模板外站', '论文答辩PPT') +
      listItem('/article/2021/123.html', '极简答辩PPT背景图片模板', '论文答辩PPT')
    ))
    return
  }
  if (keyword === '复盘') {
    await fulfill('<title>测试服务暂不可用</title>', 503)
    return
  }
  if (keyword === '作品集' || keyword === '述职') {
    await (keyword === '作品集' ? clearFixture.promise : staleFixture.promise)
    // Cancellation can close a pending browser request before its controlled response arrives.
    await fulfill(templatePage(listItem('/article/2021/9100.html', keyword + '过期PPT模板', 'PPT模板'))).catch(() => undefined)
    return
  }
  await fulfill(templatePage())
}

async function waitForCondition(predicate, message) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return
    await delay(50)
  }
  assert.fail(message)
}

async function checkWidth(page, width) {
  const actual = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }))
  assert.equal(actual.viewport, width)
  assert.ok(actual.document <= width, 'Document width ' + actual.document + ' exceeds viewport ' + width)
}

async function search(page, value) {
  await page.locator('#query').fill(value)
  await page.getByRole('button', { name: '搜模板', exact: true }).click()
}

function routeQuery(url) {
  return url.searchParams.get('q') ?? url.searchParams.get('wd') ?? url.searchParams.get('word') ?? url.searchParams.get('keywords')
}

function canonicalUrl(value) {
  const url = new URL(value)
  url.searchParams.sort()
  return url.href
}

try {
  await mkdir(screenshotPath, { recursive: true })
  context = await chromium.launchPersistentContext(profile, {
    channel: branded || 'chromium',
    headless: true,
    executablePath: process.env.PPT_SMOKE_CHROMIUM,
    viewport: { width: 420, height: 850 },
    ...(branded ? { ignoreDefaultArgs: ['--disable-extensions'] } : {}),
    args: branded ? ['--enable-unsafe-extension-debugging'] : ['--disable-extensions-except=' + extensionPath, '--load-extension=' + extensionPath],
  })
  context.setDefaultTimeout(8000)
  await context.route(externalPattern, mockRemote)
  const page = context.pages()[0] || await context.newPage()
  let extensionId
  if (branded) {
    const session = await (context.browser()?.newBrowserCDPSession() ?? context.newCDPSession(page))
    const unpacked = await session.send('Extensions.loadUnpacked', { path: extensionPath })
    extensionId = unpacked.id
  } else {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker')
    extensionId = new URL(worker.url()).hostname
  }
  assert.match(extensionId, /^[a-p]{32}$/)
  const panelUrl = new URL(manifest.side_panel.default_path, 'chrome-extension://' + extensionId).href

  page.on('request', request => networkRequests.push(request.url()))
  page.on('pageerror', error => pageErrors.push(error.message))
  await page.goto(panelUrl)
  assert.equal(page.url(), panelUrl)
  assert.equal(await page.title(), 'PPT 模板搜索')
  await page.locator('#style option[value="minimal"]').waitFor({ state: 'attached' })
  assert.equal(await page.locator('#search-results').isHidden(), true)
  assert.equal(await page.locator('.hit').count(), 0)
  assert.equal(publisherRequests.length, 0)
  assert.ok(!networkRequests.some(url => /^https?:\/\//.test(url) || /catalog\.json$/.test(url)))
  assert.equal(await page.locator('vite-error-overlay').count(), 0)
  const panel = await page.evaluate(() => chrome.sidePanel.getOptions({}))
  assert.equal(panel.path, manifest.side_panel.default_path)
  assert.equal(panel.enabled, true)
  await page.waitForFunction(async () => (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick)

  await page.locator('#style').selectOption('minimal')
  await page.getByRole('button', { name: '毕业答辩', exact: true }).click()
  await page.getByText('1 个相关候选', { exact: true }).waitFor()
  assert.equal(await page.locator('#search-heading').textContent(), '毕业答辩 · 极简留白')
  assert.equal(publisherRequests.length, 1)
  assert.equal(publisherRequests[0].pathname, '/p/search.php')
  assert.equal(publisherRequests[0].searchParams.get('kwtype'), '1')
  assert.equal(publisherRequests[0].searchParams.get('q'), '答辩')
  const hits = page.locator('#live-matches .hit-title')
  assert.equal(await hits.count(), 1, 'Unrelated or style-mismatched templates must be excluded')
  assert.equal(await hits.first().textContent(), '极简留白毕业答辩PPT模板')
  assert.equal(await hits.first().getAttribute('href'), approvedArticle)
  assert.equal(await hits.first().getAttribute('rel'), 'noopener noreferrer')
  assert.match(await page.locator('.source-note').textContent(), /商用需向作者确认/)
  assert.match(await page.locator('#live-matches').textContent(), /匹配.*极简/)

  const externalRoutes = Object.fromEntries(await page.locator('[data-route]').evaluateAll(links => links.map(link => [link.dataset.route, link.href])))
  assert.equal(Object.keys(externalRoutes).length, 7)
  for (const value of Object.values(externalRoutes)) assert.equal(new URL(value).protocol, 'https:')
  const webQuery = routeQuery(new URL(externalRoutes['bing-web']))
  assert.match(webQuery, /毕业答辩/)
  assert.match(webQuery, /极简/)
  assert.match(webQuery, /免费/)
  assert.match(webQuery, /PPTX/)
  assert.match(routeQuery(new URL(externalRoutes['bing-images'])), /版式/)
  assert.equal(new URL(externalRoutes.officeplus).hostname, 'www.officeplus.cn')
  assert.match(routeQuery(new URL(externalRoutes.officeplus)), /毕业答辩/)
  assert.match(routeQuery(new URL(externalRoutes.microsoft)), /^site:powerpoint\.cloud\.microsoft\/create\/zh-hans /)
  assert.match(routeQuery(new URL(externalRoutes.canva)), /^site:www\.canva\.cn /)
  assert.equal(new URL(externalRoutes.canva).hostname, 'cn.bing.com')
  await checkWidth(page, 420)
  await page.screenshot({ path: join(screenshotPath, buildName + '-420.png'), animations: 'disabled', fullPage: true })

  const detailOpening = context.waitForEvent('page')
  await hits.first().click()
  const detail = await detailOpening
  await detail.waitForURL(approvedArticle)
  await detail.close()
  assert.ok(navigations.includes(approvedArticle))

  // Extension-created tabs can start networking before a browser automation route is attached.
  // Capture the real API arguments while the actual tab API opens inert pages.
  await page.evaluate(() => {
    const create = chrome.tabs.create.bind(chrome.tabs)
    const requests = []
    window.pptSmokeBatchRequests = requests
    const original = chrome.tabs.create
    Object.defineProperty(chrome.tabs, 'create', {
      configurable: true,
      value: options => {
        requests.push({ ...options })
        return create({ ...options, url: 'about:blank' })
      },
    })
    window.pptSmokeResetTabs = () => Object.defineProperty(chrome.tabs, 'create', { value: original })
  })
  const liveTabs = []
  const opened = tab => liveTabs.push(tab)
  context.on('page', opened)
  await page.locator('#open-batch').click()
  await waitForCondition(() => liveTabs.length === 3, 'Expected three search tabs from the batch action')
  const expectedBatch = ['officeplus', 'canva', 'bing-images'].map((id, index) => ({ url: canonicalUrl(externalRoutes[id]), active: index === 2 }))
  const actualBatch = await page.evaluate(() => window.pptSmokeBatchRequests)
  assert.deepEqual(actualBatch.map(({ url, active }) => ({ url: canonicalUrl(url), active })), expectedBatch)
  await page.evaluate(() => window.pptSmokeResetTabs())
  assert.ok(liveTabs.every(tab => tab.url() === 'about:blank'))
  context.off('page', opened)
  await Promise.all(liveTabs.map(tab => tab.close()))
  assert.equal(await page.locator('#navigation-status').isHidden(), true)

  await page.setViewportSize({ width: 320, height: 780 })
  await page.locator('#free').uncheck()
  await page.locator('#format').uncheck()
  await search(page, '毕业答辩')
  await page.getByText('1 个相关候选', { exact: true }).waitFor()
  assert.equal(publisherRequests.filter(url => url.searchParams.get('q') === '答辩').length, 2, 'Repeating a query must request live results again')
  const noHints = routeQuery(new URL(await page.locator('[data-route="bing-web"]').getAttribute('href')))
  assert.doesNotMatch(noHints, /免费|PPTX/)
  await checkWidth(page, 320)
  await page.screenshot({ path: join(screenshotPath, buildName + '-320.png'), animations: 'disabled', fullPage: true })

  await search(page, '复盘')
  await page.getByText('模板站暂未响应。上方实时搜索入口仍可使用。', { exact: true }).waitFor()
  assert.equal(await page.locator('a[data-route="bing-images"]').isVisible(), true)
  assert.equal(await hits.count(), 0)

  await search(page, '作品集')
  await waitForCondition(() => publisherRequests.some(url => url.searchParams.get('q') === '作品集'), 'Expected a pending portfolio query')
  await page.getByRole('button', { name: '清空搜索', exact: true }).click()
  clearFixture.release()
  assert.equal(await page.locator('#search-results').isHidden(), true)
  assert.equal(await page.locator('#query').inputValue(), '')
  assert.equal(await hits.count(), 0)

  await search(page, '述职')
  await waitForCondition(() => publisherRequests.some(url => url.searchParams.get('q') === '述职'), 'Expected a pending previous query')
  await search(page, '毕业答辩')
  await page.getByText('1 个相关候选', { exact: true }).waitFor()
  staleFixture.release()
  assert.equal(await page.locator('#search-heading').textContent(), '毕业答辩 · 极简留白')
  assert.equal(await hits.first().textContent(), '极简留白毕业答辩PPT模板')
  assert.equal(await page.getByText(/过期PPT模板/).count(), 0)

  await search(page, '不存在模板项目甲乙')
  await page.getByText(/本站暂无符合该用途与风格的候选/).waitFor()
  assert.equal(await hits.count(), 0)
  assert.deepEqual(pageErrors, [])
  console.log(buildName + ' browser smoke passed: empty start, live request/filters, three outbound tabs, empty/error/cancellation, 420 and 320 px')

  if (process.env.PPT_LIVE_VERIFY === '1') {
    await context.unroute(externalPattern, mockRemote)
    await page.setViewportSize({ width: 420, height: 850 })
    const realResponse = page.waitForResponse(
      response => response.url().startsWith('https://www.ypppt.com/p/search.php?') && new URL(response.url()).searchParams.get('q') === '答辩',
      { timeout: 11000 },
    )
    await search(page, '极简毕业答辩')
    const received = await realResponse
    assert.equal(received.status(), 200)
    await hits.first().waitFor({ timeout: 11000 })
    assert.match(await hits.first().getAttribute('href'), /^https:\/\/www\.ypppt\.com\/article\/\d{4}\/\d+\.html$/)
    const browserVersion = await page.evaluate(() => navigator.userAgent)
    const firstTitle = await hits.first().textContent()
    await page.screenshot({ path: join(screenshotPath, buildName + '-live.png'), animations: 'disabled', fullPage: true })
    console.log(buildName + ' genuine Youpin response ' + received.status() + ' (' + browserVersion + '): ' + firstTitle)
  }
} finally {
  clearFixture.release()
  staleFixture.release()
  await context?.close()
  const resolved = await realpath(profile)
  if (resolved === profile && dirname(resolved) === profileParent && basename(resolved).startsWith('ppt-live-smoke-')) {
    await rm(resolved, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
  }
}
