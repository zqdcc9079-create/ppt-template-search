import { browser } from 'wxt/browser'

export default defineBackground(() => {
  const setToolbarBehavior = () => {
    void browser.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.warn)
  }

  setToolbarBehavior()
  browser.runtime.onInstalled.addListener(setToolbarBehavior)
})
