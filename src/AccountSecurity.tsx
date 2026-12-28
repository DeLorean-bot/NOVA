import { useState,useEffect,useRef } from 'react'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { getLanguage } from './i18n'

const l=(ru:string,en:string)=>getLanguage()==='en'?en:ru
const hex=(bytes:Uint8Array)=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')
// Enable only after the pairing endpoint and recovery procedures are live.
export const pairingEnabled=false
export const enrollmentEnabled=false
const tag='nova-login:'
const unavailable=()=>l('Сервис QR-входа недоступен. Войдите по почте.','QR service unavailable. Sign in with email.')
export function PairLogin({client}:{client:SupabaseClient}){
  const [qr,setQr]=useState('')
  const [match,setMatch]=useState('')
  const [error,setError]=useState('')
  const [attempt,refresh]=useState(0)
  const [pending,setPending]=useState<{token:string;name:string}>()
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    let live=true,timer=0
    const secret=hex(crypto.getRandomValues(new Uint8Array(32)))
    async function poll(){
      const {data,error}=await client.functions.invoke('nova-pair',{body:{secret,ticket}})
      if(!live)return
      if(error||!data)throw Error()
      if(data.token){setPending(data);return}
      if(!ticket){
        ticket=data.ticket
        const id=data.id
        const image=await import('qrcode').then(q=>q.default.toDataURL(tag+id+':'+ticket,{width:440,margin:4}))
        if(!live)return
        setQr(image);setMatch(id.slice(0,6).toUpperCase())
      }
      timer=window.setTimeout(()=>void poll().catch(fail),2400)
    }
    let ticket=''
    function fail(){if(live)setError(unavailable())}
    void poll().catch(fail)
    const timeout=setTimeout(()=>{
      live=false;clearTimeout(timer);setPending(undefined);setError(l('Время истекло. Создайте новый код.','Expired. Request another code.'))
    },120000)
    return ()=>{live=false;clearTimeout(timer);clearTimeout(timeout)}
  },[client,attempt])
  if(error)return <><p role="alert">{error}</p><button onClick={()=>{setError('');setQr('');setPending(undefined);refresh(n=>n+1)}}>{l('Обновить код','Refresh code')}</button></>
  if(pending)return <button className="entry-primary" disabled={busy} onClick={async()=>{
    setBusy(true)
    try{
      const {error}=await client.auth.verifyOtp({token_hash:pending.token,type:'email'})
      if(error)throw error
    }catch{setError(unavailable())}finally{setBusy(false)}
  }}>{l('Войти как ','Sign in as ')}{pending.name}</button>
  return qr?<><p>{l('В профиле NOVA на телефоне выберите «Войти на компьютере» и сверьте код.','In your phone profile choose “Sign in on computer” and check the code.')}</p><img className="entry-qr" src={qr} alt="QR"/><b>{match}</b></>:<p>{l('Получаем код…','Requesting code…')}</p>
}

function Scanner({onRead}:{onRead:(code:string)=>void}){
  const video=useRef<HTMLVideoElement>(null)
  const [error,setError]=useState(false)
  useEffect(()=>{
    let alive=true,stream:MediaStream|undefined,timer=0
    async function scan(){
      const decode=(await import('jsqr')).default
      if(!alive)return
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false})
      if(!alive){stream.getTracks().forEach(t=>t.stop());return}
      const v=video.current!
      v.srcObject=stream
      await v.play()
      if(!alive)return
      const canvas=document.createElement('canvas')
      const ctx=canvas.getContext('2d',{willReadFrequently:true})!
      timer=window.setInterval(()=>{
        if(!v.videoWidth)return
        canvas.width=480;canvas.height=480*v.videoHeight/v.videoWidth
        ctx.drawImage(v,0,0,480,canvas.height)
        const result=decode(ctx.getImageData(0,0,480,canvas.height).data,480,canvas.height)
        if(result&&/^nova-login:[a-f0-9]{64}:[a-zA-Z0-9._-]{70,500}$/.test(result.data))onRead(result.data.slice(tag.length))
      },220)
    }
    void scan().catch(()=>setError(true))
    return ()=>{alive=false;clearInterval(timer);stream?.getTracks().forEach(t=>t.stop())}
  },[onRead])
  return error?<p>{l('Разрешите доступ к камере.','Allow camera access.')}</p>:<video ref={video} playsInline muted/>
}

export function AccountSecurity({client,user}:{client:SupabaseClient;user:User}){
  const [setup,setSetup]=useState<{id:string;qr:string;secret:string}>()
  const [scan,setScan]=useState('')
  const [msg,setMsg]=useState('')
  const [busy,setBusy]=useState(false)
  const verified=user.factors?.find(f=>f.factor_type==='totp'&&f.status==='verified')
  const mfa=client.auth.mfa
  async function run(job:()=>Promise<void>){
    setBusy(true);setMsg('')
    try{await job()}catch{setMsg(l('Не удалось подтвердить действие. Проверьте код и соединение.','Could not confirm. Check the code and connection.'))}finally{setBusy(false)}
  }
  return <div className="nova-security ym-hide-content">
    {verified?<span>Google Authenticator ✓</span>:!enrollmentEnabled?<span>Google Authenticator · {l("Скоро","Coming soon")}</span>:setup?<form onSubmit={e=>{
      e.preventDefault()
      const code=String(new FormData(e.currentTarget).get('code'))
      void run(async()=>{
        const result=await mfa.challengeAndVerify({factorId:setup.id,code})
        if(result.error)throw result.error
        setSetup(undefined);setMsg(l('Двухэтапный вход включён.','Two-step sign-in enabled.'))
      })
    }}>
      <p>{l('Сохраните ключ в Google Authenticator. При следующем входе понадобятся пароль и код.','Save the key in Google Authenticator. Future logins require your password and a code.')}</p>
      <img src={setup.qr} alt="Google Authenticator"/><code>{setup.secret}</code>
      <input required name="code" aria-label="Google Authenticator" placeholder="000000" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}/>
      <button disabled={busy}>{l('Подтвердить','Confirm')}</button>
      <button disabled={busy} type="button" onClick={()=>{void mfa.unenroll({factorId:setup.id});setSetup(undefined)}}>{l('Отмена','Cancel')}</button>
    </form>:<button type="button" disabled={busy} onClick={()=>void run(async()=>{
      const list=await mfa.listFactors()
      if(list.error)throw list.error
      for(const f of list.data.all)if(f.status==='unverified'&&f.factor_type==='totp'&&f.friendly_name==='NOVA')await mfa.unenroll({factorId:f.id})
      const {data,error}=await mfa.enroll({factorType:'totp',friendlyName:'NOVA',issuer:'NOVA'})
      if(error)throw error
      setSetup({id:data.id,qr:data.totp.qr_code,secret:data.totp.secret})
    })}>{l('Подключить Google Authenticator','Connect Google Authenticator')}</button>}
    {pairingEnabled&&!window.kadr&&(!scan?<button type="button" onClick={()=>{setMsg('');setScan('camera')}}>{l('Войти на компьютере','Sign in on computer')}</button>:<>
      {scan==='camera'?<Scanner onRead={setScan}/>:<>
        <p>{l('Подтверждайте вход только на своём компьютере. Код совпадает?','Only approve your own computer. Same code?')} <b>{scan.slice(0,6).toUpperCase()}</b></p>
        <button disabled={busy} onClick={()=>void run(async()=>{
          const {data,error}=await client.functions.invoke('nova-pair',{body:{approve:scan.slice(65)}})
          if(error||!data?.ok)throw Error()
          setScan('');setMsg(l('Завершите вход на компьютере.','Finish on the computer.'))
        })}>{l('Разрешить вход','Approve sign-in')}</button>
      </>}
      <button disabled={busy} onClick={()=>setScan('')}>{l('Отмена','Cancel')}</button>
    </>)}
    {msg&&<p role="status">{msg}</p>}
  </div>
}
