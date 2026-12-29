// Node 24. Bind behind an HTTPS reverse proxy. Keep DB outside the website.
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'
const {ADMIN_KEY,DB_PATH,PORT=8080}=process.env
if(!DB_PATH||!ADMIN_KEY||ADMIN_KEY.length<32)throw Error('Set DB_PATH and ADMIN_KEY (32+ random characters)')
process.umask(0o077)
const db=new DatabaseSync(DB_PATH)
db.exec(`CREATE TABLE IF NOT EXISTS sections(id INTEGER PRIMARY KEY,name TEXT UNIQUE,key TEXT UNIQUE,rev INTEGER,state TEXT,original BLOB,data BLOB)`)
const list='SELECT id,name,rev,state FROM sections'
createServer(async(req,res)=>{
 res.setHeader('Access-Control-Allow-Origin',process.env.ORIGIN||'https://khri-pwd.github.io')
 res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type')
 res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS')
 res.setHeader('Access-Control-Expose-Headers','X-Version,X-State')
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const send=(code,value)=>{res.statusCode=code;res.end(typeof value==='string'||value instanceof Uint8Array?value:JSON.stringify(value))}
 try{
 if(req.method==='OPTIONS')return send(204,'')
 const url=new URL(req.url,'http://localhost'),q=url.searchParams,m=url.pathname.match(/^\/sections(?:\/(\d+))?$/)
 if(!m)return send(404,'Unknown route')
 const key=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1],admin=key===ADMIN_KEY
 if(!key)return send(401,'Access key required')
 const allowed=admin?db.prepare('SELECT id,name,rev,state,key FROM sections').all():db.prepare(list+' WHERE key=?').all(key)
 if(!admin&&!allowed.length)return send(403,'Invalid section key')
 const row=allowed.find(x=>String(x.id)===m[1])
 if(m[1]&&!row)return send(403,'Section access denied')
 if(req.method==='GET'){
 if(!row)return send(200,{admin,items:allowed})
 res.setHeader('X-Version',row.rev);res.setHeader('X-State',row.state)
 res.setHeader('Content-Type','application/octet-stream')
 return send(200,db.prepare('SELECT data FROM sections WHERE id=?').get(row.id).data)
 }
 if(req.method!=='POST'||!row&&!admin)return send(403,'Upload restricted')
 const chunks=[];let size=0
 for await(const chunk of req){size+=chunk.length;if(size>64*1024*1024)return send(413,'64 MiB limit');chunks.push(chunk)}
 const data=Buffer.concat(chunks)
 if(data.length<512||data.toString('ascii',0,15)!=='SQLite format 3'||data.toString('ascii',68,72)!=='GPKG')return send(400,'Expected a modern GeoPackage')
 if(!row){
 const name=q.get('name')?.trim()
 if(!name||name.length>150)return send(400,'Invalid section name')
 const item=db.prepare("INSERT OR IGNORE INTO sections(name,key,rev,state,original,data) VALUES(?,?,1,'New',?,?) RETURNING id,name,key,rev,state").get(name,randomBytes(32).toString('hex'),data,data)
 return item?send(201,item):send(409,'Section already uploaded')
 }
 const state=q.get('state')
 if(!['Draft','Complete'].includes(state))return send(400,'Invalid status')
 if(!admin&&row.state==='Complete')return send(403,'Completed section is locked')
 const result=db.prepare('UPDATE sections SET data=?,state=?,rev=rev+1 WHERE id=? AND rev=? AND rev=? RETURNING rev').get(data,state,row.id,row.rev,Number(q.get('rev')))
 return result?send(200,result):send(409,'Another save exists. Download your draft before refreshing.')
 }catch(e){send(500,'Unable to process request')}
}).listen(Number(PORT),'127.0.0.1')
