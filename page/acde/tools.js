import { startReminders } from './features/reminders.js'
import { openPanel } from './tools/panel.js'
import { h } from './tools/ui.js'

const TOOLS = 'Dopame 工具'
const SVG = 'http://www.w3.org/2000/svg'
const WRENCH = [
  'M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3',
  'L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z',
].join('')

const wrench = () => {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', WRENCH)
  svg.append(path)
  return svg
}

function mount() {
  const bottom = document.querySelector('ul.sidebar-inner > li.tj-leftsidebar-icon-items-bottom')
  if (!bottom || bottom.parentElement.querySelector('.dopameToolsItem')) return
  const open = h(
    'button',
    { type: 'button', class: 'dopameToolsButton', title: TOOLS, 'aria-label': TOOLS, onclick: openPanel },
    wrench(),
  )
  bottom.before(h('li', { class: 'dopameToolsItem text-center' }, open))
}

startReminders()
new MutationObserver(mount).observe(document.documentElement, { childList: true, subtree: true })
mount()
