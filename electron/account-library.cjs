const fs = require('node:fs/promises')
const path = require('node:path')

async function read(file) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')) }
  catch (err) { if (err.code !== 'ENOENT') throw err }
}

async function selectLibrary(root, id, consent) {
  const valid = value => typeof value === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)
  if (!valid(id)) throw Error('Invalid account')
  const marker = path.join(root, 'library-owner.json')
  const legacy = path.join(root, 'library.json')
  let owner = await read(marker)
  if (owner === undefined) {
    const saved = await read(legacy)
    if (saved !== undefined) {
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw Error('Invalid library')
      if (!consent) return null
      await fs.copyFile(legacy, legacy + '.pre-account.tmp')
      await fs.rename(legacy + '.pre-account.tmp', legacy + '.pre-account')
    }
    await fs.writeFile(marker, JSON.stringify(id), {flag:'wx'})
    owner = id
  }
  if (!valid(owner)) throw Error('Invalid library owner')
  const folder = owner === id ? root : path.join(root, 'accounts', id)
  await fs.mkdir(folder, {recursive:true})
  return folder
}
module.exports = {selectLibrary}
