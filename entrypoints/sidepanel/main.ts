import './style.css'
import { browser } from 'wxt/browser'
import { buildLiveRoutes, styles } from '../../src/live-search.ts'
import type { LiveRoute, StyleId } from '../../src/live-search.ts'
import { fetchYoupinTemplates } from '../../src/youpin.ts'
import type { TemplateHit } from '../../src/youpin.ts'

const iconPaths = {
  search: ['M21 21l-4-4', 'M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z'],
  close: ['m6 6 12 12M18 6 6 18'],
  image: ['M4 4h16v16H4z', 'm4 16 4-4 4 4 3-3 5 5', 'M15 8h.01'],
  external: ['M14 3h7v7m0-7-9 9', 'M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5'],
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) throw new Error('缺少界面元素 ' + id)
  return element as T
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, style = '', label?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (style) node.className = style
  if (label !== undefined) node.textContent = label
  return node
}

function icon(name: keyof typeof iconPaths) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.8')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  for (const value of iconPaths[name]) {
    const path = document.createElementNS(ns, 'path')
    path.setAttribute('d', value)
    svg.append(path)
  }
  return svg
}

function outbound(url: string, label: string, className: string) {
  const link = element('a', className, label)
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  return link
}

const form = byId<HTMLFormElement>('search-form')
const query = byId<HTMLInputElement>('query')
const style = byId<HTMLSelectElement>('style')
const freeOnly = byId<HTMLInputElement>('free')
const powerPointOnly = byId<HTMLInputElement>('format')
const clearQuery = byId<HTMLButtonElement>('clear-query')
const results = byId('search-results')
const heading = byId('search-heading')
const batch = byId<HTMLButtonElement>('open-batch')
const navigationStatus = byId('navigation-status')
const visualLinks = byId('visual-links')
const sourceLinks = byId('source-links')
const liveStatus = byId('live-status')
const liveMatches = byId('live-matches')
let activeRequest: AbortController | undefined
let activeRoutes: LiveRoute[] = []
let currentBatch = 0

style.append(...styles.map(option => new Option(option.label, option.id)))
byId('search-icon').append(icon('search'))
clearQuery.append(icon('close'))

function renderRoute(route: LiveRoute) {
  const isVisual = route.category === 'visual'
  const link = outbound(route.url, '', isVisual ? 'visual-route' : 'source-route')
  link.dataset.route = route.id
  if (isVisual) {
    const badge = element('span', 'visual-icon')
    badge.append(icon('image'))
    link.append(badge)
  }
  const text = element('span', 'route-text')
  text.append(element('strong', '', route.title), element('span', 'route-description', route.description))
  link.append(text, icon('external'))
  return link
}

function renderHit(hit: TemplateHit) {
  const entry = element('li', 'hit')
  const title = outbound(hit.url, hit.title, 'hit-title')
  title.append(icon('external'))
  entry.append(title)
  const context = [hit.category, hit.matches.length ? '匹配 ' + hit.matches.join('、') : ''].filter(Boolean).join(' · ')
  if (context) entry.append(element('p', 'hit-context', context))
  return entry
}

function resetSearch() {
  activeRequest?.abort()
  activeRequest = undefined
  activeRoutes = []
  currentBatch++
  batch.disabled = false
  query.value = ''
  clearQuery.hidden = true
  results.hidden = true
  liveMatches.replaceChildren()
  query.focus()
}

async function search() {
  const topic = query.value.trim()
  const selectedStyle = style.value as StyleId
  const routes = buildLiveRoutes({ topic, style: selectedStyle, freeOnly: freeOnly.checked, powerPointOnly: powerPointOnly.checked })
  if (!routes.length) {
    query.setCustomValidity('请输入模板的用途或主题')
    query.reportValidity()
    return
  }
  query.setCustomValidity('')
  activeRequest?.abort()
  const controller = new AbortController()
  activeRequest = controller
  activeRoutes = routes
  currentBatch++
  batch.disabled = false
  const styleLabel = selectedStyle === 'any' ? undefined : style.selectedOptions[0]?.text
  navigationStatus.hidden = true
  heading.textContent = styleLabel ? topic + ' · ' + styleLabel : topic
  const visual = routes.filter(route => route.category === 'visual').sort((a, b) => Number(b.id === 'bing-images') - Number(a.id === 'bing-images'))
  visualLinks.replaceChildren(...visual.map(renderRoute))
  sourceLinks.replaceChildren(...routes.filter(route => route.category !== 'visual').map(renderRoute))
  liveStatus.textContent = '正在查找实时模板…'
  liveMatches.replaceChildren()
  results.hidden = false
  clearQuery.hidden = false

  try {
    const hits = await fetchYoupinTemplates(topic, styleLabel, controller.signal)
    if (activeRequest !== controller) return
    liveMatches.replaceChildren(...hits.map(renderHit))
    liveStatus.textContent = hits.length
      ? hits.length + ' 个相关候选'
      : (styleLabel ? '本站暂无符合该用途与风格的候选。' : '本站暂无相关候选。') + '可继续从上方看全网封面或切换模板站。'
  } catch {
    if (activeRequest !== controller) return
    liveStatus.textContent = '模板站暂未响应。上方实时搜索入口仍可使用。'
  }
}

form.addEventListener('submit', event => {
  event.preventDefault()
  void search()
})
query.addEventListener('input', () => {
  query.setCustomValidity('')
  clearQuery.hidden = !query.value
})
clearQuery.addEventListener('click', resetSearch)
for (const example of document.querySelectorAll<HTMLButtonElement>('[data-query]')) {
  example.addEventListener('click', () => {
    query.value = example.dataset.query ?? ''
    query.setCustomValidity('')
    form.requestSubmit()
  })
}

batch.addEventListener('click', async () => {
  const version = ++currentBatch
  const preferred = ['bing-images', 'officeplus', 'canva']
  const byRouteId = (id: string) => activeRoutes.find(route => route.id === id)
  const destinations = preferred.map(byRouteId)
  destinations[0] ??= byRouteId('baidu-images') ?? byRouteId('bing-web')
  const [primary, ...parallel] = destinations.filter((route): route is LiveRoute => Boolean(route))
  if (!primary) return
  batch.disabled = true
  navigationStatus.hidden = true
  const attempts = await Promise.allSettled(parallel.map(route => browser.tabs.create({ url: route.url, active: false })))
  attempts.push(...await Promise.allSettled([browser.tabs.create({ url: primary.url, active: true })]))
  if (currentBatch !== version) return
  batch.disabled = false
  const opened = attempts.filter(attempt => attempt.status === 'fulfilled').length
  if (opened < destinations.length) {
    navigationStatus.textContent = '已打开 ' + opened + ' 个页面。可单独打开其余搜索入口。'
    navigationStatus.hidden = false
  }
})
