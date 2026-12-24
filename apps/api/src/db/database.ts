import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { dataDir, root } from '../paths.js'

export type Db = DatabaseSync

/** Synchronous by design. A rejected constraint at COMMIT also rolls back all writes. */
export function transaction<T>(db: Db, body: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = body()
    if (result instanceof Promise) throw Error('事务内不能等待异步操作')
    db.exec('COMMIT')
    return result
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  }
}

export function migrate(db: Db) {
  const dir = join(root, 'db/migrations')
  const files = readdirSync(dir).filter(name => /^\d{3}_.+\.sql$/.test(name)).sort()
  transaction(db, () => {
    db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT`)
    const applied = db.prepare('SELECT name,checksum FROM schema_migrations ORDER BY name').all()
    if (applied.some((v, i) => v.name !== files[i])) throw Error('迁移顺序或文件不匹配')
    for (const [index,name] of files.entries()) {
      const sql = readFileSync(join(dir, name),'utf8').replaceAll('\r\n','\n')
      const sum = createHash('sha256').update(sql).digest('hex')
      if (applied[index]) {
        if (applied[index].checksum !== sum) throw Error('已执行迁移被改写 ' + name)
        continue
      }
      db.exec(sql)
      db.prepare('INSERT INTO schema_migrations(name,checksum) VALUES (?,?)').run(name, sum)
    }
    if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('存在失效的外键引用')
  })
}

export function openDatabase(file?: string): Db {
  if (!file) mkdirSync(dataDir(), {recursive:true, mode:0o700})
  const db = new DatabaseSync(file ?? join(dataDir(), 'orders.sqlite'), { enableForeignKeyConstraints:true })
  try {
    db.exec('PRAGMA busy_timeout=4000; PRAGMA recursive_triggers=ON;')
    migrate(db)
    return db
  } catch (e) {
    db.close()
    throw e
  }
}
