import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

export const root = fileURLToPath(new URL('../../../', import.meta.url))
export function dataDir() {
  const profile = process.env.ORDER_PROFILE || 'demo'
  if (!/^(demo|test-[a-zA-Z0-9-]+)$/.test(profile)) throw Error('仅允许本地演示或隔离测试目录')
  return join(root,'var',profile)
}
