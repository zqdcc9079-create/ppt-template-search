export const styles = [
  { id: 'any', label: '不限风格' },
  { id: 'minimal', label: '极简留白' },
  { id: 'editorial', label: '杂志排版' },
  { id: 'business', label: '商务专业' },
  { id: 'technology', label: '科技风' },
  { id: 'chinese', label: '国风水墨' },
  { id: 'creative', label: '创意插画' },
  { id: 'modern', label: '现代几何' },
  { id: 'elegant', label: '优雅复古' },
] as const

export type StyleId = typeof styles[number]['id']

export interface LiveRoute {
  id: string
  provider: string
  title: string
  description: string
  url: string
  query?: string
  category: 'web' | 'visual' | 'publisher'
}

interface LiveSearchOptions {
  topic: string
  style: StyleId
  freeOnly: boolean
  powerPointOnly: boolean
}

const styleHints: Record<Exclude<StyleId, 'any'>, [term: string, alreadyPresent: RegExp]> = {
  minimal: ['极简', /极简|简约|留白|minimal/i],
  editorial: ['杂志风', /杂志|编辑风|editorial/i],
  business: ['商务', /商务|商业|corporate|business/i],
  technology: ['科技感', /科技|未来感|futuristic|tech/i],
  chinese: ['国风', /国风|中国风|中式|水墨/i],
  creative: ['插画', /插画|手绘|illustration/i],
  modern: ['现代几何', /几何|现代|modern|geometric/i],
  elegant: ['复古', /复古|优雅|典雅|vintage|elegant/i],
}

const pptFormat = /\b(?:pptx?|potx|powerpoint)\b/i
const explicitFormat = /\b(?:pptx|potx|powerpoint)\b|\.ppt\b/i
const freeHint = /免费|免付费|\bfree\b/i
const templateHint = /模板|模版|\btemplates?\b/i

function terms(...parts: string[]) {
  return parts.filter(Boolean).join(' ')
}

function styledTopic(topic: string, style: StyleId) {
  if (style === 'any') return topic
  const [term, alreadyPresent] = styleHints[style]
  return alreadyPresent.test(topic) ? topic : terms(topic, term)
}

function templateQuery(topic: string, options: LiveSearchOptions) {
  const hasFormat = pptFormat.test(topic)
  const hasTemplate = templateHint.test(topic)
  const template = hasTemplate ? (hasFormat ? '' : 'PPT') : (hasFormat ? '模板' : 'PPT模板')
  return terms(
    styledTopic(topic, options.style),
    template,
    options.powerPointOnly && !explicitFormat.test(topic) ? 'PPTX' : '',
    options.freeOnly && !freeHint.test(topic) ? '免费' : '',
  )
}

function searchUrl(base: string, name: string, query: string, extra?: Record<string, string>) {
  const url = new URL(base)
  url.search = new URLSearchParams({ ...extra, [name]: query }).toString()
  return url.href
}

function withQuery(
  route: Omit<LiveRoute, 'url' | 'query'>,
  base: string,
  name: string,
  query: string,
  extra?: Record<string, string>,
): LiveRoute {
  return { ...route, query, url: searchUrl(base, name, query, extra) }
}

function destinationTopic(topic: string) {
  return topic
    .replace(/\b(?:site|inurl|host|domain|ip|url)\s*:\s*(?:"[^"]*"|[^\s"'()]+)/gi, ' ')
    .replace(/\b(?:OR|NOT)\b|\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function directCanvaGallery(topic: string): LiveRoute | undefined {
  const compact = topic.replace(/\s/g, '')
  const graduation = /^(?:本科|大学生)?(?:毕业|论文|开题)?答辩(?:(?:PPT|PPTX|演示文稿|模板|模版))*$/i.test(compact)
  const portfolio = /^(?:个人|设计|摄影)?作品集(?:(?:PPT|PPTX|演示文稿|模板|模版))*$/i.test(compact)
  if (!graduation && !portfolio) return
  const url = new URL(graduation
    ? 'https://www.canva.cn/presentations/templates/thesis-defense/'
    : 'https://www.canva.cn/presentations/templates/portfolio/')
  return {
    id: 'canva',
    provider: 'Canva 可画',
    title: graduation ? '毕业答辩模板' : '作品集演示模板',
    description: '在发布方页面浏览多页预览，按模板说明核对费用与 PowerPoint 导出条件。',
    url: url.href,
    category: 'publisher',
  }
}

export function buildLiveRoutes(options: LiveSearchOptions): LiveRoute[] {
  const topic = options.topic.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim()
  if (!topic) return []

  const query = templateQuery(topic, options)
  const publisherTopic = destinationTopic(topic)
  const publisherQuery = publisherTopic && templateQuery(publisherTopic, options)
  const editorialQuery = templateQuery(topic, { ...options, powerPointOnly: false })
  const routes: LiveRoute[] = [
    withQuery({
      id: 'baidu-web', provider: '百度', title: '百度网页搜索',
      description: '搜索中文网页上的模板详情和 PowerPoint 获取说明。',
      category: 'web',
    }, 'https://www.baidu.com/s', 'wd', query),
    withQuery({
      id: 'baidu-images', provider: '百度图片', title: '百度模板图片',
      description: '先看封面和版式，再打开原发布页核对文件与使用条件。',
      category: 'visual',
    }, 'https://image.baidu.com/search/index', 'word', terms(editorialQuery, '版式'), { tn: 'baiduimage' }),
    withQuery({
      id: 'bing-web', provider: '必应', title: '必应网页搜索',
      description: '补充中文网页结果，比较不同来源提供的演示模板。',
      category: 'web',
    }, 'https://cn.bing.com/search', 'q', query),
    withQuery({
      id: 'bing-images', provider: '必应图片', title: '必应模板图片',
      description: '查看不同平台的封面与版式，选中后回到原发布页。',
      category: 'visual',
    }, 'https://cn.bing.com/images/search', 'q', terms(editorialQuery, '版式')),
  ]
  if (!publisherTopic) return routes

  routes.push(
    withQuery({
      id: 'officeplus', provider: 'OfficePLUS', title: 'OfficePLUS 模板搜索',
      description: '在站内浏览 PPT 模板预览，免费与会员条件以详情页为准。',
      category: 'publisher',
    }, 'https://www.officeplus.cn/PPT/template/', 'keywords', styledTopic(publisherTopic, options.style)),
    (options.style === 'any' ? directCanvaGallery(publisherTopic) : undefined) ??
      withQuery({
        id: 'canva', provider: 'Canva 可画', title: '搜可画演示模板',
        description: '通过必应检索可画模板页，在发布方查看预览与导出方式。',
        category: 'publisher',
      }, 'https://cn.bing.com/search', 'q', terms('site:www.canva.cn', publisherQuery)),
    withQuery({
      id: 'microsoft', provider: 'Microsoft PowerPoint', title: '搜微软中文模板',
      description: '通过必应查看 Microsoft PowerPoint 中文模板站的相关页面。',
      category: 'publisher',
    }, 'https://cn.bing.com/search', 'q', terms('site:powerpoint.cloud.microsoft/create/zh-hans', publisherQuery)),
  )
  return routes
}
