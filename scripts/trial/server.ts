import {randomUUID} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {passwordHash} from '../../apps/api/src/auth/session.js'
import {openDatabase,transaction} from '../../apps/api/src/db/database.js'
import {makeServer} from '../../apps/api/src/server.js'
import trial from './experience.json' with {type:'json'}

// The distributable starts a separate, per-user database. Never open the workspace profile.
async function run(){
  const local=process.env.LOCALAPPDATA
  if(!local||process.platform!=='win32')throw Error('LOCALAPPDATA unavailable')
  const folder=join(local,'WorkOrderPlatform','Experience-0.2.8')
  mkdirSync(folder,{recursive:true})
  const db=openDatabase(join(folder,'orders.sqlite'))
  const app=makeServer(db,{web:true})
  app.addHook('onClose',async()=>db.close())
  try{
    if(!db.prepare('SELECT 1 FROM admin_accounts').get()){
      const hash=await passwordHash(trial.password)
      transaction(db,()=>{
        if(db.prepare('SELECT 1 FROM admin_accounts').get())return
        const id=randomUUID()
        db.prepare('INSERT INTO admin_accounts(admin_id,username,password_hash) VALUES(?,?,?)').run(id,trial.account,hash)
        db.prepare("INSERT INTO auth_events(event,admin_id) VALUES('CREATED',?)").run(id)
      })
    }
    const url=await app.listen({host:'127.0.0.1',port:0})
    // The launcher owns the input pipe. Closing it stops only this instance.
    process.stdin.once('end',()=>void app.close())
    process.stdin.resume()
    process.stdout.write(url+'\n')
  }catch(error){await app.close();throw error}
}
run().catch(error=>{console.error(error);process.exitCode=1})
