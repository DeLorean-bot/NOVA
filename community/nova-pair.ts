// Authentication is a single-use 244-bit device secret, not a session JWT.
// The public QR never contains it. Only the approved server-side identity is used.
const base=Deno.env.get('SUPABASE_URL')!
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'authorization, apikey, x-client-info, content-type, x-supabase-api-version','access-control-allow-methods':'POST, OPTIONS','cache-control':'no-store'}
const reply=(data:object,status=200)=>Response.json(data,{status,headers:cors})
async function post(path:string,body:object){
  const response=await fetch(base+path,{method:'POST',headers:{apikey:key,authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(7000)})
  if(!response.ok)throw Error('provider')
  return await response.json()
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:cors})
  if(req.method!=='POST'||Number(req.headers.get('content-length'))>512)return reply({error:'bad_request'},400)
  try{
    const {secret}=await req.json()
    if(typeof secret!=='string'||!/^[a-f0-9-]{72}$/.test(secret))return reply({error:'invalid'},400)
    const user=await post('/rest/v1/rpc/nova_device_claim',{device_secret:secret})
    if(!user?.id||!user.email)return reply({error:'expired'},403)
    const link=await post('/auth/v1/admin/generate_link',{type:'magiclink',email:user.email})
    if(link.id!==user.id||!link.hashed_token||link.email!==user.email)return reply({error:'retry'},409)
    return reply({token:link.hashed_token})
  }catch{return reply({error:'unavailable'},503)}
})
