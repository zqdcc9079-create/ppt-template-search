export interface TemplateHit {
  title: string
  url: string
  category?: string
  matches: string[]
}

const origin = 'https://www.ypppt.com'
const byteLimit = 1024 * 1024
const timeLimit = 8000
const resultLimit = 8
const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' })
const styles = [
  '极简', '简约', '简洁', '现代', '留白', '白底', '纯白', '黑白', '深色', '浅色', '黑金', '蓝白',
  '灰白', '莫兰迪', '杂志', '编辑风', '高级', '商务', '科技', '国潮', '国风', '中国风', '水墨',
  '复古', '克制', '几何', '创意', '插画', '手绘', '新中式', '现代主义', '版式', '学术', '扁平',
  '清新', '柔和', '色块', '干净', '低饱和', '小清新', '质感', '时尚', '大胆', '画册', '线条', '优雅', '典雅',
  'Minimalist', 'Editorial', 'Modern',
]
const styleGroups: Record<string, string[]> = {
  极简留白: ['极简', '简约', '留白', '白底', '纯白', '简洁', 'minimalist'],
  杂志排版: ['杂志', '编辑风', '画册', 'editorial'],
  商务专业: ['商务', '专业', '沉稳', '稳重', 'corporate'],
  科技风: ['科技', '未来感', '科幻', 'futuristic'],
  国风水墨: ['国风', '中国风', '中式', '水墨', '国潮'],
  创意插画: ['插画', '手绘', 'illustration'],
  现代几何: ['现代', '几何', '色块', 'modern', 'geometric'],
  优雅复古: ['优雅', '典雅', '复古', 'elegant', 'vintage'],
}
const formatWords = /powerpoint|pptx?|幻灯片|演示文稿|模板|素材|课件|求推荐|帮我找|我想要|我想找|可编辑|免费版|免费|下载/giu
const stop = new Set([
  '一些', '一套', '一份', '一个', '几套', '一组', '想要', '找找', '寻找', '适合', '关于', '好看',
  '用于', '的风格', '风格', '主题', '场景', '设计', '风格设计', '高质量', '使用', '方面', '需要',
])
const topics = [
  { pattern: /毕业设计|毕业论文|论文答辩|毕业答辩|开题报告|答辩/u, core: '答辩', aliases: ['答辩', '开题报告', '毕业设计'] },
  { pattern: /总结汇报|工作总结|年终总结|年终汇报/u, core: '总结', aliases: ['总结', '复盘'] },
  { pattern: /复盘/u, core: '复盘', aliases: ['复盘', '总结'] },
  { pattern: /计划书/u, core: '计划书', aliases: ['计划书'] },
  { pattern: /路演/u, core: '路演', aliases: ['路演'] },
  { pattern: /述职报告|工作述职|述职/u, core: '述职', aliases: ['述职'] },
  { pattern: /职业规划|生涯规划|职业生涯/u, core: '规划', aliases: ['职业规划', '生涯规划', '职业生涯'] },
  { pattern: /作品集/u, core: '作品集', aliases: ['作品集'] },
  { pattern: /个人介绍|自我介绍/u, core: '介绍', aliases: ['个人介绍', '自我介绍'] },
]

let pendingRequest: AbortController | undefined

function normalize(value: string) {
  return value.normalize('NFKC').toLocaleLowerCase('zh-CN').replace(/\s+/g, ' ').trim()
}

function topicWords(value: string) {
  return [...segmenter.segment(value)]
    .filter(({ isWordLike, segment }) => isWordLike && segment.length >= 2 && !/^\d+$/u.test(segment) && !stop.has(segment))
    .map(({ segment }) => segment)
}

function lookup(topic: string, styleLabel: string) {
  const cleanTopic = normalize(topic).slice(0, 160)
  const explicitStyle = normalize(styleLabel).slice(0, 40)
  const combined = cleanTopic + ' ' + explicitStyle
  const styleTerms = styles.map(normalize).filter(style => combined.includes(style))
  if (explicitStyle.length >= 2 && !/不限|全部|任意|通用/u.test(explicitStyle)) styleTerms.push(explicitStyle)
  const stripped = styleTerms
    .sort((left, right) => right.length - left.length)
    .reduce((value, style) => value.replaceAll(style, ' '), cleanTopic.replace(formatWords, ' '))
  const category = topics.find(candidate => candidate.pattern.test(stripped))
  const words = [...new Set(topicWords(stripped))].slice(0, 5)
  const expandedStyles = [...new Set([...styleTerms, ...(styleGroups[explicitStyle] ?? [])])]
  const firstStyle = styleGroups[explicitStyle]?.[0] ?? styleTerms.at(0)
  const specificity = words.find(word => /[a-z]{3,}/i.test(word) || word.length >= 3) ?? words.at(0)
  const keyword = category?.core ?? specificity ?? firstStyle
  return {
    keyword,
    required: category?.aliases ?? (specificity ? [specificity] : firstStyle ? [firstStyle] : []),
    topicTerms: words,
    styleTerms: expandedStyles,
    requiredStyle: styleGroups[explicitStyle] ?? [],
  }
}

function officialArticle(value: string | null) {
  if (!value) return undefined
  try {
    const url = new URL(value, origin)
    if (url.origin === origin && !url.username && !url.password && /^\/article\/\d{4}\/\d+\.html$/u.test(url.pathname)) {
      return origin + url.pathname
    }
  } catch {
    return undefined
  }
  return undefined
}

async function boundedHtml(response: Response) {
  if (Number(response.headers.get('content-length') ?? 0) > byteLimit) throw new Error('搜索响应超过大小限制')
  const reader = response.body?.getReader()
  if (!reader) throw new Error('搜索响应为空')
  const decoder = new TextDecoder()
  let bytes = 0
  let html = ''
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > byteLimit) {
        void reader.cancel().catch(() => undefined)
        throw new Error('搜索响应超过大小限制')
      }
      html += decoder.decode(chunk.value, { stream: true })
    }
    return html + decoder.decode()
  } finally {
    reader.releaseLock()
  }
}

function parseSearchPage(html: string, plan: ReturnType<typeof lookup>): TemplateHit[] {
  // Nodes inside template.content are never mounted. Remote scripts and resources stay inert.
  const holder = document.createElement('template')
  holder.innerHTML = html
  const rows = holder.content.querySelectorAll('ul.posts > li')
  const scored: { hit: TemplateHit; score: number; order: number }[] = []
  const seen = new Set<string>()
  let order = 0
  for (const row of rows) {
    if (order >= 200) break
    order += 1
    const anchor = row.querySelector('a.p-title')
    const title = anchor?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 140)
    const url = officialArticle(anchor?.getAttribute('href') ?? null)
    const category = row.querySelector('span.left a')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 70)
    if (!url || !title || seen.has(url) || !/pptx?|powerpoint|幻灯片|演示文稿/iu.test(title)) continue
    const normalizedTitle = normalize(title)
    const searchable = normalize(title + ' ' + (category ?? ''))
    if (!/模[板版]/u.test(searchable) || /字体下载|PPT背景图片|PPT图标|PPT素材|PPT图表|PPT教程/iu.test(title)) continue
    const coreMatches = plan.required.filter(word => searchable.includes(word))
    if (!coreMatches.length) continue
    const tokens = plan.topicTerms.filter(word => searchable.includes(word))
    if (plan.requiredStyle.length && !plan.requiredStyle.some(word => normalizedTitle.includes(word))) continue
    const styleMatches = plan.styleTerms.filter(word => normalizedTitle.includes(word))
    const topics = [...new Set([...coreMatches, ...tokens])]
    const score = styleMatches.length * 16 + topics.length * 6 + (/模[板版]/u.test(title) ? 2 : 0)
    seen.add(url)
    scored.push({
      score,
      order,
      hit: { title, url, category, matches: [...new Set([...coreMatches, ...styleMatches, ...tokens])].slice(0, 6) },
    })
  }
  return scored.sort((first, second) => second.score - first.score || first.order - second.order)
    .slice(0, resultLimit).map(result => result.hit)
}

export async function fetchYoupinTemplates(topic: string, styleLabel = '', signal?: AbortSignal): Promise<TemplateHit[]> {
  pendingRequest?.abort()
  const plan = lookup(topic, styleLabel)
  if (!plan.keyword) return []
  const url = new URL('/p/search.php', origin)
  url.searchParams.set('kwtype', '1')
  url.searchParams.set('q', plan.keyword)
  const controller = new AbortController()
  pendingRequest = controller
  const abort = () => controller.abort(signal?.reason)
  const timeout = setTimeout(() => controller.abort(new DOMException('优品PPT 搜索超时', 'TimeoutError')), timeLimit)
  signal?.addEventListener('abort', abort, { once: true })
  if (signal?.aborted) abort()
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      headers: { Accept: 'text/html' },
    })
    const type = response.headers.get('content-type') ?? ''
    if (!response.ok || !type.toLowerCase().includes('text/html')) throw new Error('优品PPT 搜索暂时不可用')
    return parseSearchPage(await boundedHtml(response), plan)
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', abort)
    if (pendingRequest === controller) pendingRequest = undefined
  }
}
