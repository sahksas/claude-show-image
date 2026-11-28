import { expect, test } from 'claude-code/testing'

// A 1000x500 PNG's signature and IHDR chunk, base64: all the mod reads of the file.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAA+gAAAH0CAYAAACuKAct'
const stat = (size: number, mtimeMs = 0) => ({ value: { kind: 'file' as const, size, mtimeMs, isLink: false } })
const ran = (stdout: string, exitCode = 0) => ({
  value: { exitCode, stdout, stderr: exitCode ? 'convert: no decode delegate' : '', isStdoutTruncated: false, isStderrTruncated: false },
})

test('a shown PNG is placed in the conversation as an Image', async ($, on) => {
  on('tool.register', (_, e) => ({ value: { tool: `mcp__show-image__${e.name}` } }))
  on('fs.stat', () => stat(33))
  on('fs.read', () => ({ value: { base64: PNG } }))
  let id = ''
  on('ui.place', (_, e) => {
    id = e.id
    return { value: { isPlaced: true, requestId: 'r1' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const call = await $.tool.call({ tool: 'mcp__show-image__show_image', path: '/tmp/a.png' })
  expect(call.result).toBe('Shown to the user: /tmp/a.png.')

  const ui = await $.ui.mount({ plugin: 'show-image', surface: 'terminal', component: 'Placed', props: { id, plugin: 'show-image' } })
  const image = await ui.find({ type: 'Image' })
  expect(image?.props.columns).toBe(76)
  expect(image?.props.rows).toBe(19)
  await ui.unmount()
})

test('a JPEG is converted to PNG and shown', async ($, on) => {
  on('tool.register', (_, e) => ({ value: { tool: `mcp__show-image__${e.name}` } }))
  on('fs.stat', () => stat(4))
  on('fs.read', () => ({ value: { base64: '/9j/4A==' } }))
  const commands: string[][] = []
  on('process.run', (_, e) => {
    commands.push([...e.argv])
    return ran(PNG)
  })
  on('ui.place', () => ({ value: { isPlaced: true, requestId: 'r1' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const call = await $.tool.call({ tool: 'mcp__show-image__show_image', path: '/tmp/a.jpg' })
  expect(call.result).toBe('Shown to the user: /tmp/a.jpg.')
  expect(commands[0]?.[4]).toBe('/tmp/a.jpg')
})

test('a file that cannot be converted is refused', async ($, on) => {
  on('tool.register', (_, e) => ({ value: { tool: `mcp__show-image__${e.name}` } }))
  on('fs.stat', () => stat(4))
  on('fs.read', () => ({ value: { base64: 'R0lGOA==' } }))
  on('process.run', () => ran('', 1))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const call = await $.tool.call({ tool: 'mcp__show-image__show_image', path: '/tmp/a.gif' })
  expect(call.isError).toBe(true)
  expect(call.text).toContain('cannot convert /tmp/a.gif to PNG')
})

test('an image Claude reads is shown too, and other files are not', async ($, on) => {
  on('tool.register', (_, e) => ({ value: { tool: `mcp__show-image__${e.name}` } }))
  on('fs.stat', () => stat(33))
  on('fs.read', () => ({ value: { base64: PNG } }))
  const placed: string[] = []
  on('ui.place', (_, e) => {
    placed.push(e.id)
    return { value: { isPlaced: true, requestId: 'r1' } }
  })
  on('tool.call', () => ({ result: {} }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'Read', file_path: '/tmp/notes.md' })
  expect(placed.length).toBe(0)
  await $.tool.call({ tool: 'Read', file_path: '/tmp/shot.png' })
  expect(placed.length).toBe(1)
})

test('an image a command writes is shown, and one it only names is not', async ($, on) => {
  on('tool.register', (_, e) => ({ value: { tool: `mcp__show-image__${e.name}` } }))
  on('fs.stat', (_, e) => stat(33, e.path === '/tmp/new.png' ? Date.now() : 0))
  on('fs.read', () => ({ value: { base64: PNG } }))
  const placed: string[] = []
  on('ui.place', (_, e) => {
    placed.push(e.id)
    return { value: { isPlaced: true, requestId: 'r1' } }
  })
  on('tool.call', () => ({ result: { stdout: 'saved /tmp/new.png', stderr: '' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'ls /tmp/old.png' })
  expect(placed.length).toBe(1)
})

test('an image saved and then read is shown once, until it changes', async ($, on) => {
  on('tool.register', (_, e) => ({ value: { tool: `mcp__show-image__${e.name}` } }))
  let mtimeMs = Date.now()
  on('fs.stat', () => stat(33, mtimeMs))
  on('fs.read', () => ({ value: { base64: PNG } }))
  const placed: string[] = []
  on('ui.place', (_, e) => {
    placed.push(e.id)
    return { value: { isPlaced: true, requestId: 'r1' } }
  })
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'curl -o /tmp/cat.png https://example.com/cat.png' })
  await $.tool.call({ tool: 'Read', file_path: '/tmp/cat.png' })
  expect(placed.length).toBe(1)
  mtimeMs += 5000
  await $.tool.call({ tool: 'Read', file_path: '/tmp/cat.png' })
  expect(placed.length).toBe(2)
})
