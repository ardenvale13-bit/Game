import { readdir, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

// Vite has copied public/ into dist/. Keep the original URLs for saved players.
const source = new URL('../public/avatars/', import.meta.url)
const output = new URL('../dist/avatars/', import.meta.url)
const files = (await readdir(source)).filter(name => /\.png$/i.test(name))
let before = 0
let after = 0

for (const name of files) {
  const filename = encodeURIComponent(name)
  const original = await readFile(new URL(filename, source))
  const size = original.length
  const thumbnail = await sharp(original)
    .resize(224, 224, { fit: 'inside', withoutEnlargement: true })
    .png({ palette: true, effort: 4 })
    .toBuffer()
  if (thumbnail.length < size) await writeFile(new URL(filename, output), thumbnail)
  before += size
  after += Math.min(size, thumbnail.length)
}

console.log(`Avatars (${files.length}): ${(before / 1e6).toFixed(2)} MB → ${(after / 1e6).toFixed(2)} MB`)
