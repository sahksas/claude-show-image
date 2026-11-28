import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Shown } from '../types'

const TOOL = 'show_image'
// What Image takes in one tree.
const MAX_BYTES = 2 * 1024 * 1024
// The longest side, in pixels, of a picture converted for the terminal: enough for the largest box below.
const MAX_EDGE = 800
// The tallest picture, in terminal rows; a taller one is scaled down to it.
const MAX_ROWS = 24
const MAX_COLUMNS = 120
// A terminal cell is about twice as tall as it is wide.
const CELL_ASPECT = 2
const IMAGE = /\.(png|jpe?g|webp|gif|bmp)$/i
// The most images one Bash command shows, so a command that writes many does not flood the conversation.
const MAX_PER_COMMAND = 4

// Change the tag when Shown's fields change: it declines what an earlier version stored.
const shown = atom({ plugin: 'show-image', key: 'shown' } as const, [] as Shown[], { shape: 'shown-1' })
// The PNG base64 of each shown file. Module variables start over on a reload, so a miss loads the file again.
const pictures = new Map<string, string>()
let placedCount = 0
// The modification time of each file when last shown. Kept in the module: after a reload one more copy may show.
const shownAt = new Map<string, number>()
let home: string | undefined

// A PNG starts with its signature, then the IHDR chunk holding the width and height.
// Its first 24 bytes are the first 32 base64 characters.
function pngSize(base64: string): { width: number; height: number } | null {
  const head = atob(base64.slice(0, 32))
  if (head.length < 24 || !head.startsWith('\x89PNG\r\n\x1a\n')) return null
  const word = (at: number) => [0, 1, 2, 3].reduce((n, i) => n * 256 + head.charCodeAt(at + i), 0)
  return { width: word(16), height: word(20) }
}

function cells(shown: Shown, room: number): { columns: number; rows: number } {
  let columns = Math.min(room, MAX_COLUMNS, shown.width)
  let rows = Math.round((columns * shown.height) / shown.width / CELL_ASPECT)
  if (rows > MAX_ROWS) {
    rows = MAX_ROWS
    columns = Math.round((rows * CELL_ASPECT * shown.width) / shown.height)
  }
  return { columns: Math.max(1, Math.min(255, columns)), rows: Math.max(1, Math.min(255, rows)) }
}

// The image at path as PNG base64 the terminal takes: a small PNG as it is, anything else through ImageMagick.
async function load($: EngineInterface, path: string): Promise<string> {
  const cached = pictures.get(path)
  if (cached) return cached
  const { size } = await $.fs.stat(path)
  let png = size <= MAX_BYTES ? (await $.fs.read(path, { as: 'bytes' })).base64 : ''
  if (!pngSize(png)) {
    // [0]: the first frame of an animation. `>` only shrinks.
    const converted = await $.process.run([
      'sh', '-c', 'convert "$1[0]" -resize "$2x$2>" png:- | base64 | tr -d "\n"', 'sh', path, String(MAX_EDGE),
    ])
    png = converted.stdout.trim()
    if (converted.exitCode !== 0 || !pngSize(png)) {
      throw new Error(`cannot convert ${path} to PNG (is ImageMagick installed?): ${converted.stderr.trim()}`)
    }
  }
  pictures.set(path, png)
  return png
}

// Places the image at path in the conversation; answers what the model reads, or why it could not.
// isAuto: shown without being asked, so a file already shown and unchanged since is left out.
async function show($: EngineInterface, path: string, isAuto = false): Promise<{ result: string } | { deny: string }> {
  let png: string
  let mtimeMs: number
  try {
    // The full path, so the row's link names the file wherever it is clicked.
    if (!path.startsWith('/')) {
      const full = await $.process.run(['realpath', '--', path]).catch(() => null)
      if (full?.exitCode === 0 && full.stdout.trim()) path = full.stdout.trim()
    }
    mtimeMs = (await $.fs.stat(path)).mtimeMs
    if (isAuto && shownAt.get(path) === mtimeMs) return { result: `Already shown: ${path}.` }
    // The file may have changed since it was last shown: a new row loads it afresh.
    pictures.delete(path)
    png = await load($, path)
  } catch (error) {
    return { deny: String(error instanceof Error ? error.message : error) }
  }
  const dimensions = pngSize(png)
  if (!dimensions) return { deny: `${path} is not an image.` }
  if (png.length * 0.75 > MAX_BYTES) return { deny: `${path} is still over ${MAX_BYTES} bytes as a PNG.` }

  // A placed id names one row: the counter keeps two images in the same millisecond apart.
  const id = `img-${Date.now().toString(36)}-${++placedCount}`
  await update($, shown, list => [...list, { id, path, ...dimensions }].slice(-50))
  const placed = await $.ui.place({ id })
  if (placed.isPlaced) shownAt.set(path, mtimeMs)
  return placed.isPlaced
    ? { result: `Shown to the user: ${path}.` }
    : { deny: `Nothing can draw the image here: ${placed.reason}` }
}

// Image file names in a command and its output, `~` expanded.
async function imagePaths($: EngineInterface, text: string): Promise<string[]> {
  const words = text.split(/[\s"'`=<>|;&()]+/).filter(word => IMAGE.test(word) && !word.includes('://'))
  if (words.some(word => word.startsWith('~/')) && home === undefined) {
    home = (await $.process.run(['printenv', 'HOME'])).stdout.trim()
  }
  return [...new Set(words.map(word => (word.startsWith('~/') ? `${home}${word.slice(1)}` : word)))]
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: TOOL,
      description:
        'Shows an image (PNG, JPEG, WebP, GIF or BMP) to the user inline in the conversation, as a picture in their terminal. ' +
        'Images you read with the Read tool, and image files a Bash command of yours writes and names, are shown automatically; ' +
        'call this only for another image the user should see. You do not see the picture through this tool.',
      inputSchema: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Absolute path of the image file' } },
        required: ['path'],
      },
      isDeferred: false,
    })
    return next(e)
  })

  on('tool.run', { tool: `mcp__show-image__${TOOL}` }, ($, e) =>
    show($, String((e as { path?: unknown }).path ?? '')),
  )

  // An image Claude reads, the user sees too. The Read itself goes on whatever happens here.
  on('tool.call', { tool: 'Read' }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny === undefined && !ran.isError && IMAGE.test(e.file_path)) {
      await show($, e.file_path, true).catch(() => undefined)
    }
    return ran
  })

  // An image a command writes, such as a generated one saved with `curl -o`, the user sees too:
  // a file named in the command or its output and modified while it ran.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const started = Date.now() - 1000
    const ran = await next(e)
    if (ran.deny !== undefined || ran.isError) return ran
    const stdout = (ran.result as { stdout?: string } | undefined)?.stdout ?? ''
    let count = 0
    for (const path of await imagePaths($, `${e.command}\n${stdout}`)) {
      if (count >= MAX_PER_COMMAND) break
      const stat = await $.fs.stat(path).catch(() => undefined)
      if (stat?.kind !== 'file' || stat.mtimeMs < started) continue
      if ('result' in (await show($, path, true))) count++
    }
    return ran
  })

  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    if (e.props.plugin !== 'show-image' || e.surface !== 'terminal') return next(e)
    const one = (await read($, shown)).find(s => s.id === e.props.id)
    if (!one) return next(e)
    const { Box, Image, Link } = $.ui.resolve(e)
    const png = await load($, one.path)
    const size = cells(one, Math.max(1, (e.viewport?.columns ?? 80) - 4))
    // Under the picture, a link to its file: the Herdr app's image-view mod opens it large on Ctrl+click.
    return (
      <Box flexDirection="column">
        <Image source={{ png }} columns={size.columns} rows={size.rows} alt={one.path} />
        <Link href={`file://${encodeURI(one.path)}`} label="⤢ Open (Ctrl+click)" />
      </Box>
    )
  })
}
