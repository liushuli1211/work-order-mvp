import { randomBytes } from 'node:crypto'
import { windowsVault } from './windowsVault.js'
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { openDatabase } from './db/database.js'
import { initAdmin } from './auth/session.js'
import { dataDir } from './paths.js'

const command=process.argv[2]
const db=openDatabase()
const credentialPath=join(dataDir(),'demo-admin.dpapi')
// Only the optional Windows demo uses a locally recoverable random credential.
// No secrets travel in command-line arguments or are returned by HTTP.
try {
  if (command==='migrate') {
    console.log('本地迁移已核对', db.prepare('SELECT name FROM schema_migrations ORDER BY name').all())
  } else if (command==='demo-init') {
    if(existsSync(credentialPath)) throw Error('演示配置已存在，拒绝覆盖')
    const value=randomBytes(18).toString('base64url')
    const encrypted=windowsVault('protect',value)
    if(!encrypted || windowsVault('reveal',encrypted)!==value) throw Error('本机口令保管检查未通过')
    await initAdmin(db,value)
    writeFileSync(credentialPath,encrypted,{flag:'wx',mode:0o600})
    console.log('演示 ADMIN 已生成，凭据仅供本机 Windows 用户查看。')
  } else if(command==='show') {
    if (!process.stdout.isTTY || !existsSync(credentialPath)) throw Error('仅可在本机交互终端查看已初始化的 Windows 演示凭据')
    console.log('ADMIN    '+windowsVault('reveal',readFileSync(credentialPath,'utf8')))
  } else if (command==='init' || command==='reset') {
    const supplied = process.env.ADMIN_INIT_PASSWORD
    if (!supplied && !process.stdout.isTTY) throw Error('非交互模式需提供 ADMIN_INIT_PASSWORD')
    const password = supplied ?? randomBytes(18).toString('base64url')
    await initAdmin(db,password,command==='reset')
    if (existsSync(credentialPath)) unlinkSync(credentialPath)
    console.log('本地 ADMIN 已就绪。')
    if (!supplied) console.log('仅本次显示，请妥善保存登录口令',password)
  } else throw Error('未知指令')
} finally {
  db.close()
}
