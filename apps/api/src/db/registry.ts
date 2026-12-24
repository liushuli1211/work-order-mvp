import type { components } from '@orders/contracts'
import { transaction, type Db } from './database.js'

export type Category=components['schemas']['OrderCategory']
// Only the two server-defined table pairs may appear in SQL. Each retains independent version numbers.
const registries={
  SINGLE:{versions:'registry_versions',definitions:'system_field_registry'},
  BULK:{versions:'bulk_registry_versions',definitions:'bulk_field_registry'}
} as const satisfies Record<Category,{versions:string,definitions:string}>
type Field = components['schemas']['FieldDefinition']
type Row = Omit<Field,'aliases'|'version'> & { aliases:string; version:number }

export function latestVersion(db: Db,category:Category='SINGLE'): number {
  return Number(db.prepare(`SELECT max(version) AS v FROM ${registries[category].versions}`).get()!.v)
}

export function readRegistry(db: Db, version:number|undefined=undefined, page=1, size=30,category:Category='SINGLE'): components['schemas']['RegistryPage'] | null {
  const {definitions}=registries[category]
  version??=latestVersion(db,category)
  const total = Number(db.prepare(`SELECT count(*) AS n FROM ${definitions} WHERE version=?`).get(version)!.n)
  if (!total) return null
  const rows = db.prepare(`SELECT version,header,logical_name,layer,state,data_type,blank_policy,aliases
    FROM ${definitions} WHERE version=? ORDER BY ordinal LIMIT ? OFFSET ?`).all(version,size,(page-1)*size)
  const items = (rows as Row[]).map(row => ({...row,version:String(row.version),aliases:JSON.parse(row.aliases) as string[]}))
  return {category,total, items, page, page_size:size}
}

/** Internal registry operation. No workbook parsing or changes to earlier definitions. */
export function registerHeaders(db: Db, headers: string[], operatorId: string,category:Category='SINGLE'): number {
  return transaction(db,()=>appendHeaders(db,headers,operatorId,category))
}

// Registration is part of the same transaction as a confirmed order file.
export function appendHeaders(db:Db,headers:string[],operatorId:string,category:Category){
  if(!db.isTransaction)throw Error('登记必须在事务内完成')
  if (!db.prepare("SELECT 1 FROM admin_accounts WHERE admin_id=? AND enabled=1 AND role='ADMIN'").get(operatorId)) {
    throw Error('须由有效 ADMIN 登记')
  }
  const {versions,definitions}=registries[category]
  const old = latestVersion(db,category)
  const fields = readRegistry(db,old,1,-1,category)!.items
  const known = new Set(fields.flatMap(f => [f.header,...f.aliases]))
  const normalized = headers.map(h => h.trim())
  if (normalized.some(h => !h) || new Set(normalized).size !== normalized.length) throw Error('表头为空或重名')
  if (fields.some(f=>f.layer==='SYSTEM' && normalized.includes(f.header))) throw Error('系统字段禁止由源列覆盖')
  const fresh = normalized.filter(h => !known.has(h))
  if (!fresh.length) return old
  const next = old + 1
  db.prepare(`INSERT INTO ${versions}(version,operator_id,reason) VALUES(?,?,?)`).run(next,operatorId,'登记待映射列')
  db.prepare(`INSERT INTO ${definitions}
    SELECT ?,ordinal,header,logical_name,layer,state,data_type,blank_policy,aliases
    FROM ${definitions} WHERE version=?`).run(next,old)
  const insert = db.prepare(`INSERT INTO ${definitions}
    (version,ordinal,header,logical_name,layer,state,data_type,blank_policy)
    VALUES(?,?,?,?,'EXTENSION','PENDING','TEXT','KEEP')`)
  for (const [idx, header] of fresh.entries()) {
    const ordinal = fields.length+1+idx
    insert.run(next,ordinal,header,'extension_'+ordinal)
  }
  return next
}
