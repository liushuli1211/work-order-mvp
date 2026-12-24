import {openDatabase} from '../apps/api/src/db/database.js'
import {insertLocalOrders} from './local-orders.js'

if((process.env.ORDER_PROFILE||'demo')!=='demo')throw Error('只允许本机演示库')
const db=openDatabase()
try {
  console.log('本机新增虚拟工单',insertLocalOrders(db))
} finally {db.close()}
