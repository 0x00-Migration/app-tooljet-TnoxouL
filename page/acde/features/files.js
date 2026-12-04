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

export async function chooseText(description, accept) {
  try {
    const [handle] = await showOpenFilePicker({ types: [{ description, accept }] })
    const file = await handle.getFile()
    return { name: file.name, text: await file.text() }
  } catch (error) {
    if (error?.name === 'AbortError') return null
    throw error
  }
}

export const safeName = (text) => text.replace(/[\\/:*?"<>|]+/g, ' ').trim()
