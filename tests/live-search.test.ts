import assert from 'node:assert/strict'
import test from 'node:test'
import { buildLiveRoutes, styles, type LiveRoute, type StyleId } from '../src/live-search.ts'

function get(routes: LiveRoute[], id: string) {
  const route = routes.find(candidate => candidate.id === id)
  assert.ok(route, 'missing route ' + id)
  return route
}

test('creates different live search paths for all-web, visual and publisher search', () => {
  const routes = buildLiveRoutes({ topic: '建筑设计作品集', style: 'editorial', freeOnly: true, powerPointOnly: true })
  assert.equal(routes.length, 7)
  assert.deepEqual(new Set(routes.map(route => route.category)), new Set(['web', 'visual', 'publisher']))
  assert.equal(new Set(routes.map(route => route.id)).size, routes.length)

  const baidu = get(routes, 'baidu-web')
  assert.equal(new URL(baidu.url).searchParams.get('wd'), '建筑设计作品集 杂志风 PPT模板 PPTX 免费')
  const images = new URL(get(routes, 'baidu-images').url)
  assert.equal(images.hostname, 'image.baidu.com')
  assert.equal(images.searchParams.get('tn'), 'baiduimage')
  assert.equal(images.searchParams.get('word'), '建筑设计作品集 杂志风 PPT模板 免费 版式')
  const bingImages = new URL(get(routes, 'bing-images').url)
  assert.equal(bingImages.origin, 'https://cn.bing.com')
  assert.equal(bingImages.pathname, '/images/search')
  assert.equal(bingImages.searchParams.get('q'), images.searchParams.get('word'))

  const officeplus = new URL(get(routes, 'officeplus').url)
  assert.equal(officeplus.origin, 'https://www.officeplus.cn')
  assert.equal(officeplus.pathname, '/PPT/template/')
  assert.equal(officeplus.searchParams.get('keywords'), '建筑设计作品集 杂志风')
  assert.equal(get(routes, 'microsoft').query?.startsWith('site:powerpoint.cloud.microsoft/create/zh-hans '), true)
})

test('preserves meaningful input and avoids repeating existing style, format and price hints', () => {
  const routes = buildLiveRoutes({
    topic: '极简留白 免费 PPTX 模板 “产品发布”',
    style: 'minimal',
    freeOnly: true,
    powerPointOnly: true,
  })
  assert.equal(get(routes, 'baidu-web').query, '极简留白 免费 PPTX 模板 “产品发布”')
  const noHints = buildLiveRoutes({ topic: '科研交流', style: 'any', freeOnly: false, powerPointOnly: false })
  assert.equal(get(noHints, 'bing-web').query, '科研交流 PPT模板')
})

test('provides official Canva topic galleries without claiming all assets are free', () => {
  for (const [topic, path] of [
    ['毕业答辩PPT模板', '/presentations/templates/thesis-defense/'],
    ['个人作品集', '/presentations/templates/portfolio/'],
  ] as const) {
    const result = get(buildLiveRoutes({ topic, style: 'any', freeOnly: true, powerPointOnly: true }), 'canva')
    const url = new URL(result.url)
    assert.equal(url.origin, 'https://www.canva.cn')
    assert.equal(url.pathname, path)
    assert.equal(url.search, '')
    assert.equal(result.query, undefined)
  }
  const result = get(buildLiveRoutes({ topic: '论文答辩', style: 'minimal', freeOnly: false, powerPointOnly: false }), 'canva')
  assert.equal(new URL(result.url).origin, 'https://cn.bing.com')
  assert.match(result.query ?? '', /site:www\.canva\.cn 论文答辩 极简/)
})

test('encodes user phrases as data and keeps publisher scope separate', () => {
  const topic = '答辩&A=1 #设计 OR site:example.com'
  const routes = buildLiveRoutes({ topic, style: 'any', freeOnly: false, powerPointOnly: false })
  const baidu = new URL(get(routes, 'baidu-web').url)
  assert.equal(baidu.origin, 'https://www.baidu.com')
  assert.deepEqual([...baidu.searchParams.keys()], ['wd'])
  assert.match(baidu.searchParams.get('wd') ?? '', /答辩&A=1 #设计 OR site:example\.com/)
  assert.doesNotMatch(get(routes, 'canva').query ?? '', /example\.com|\bOR\b/)
  assert.doesNotMatch(get(routes, 'microsoft').query ?? '', /example\.com|\bOR\b/)
})

test('returns no routes for empty topics and supports each style choice', () => {
  for (const style of styles.map(({ id }) => id) satisfies StyleId[]) {
    assert.deepEqual(buildLiveRoutes({ topic: ' \t\n ', style, freeOnly: true, powerPointOnly: true }), [])
    assert.equal(buildLiveRoutes({ topic: '企业汇报', style, freeOnly: true, powerPointOnly: true }).length, 7)
  }
})
