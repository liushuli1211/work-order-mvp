import { localModelVault } from './assistant/localKey.js'
import { dingDirectory } from './mappings/directory.js'
import { openDatabase } from './db/database.js'
import { makeServer } from './server.js'
import { deepSeek } from './assistant/deepseek.js'

const db=openDatabase()
// Explicit process-only demo opt-in. Never read a general purpose API key or ship one with the offline build.
const demoKey={value:process.env.ORDER_DEMO_DEEPSEEK_KEY?.trim()??''}
delete process.env.ORDER_DEMO_DEEPSEEK_KEY
const appKey=process.env.ORDER_DING_APP_KEY?.trim(),appSecret=process.env.ORDER_DING_APP_SECRET?.trim()
delete process.env.ORDER_DING_APP_KEY
delete process.env.ORDER_DING_APP_SECRET
const directory=appKey&&appSecret?dingDirectory(appKey,appSecret):undefined
const app=makeServer(db,{directory,connectDirectory:directory?undefined:dingDirectory,web:!process.execArgv.includes('--watch'),analyst:deepSeek(),demoKey,modelVault:localModelVault(db)})
app.addHook('onClose',async()=>db.close())
for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal, ()=>void app.close())
try {
  const url=await app.listen({host:'127.0.0.1',port:Number(process.env.PORT??3210)})
  console.log('本地工单平台',url)
} catch(error) {
  console.error(error)
  await app.close()
  process.exitCode=1
}
