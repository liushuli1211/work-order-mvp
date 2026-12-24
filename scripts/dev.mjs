import { spawn } from 'node:child_process'
const start = (...args) => spawn(process.execPath, args, { stdio: 'inherit' })
const api = start('--watch', '--import', 'tsx', 'apps/api/src/main.ts')
const ui = start('node_modules/vite/bin/vite.js', 'apps/web')
let closing = false
function stop(code) {
  if (closing) return
  closing = true
  for (const p of [api, ui]) if (p.exitCode === null) p.kill()
  process.exitCode = code ?? 0
}
for (const p of [api, ui]) p.once('exit', stop)
for (const sig of ['SIGTERM','SIGINT']) process.once(sig, () => stop(0))
