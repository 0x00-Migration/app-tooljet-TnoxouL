const DOCUMENTS = 'documents'
const fsModule = import('acde:fs')

export async function saveDocument(name, data) {
  const { fs } = await fsModule
  await fs.writeFile(DOCUMENTS, name, data)
  return name
}

export async function readText(root, name) {
  const { fs } = await fsModule
  return (await fs.readText(root, name)).text
}

export async function chooseText(title, filters) {
  const { fs } = await fsModule
  const chosen = await fs.choose({ kind: 'open', title, filters })
  if (!chosen?.paths.length) return null
  const { root, path } = await fs.locate(chosen.paths[0])
  return { name: path.split('/').pop(), text: (await fs.readText(root, path)).text }
}

export const safeName = (text) => text.replace(/[\\/:*?"<>|]+/g, ' ').trim()
