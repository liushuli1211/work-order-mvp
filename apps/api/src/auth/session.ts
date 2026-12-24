import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import type { components } from '@orders/contracts'
import { transaction, type Db } from '../db/database.js'

export type Session = components['schemas']['AdminSession']
type Login = components['schemas']['LoginResult']
type Account = { admin_id:string; username:string; password_hash:string; enabled:number; role:string }
const ttl = 30 * 60 * 1000
const derive = (password:string, salt:Buffer) => new Promise<Buffer>((resolve,reject) => {
  scrypt(password,salt,64,{N:65536,r:8,p:2,maxmem:128*1024*1024}, (err,key) => err ? reject(err) : resolve(key))
})
const keyFor = (token:string) => createHash('sha256').update(token).digest('hex')
function audit(db: Db, event: string, id: string|null) {
  db.prepare('INSERT INTO auth_events(event,admin_id) VALUES (?,?)').run(event,id)
}

export async function passwordHash(password:string){
  const salt = randomBytes(16)
  return 'scrypt-v1:' + salt.toString('hex') + ':' + (await derive(password,salt)).toString('hex')
}

export async function initAdmin(db:Db,password:string,reset=false) {
  if (password.trim().length<14 || password.length>256) throw Error('初始化口令长度需为 14 至 256 位')
  const hash = await passwordHash(password)
  return transaction(db, () => {
    const previous = db.prepare("SELECT admin_id FROM admin_accounts WHERE username='ADMIN'").get()
    if (previous && !reset) throw Error('ADMIN 已存在，请勿重复初始化')
    if (!previous && reset) throw Error('尚未初始化 ADMIN')
    const id = previous ? String(previous.admin_id) : randomUUID()
    if (previous) {
      db.prepare('UPDATE admin_accounts SET password_hash=? WHERE admin_id=?').run(hash,id)
      db.prepare('UPDATE admin_sessions SET revoked_at=? WHERE admin_id=? AND revoked_at IS NULL').run(Date.now(),id)
    } else {
      db.prepare("INSERT INTO admin_accounts(admin_id,username,password_hash) VALUES (?,'ADMIN',?)").run(id,hash)
    }
    audit(db,previous?'RESET':'CREATED',id)
    return id
  })
}

export async function login(db:Db, username:string, password:string, now:number):Promise<Login | 401 | 403> {
  const account = db.prepare('SELECT * FROM admin_accounts WHERE username=?').get(username) as Account|undefined
  const [format,salt,expected] = account?.password_hash.split(':') ?? ['', '00'.repeat(16),'00'.repeat(64)]
  const candidate = await derive(password,Buffer.from(salt,'hex'))
  if (!account || format!=='scrypt-v1' || !timingSafeEqual(candidate,Buffer.from(expected,'hex'))) {
    audit(db,'DENIED',null)
    return 401
  }
  return transaction(db, ():Login | 403 => {
    const current = db.prepare("SELECT 1 FROM admin_accounts WHERE admin_id=? AND enabled=1 AND role='ADMIN' AND password_hash=?")
      .get(account.admin_id,account.password_hash)
    if (!current) {
      audit(db,'DENIED',account.admin_id)
      return 403
    }
    const token = randomBytes(32).toString('base64url')
    db.prepare('DELETE FROM admin_sessions WHERE expires_at<=?').run(now)
    db.prepare('INSERT INTO admin_sessions(token_hash,admin_id,created_at,expires_at) VALUES (?,?,?,?)')
      .run(keyFor(token),account.admin_id,now,now+ttl)
    audit(db,'LOGIN',account.admin_id)
    return {admin_id:account.admin_id,username:account.username,role:'ADMIN',
      expires_at:new Date(now+ttl).toISOString(),token_type:'Bearer',access_token:token}
  })
}

export function authorize(db: Db, header: string | undefined, now: number): Session | 401 | 403 {
  const token = /^Bearer ([\w-]{43})$/i.exec(header??'')?.[1]
  if (!token) return 401
  const row = db.prepare(`SELECT a.admin_id,a.username,a.role,a.enabled,s.expires_at
    FROM admin_sessions s JOIN admin_accounts a USING(admin_id)
    WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>?`).get(keyFor(token),now)
  if (!row) return 401
  if (row.role!=='ADMIN' || !row.enabled) return 403
  return {admin_id:String(row.admin_id),username:String(row.username),role:'ADMIN',
    expires_at:new Date(Number(row.expires_at)).toISOString()}
}
export function logout(db:Db, header:string, user:Session, now:number) {
  transaction(db, () => {
    db.prepare('UPDATE admin_sessions SET revoked_at=? WHERE token_hash=? AND admin_id=?').run(now,keyFor(header.slice(7)),user.admin_id)
    audit(db,'LOGOUT',user.admin_id)
  })
}
