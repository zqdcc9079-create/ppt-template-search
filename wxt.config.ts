import { defineConfig } from 'wxt'

export default defineConfig({
  manifestVersion: 3,
  publicDir: 'public/live',
  manifest: {
    name: 'PPT 模板搜索',
    description: '实时查找中文 PPT 模板，按用途与风格搜索原站和模板封面。',
    version: '0.2.0',
    minimum_chrome_version: '116',
    permissions: ['sidePanel'],
    host_permissions: ['https://www.ypppt.com/*'],
    action: { default_title: '打开 PPT 模板搜索' },
    icons: { 16: 'icon-16.png', 32: 'icon-32.png', 48: 'icon-48.png', 128: 'icon-128.png' },
  },
})
