import { fieldLabel, startNaming } from './a11y/engine.js'

const NAV = {
  'icon-dashboard': 'Dashboard',
  'icon-database': 'Database',
  'icon-global-datasources': 'Data sources',
  'icon-workspace-constants': 'Workspace constants',
  'mode-switch-button': 'Toggle dark mode',
}

const FIXED = {
  'edit-widget-name': 'Component name',
  'tooljetdb-mode-select-dropdown-input': 'Mode',
  'event-selection': 'Event',
  'action-selection': 'Action',
  'event-name-input': 'Event name',
  'import-dropdown-menu': 'More ways to create an app',
  'folder-search-icon': 'Search folders',
}

const COMPONENT_TOOLS = {
  '-dependencies-button': (component) => `${component} dependencies`,
  '-properties-styles-button': (component) => `${component} properties and styles`,
  '-delete-component-button': (component) => `Delete ${component}`,
}

const TYPE_SELECT = '[data-cy="type-dropdown-field"]'
const CODE_FIELD = '[data-cy$="-input-field"]'

const controlsAt = (key) =>
  `[data-cy="${key}"]:is(button, a, input, textarea, [role]), [data-cy="${key}"] [role=combobox]`
const cy = (el) => el.getAttribute('data-cy') ?? ''
const textIn = (el, selector) => el?.querySelector(selector)?.textContent?.trim() || null
const rowOf = (el) => el.closest('tr, [class*=row]')
const columnNameIn = (el) => textIn(rowOf(el), 'button')
const schemaColumnName = (el) => rowOf(el)?.querySelector('input[type=text]')?.value?.trim() || null
const forColumn = (label) => (el) => (schemaColumnName(el) ? `${label} of column ${schemaColumnName(el)}` : label)
const codeEditorLabel = (el) => textIn(el.closest('.wrapper-div-code-editor'), 'label, .form-label, [class*=label]')
const appOfCard = (el) => textIn(el.closest('[data-cy$="-card"]'), 'h3') ?? 'app'
const isIconOnly = (el) => !el.textContent.trim() && Boolean(el.querySelector('svg'))

const sidebar = [
  { selector: '[data-cy="left-sidebar-inspector"] > a[aria-haspopup]:empty', hide: true },
  { selector: '[data-cy="home-page-logo"] a', name: () => 'Home' },
  { selector: '.tooljet-header[data-cy="page-logo"]', role: 'link', name: () => 'ToolJet home' },
  { selector: '[data-cy="back-button"]', role: 'button', name: () => 'Back' },
  { selector: '.notification-center-nav-item', role: 'button', name: () => 'Notifications' },
  { selector: '[data-cy="settings-icon"]', role: 'button', name: () => 'Settings' },
  ...Object.entries(NAV).map(([key, name]) => ({ selector: `[data-cy="${key}"]`, name: () => name })),
]

const dashboard = [
  { selector: '[data-cy="app-card-menu-icon"]', role: 'button', name: (el) => `More actions for ${appOfCard(el)}` },
  { selector: '.tj-dashboard-section-header .col-3 > button', name: () => 'Collapse sidebar' },
  {
    selector: '[data-cy="create-new-folder-button"]',
    force: true,
    name: () => (location.pathname.endsWith('/database') ? 'Search tables' : 'Create folder'),
  },
]

const editor = [
  ...Object.entries(COMPONENT_TOOLS).map(([suffix, name]) => ({
    selector: `[data-cy$="${suffix}"]`,
    name: (el) => name(cy(el).slice(0, -suffix.length)),
  })),
  { selector: '[data-cy="query-selection-field"] input', force: true, name: () => 'Query' },
  { selector: '[data-cy="query-selection-field"] button', name: () => 'Show queries' },
  {
    selector: `${CODE_FIELD} [role=textbox]`,
    name: (el) => codeEditorLabel(el) ?? fieldLabel(el.closest(CODE_FIELD)),
  },
  {
    selector: '[data-cy="column-value-input-field"] [role=textbox]',
    force: true,
    name: (el) => (columnNameIn(el) ? `Value for ${columnNameIn(el)}` : 'Column value'),
  },
  {
    selector: '[data-cy="tooljetdb-column-delete-button"]',
    name: (el) => (columnNameIn(el) ? `Remove column ${columnNameIn(el)}` : 'Remove column'),
  },
]

const database = [
  { selector: `${TYPE_SELECT} input`, force: true, name: forColumn('Type') },
  { selector: '.drawer [data-cy="checkbox-input"]', force: true, name: forColumn('Primary key') },
  {
    selector: '.drawer [data-cy="not-null-checkbox"], .drawer [data-cy="null-checkbox"]',
    force: true,
    name: forColumn('Not null'),
  },
  {
    selector: '.drawer .cursor-pointer',
    role: 'button',
    force: true,
    name: (el) => (isIconOnly(el) ? forColumn('Options')(el) : null),
  },
  { selector: 'thead [data-cy="checkbox-input"]', name: () => 'Select all rows' },
  {
    selector: 'tbody [data-cy="checkbox-input"]',
    name: (el) => `Select row ${rowOf(el)?.querySelectorAll('td')[1]?.textContent?.trim() ?? ''}`.trim(),
  },
]

const CHOSEN = '[class*="singleValue"], [class*="MultiValueGeneric"]'

const textOf = (el) => el.textContent.trim()

const labelledValue = (el) => {
  const label = el.closest('div:has(> label), div:has(> div > label)')?.querySelector('label')
  return label ? `${textOf(label)}: ${textOf(el)}` : null
}

const dropdowns = [
  {
    selector: 'input[role=combobox][id^="react-select-"]',
    state: (el) => ({
      'aria-valuetext': [...(el.closest('[class*="-container"]')?.querySelectorAll(CHOSEN) ?? [])]
        .map(textOf)
        .join(', '),
    }),
    name: () => null,
  },
  { selector: 'button[role=combobox]', state: (el) => ({ 'aria-valuetext': textOf(el) }), name: () => null },
  { selector: '[data-cy="show-ds-popover-button"]', force: true, name: labelledValue },
]

const rules = [
  ...dropdowns,
  ...sidebar,
  ...dashboard,
  ...Object.entries(FIXED).map(([key, name]) => ({ selector: controlsAt(key), name: () => name })),
  ...editor,
  ...database,
]

const style = [
  `${TYPE_SELECT} [class*="-control"] { position: relative }`,
  `${TYPE_SELECT} input { position: absolute !important; inset: 0; width: 100% !important; opacity: 0 }`,
].join(' ')

startNaming({ rules, dialogs: '.drawer.right, [data-cy="popover-card"]', style })
