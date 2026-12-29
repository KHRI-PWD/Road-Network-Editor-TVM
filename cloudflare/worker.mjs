const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))
const reply=(body,status=200,headers={})=>new Response(body,{status,headers:{'Access-Control-Allow-Origin':'https://khri-pwd.github.io','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'X-Section-Key, Content-Type','Access-Control-Expose-Headers':'X-Version, X-State','Access-Control-Max-Age':'600','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',...headers}})
const json=value=>reply(JSON.stringify(value),200,{'Content-Type':'application/json'})
const adminHash='69026eceb5e197b24d868334125352ddc09059c7401a53097af362899224d645'
export default {async fetch(req,{DB}){
 const u=new URL(req.url),m=u.pathname.match(/^\/sections(?:\/(\d+|[a-f0-9]{32}))?$/)
 if(!m)return reply('Unknown route',404)
 if(req.method==='OPTIONS')return reply(null,204)
 const id=m[1],token=req.headers.get('X-Section-Key'),q=u.searchParams
 if(!/^[a-f0-9]{64}$/.test(token||''))return reply('Forbidden',403)
 const admin=await hash(token)===adminHash
 const stmt=(s,...args)=>args.length?DB.prepare(s).bind(...args):DB.prepare(s)
 if(admin&&req.method==='POST'&&q.has('init')){
 await DB.batch([stmt('CREATE TABLE IF NOT EXISTS sections(id TEXT PRIMARY KEY,name TEXT UNIQUE NOT NULL,key TEXT UNIQUE NOT NULL,rev INTEGER NOT NULL,state TEXT NOT NULL,version TEXT UNIQUE NOT NULL)'),stmt('CREATE TABLE IF NOT EXISTS chunks(version TEXT,part INTEGER,data BLOB,PRIMARY KEY(version,part))')])
 return json({ready:true})
 }
 if(req.method==='GET'&&!id){
 const {results}=await (admin?stmt('SELECT id,name,key,rev,state FROM sections ORDER BY name'):stmt('SELECT id,name,rev,state FROM sections WHERE key=?',token)).all()
 if(!results.length&&!admin)return reply('Access denied',403)
 return json({admin,items:results})
 }
 if(req.method==='GET'){
 const {results}=await stmt('SELECT s.rev,s.state,c.data FROM sections s JOIN chunks c ON c.version=s.version WHERE s.id=? AND (s.key=? OR ?=1) ORDER BY c.part',id,token,+admin).all()
 if(!results.length)return reply('Access denied',403)
 return reply(new Blob(results.map(r=>new Uint8Array(r.data))),200,{'Content-Type':'application/octet-stream','X-Version':String(results[0].rev),'X-State':results[0].state})
 }
 if(req.method!=='POST'||(!admin&&!id))return reply('Forbidden',403)
 const importing=admin&&id&&q.has('import'),existing=id?await stmt('SELECT name,rev,state FROM sections WHERE id=? AND (key=? OR ?=1)',id,token,+admin).first():null
 if(id&&!existing&&!importing||!admin&&existing?.state==='Complete')return reply('Section locked',403)
 if(importing&&existing||existing&&existing.rev!==Number(q.get('rev')))return reply('Refresh before saving',409)
 const name=existing?.name||q.get('name')?.trim(),state=id?q.get('state'):'New',rev=importing?Number(q.get('rev')):(existing?.rev||0)+1
 if(!name||name.length>120||!Number.isSafeInteger(rev)||rev<1||!(existing?['Complete','Draft']:['New','Draft','Complete']).includes(state))return reply('Invalid metadata',400)
 const key=importing?req.headers.get('X-Import-Key'):hex(crypto.getRandomValues(new Uint8Array(32)))
 if(!/^[a-f0-9]{64}$/.test(key||''))return reply('Invalid key',400)
 const target=id||(await hash(name)).slice(0,32),version=crypto.randomUUID()
 if(+req.headers.get('Content-Length')>16777216)return reply('16 MiB limit',413)
 const bytes=await req.arrayBuffer()
 if(bytes.byteLength<512||bytes.byteLength>16777216||String.fromCharCode(...new Uint8Array(bytes,68,4))!=='GPKG')return reply('Invalid GeoPackage',400)
 const batch=[existing?stmt('UPDATE sections SET version=?,state=?,rev=? WHERE id=? AND rev=?',version,state,rev,target,existing.rev):stmt('INSERT OR IGNORE INTO sections VALUES(?,?,?,?,?,?)',target,name,key,rev,state,version)]
 for(let i=0;i<bytes.byteLength;i+=900000)batch.push(stmt('INSERT INTO chunks SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM sections WHERE version=?)',version,i,bytes.slice(i,i+900000),version))
 if(existing)batch.push(stmt('DELETE FROM chunks WHERE version NOT IN (SELECT version FROM sections)'))
 const [saved]=await DB.batch(batch)
 if(!saved.meta.changes)return reply('Conflicting change. Download before refreshing.',409)
 return json({id:target,name,rev,state,key:admin&&!existing?key:undefined})
}}
