import { openDatabase } from '../../apps/api/dist/db/database.js'
import { initAdmin } from '../../apps/api/dist/auth/session.js'
import { makeServer } from '../../apps/api/dist/server.js'
const db=openDatabase(':memory:')
await initAdmin(db,process.env.W1_E2E_PASSWORD)
const app=makeServer(db,{web:true})
await app.listen({host:'127.0.0.1',port:31847})
