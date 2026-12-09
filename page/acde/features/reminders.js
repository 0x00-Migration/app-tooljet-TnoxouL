import { tablesOf } from '../actions/database.js'
import { notify } from '../notify.js'
import { currentWorkspace } from '../tooljet.js'
import { newestDocumentMs, safeName } from './files.js'

const FIRST_CHECK_MS = 5_000
const DAY_MS = 86_400_000
const STALE_DAYS = 7
const REMINDED = 'dopame.backupReminded'

async function checkBackup() {
  const workspace = await currentWorkspace()
  if (!(await tablesOf(workspace)).length) return
  const last = await newestDocumentMs(safeName(`ToolJet 备份 ${workspace.name} `))
  const days = Math.floor((Date.now() - last) / DAY_MS)
  const today = new Date().toISOString().slice(0, 10)
  if (days < STALE_DAYS || localStorage.getItem(`${REMINDED}.${workspace.id}`) === today) return
  localStorage.setItem(`${REMINDED}.${workspace.id}`, today)
  const age = last ? `已经 ${days} 天没备份` : '还没备份过'
  await notify(`“${workspace.name}”${age}，可让总管或在 Dopame 工具里备份`, 'backup')
}

export function startReminders() {
  setTimeout(() => checkBackup().catch(() => {}), FIRST_CHECK_MS)
}
