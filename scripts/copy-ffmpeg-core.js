import fs from 'node:fs'
import path from 'node:path'

const pkgRoot = process.cwd()
const srcDir = path.join(pkgRoot, 'node_modules', '@ffmpeg', 'core', 'dist', 'umd')
const outDir = path.join(pkgRoot, 'public', 'ffmpeg')

if (!fs.existsSync(srcDir)) {
  console.error('FFmpeg core non trovato in node_modules. Esegui prima: npm i')
  process.exit(0)
}

fs.mkdirSync(outDir, { recursive: true })

const files = [
  'ffmpeg-core.js',
  'ffmpeg-core.wasm',
  'ffmpeg-core.worker.js',
]

for (const f of files) {
  const from = path.join(srcDir, f)
  const to = path.join(outDir, f)
  if (!fs.existsSync(from)) {
    console.log('manca, salto', f)
    continue
  }
  fs.copyFileSync(from, to)
  console.log('copiato', f)
}

console.log('FFmpeg core copiato in /public/ffmpeg')


