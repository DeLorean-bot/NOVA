import { useState,useEffect,useRef } from 'react'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { getLanguage } from './i18n'

const l=(ru:string,en:string)=>getLanguage()==='en'?en:ru
export const pairingEnabled=true
export const enrollmentEnabled=false
const tag='nova-login:'
const unavailable=()=>l('Не удалось войти. Создайте новый код или войдите по почте.','Create another code or sign in with email.')
const format=(s:string)=>s.match(/.{1,4}/g)?.join(' ')||''
export function PairLogin({client}:{client:SupabaseClient}){
  const [request,setRequest]=useState<{image:string;code:string;pin:string;secret:string}>()
  const [error,setError]=useState('')
  const [attempt,refresh]=useState(0)
  const [pending,setPending]=useState('')
  const [busy,setBusy]=useState(false)
  const [left,setLeft]=useState(120)
  useEffect(()=>{
    let live=true,timer=0,secret='',expires=Date.now()+120000,failures=0
    const cancel=()=>{if(secret)void Promise.resolve(client.rpc('nova_device_status',{device_secret:secret,cancel_login:true})).catch(()=>{})}
    function fail(){
      if(!live)return
      live=false;clearTimeout(timer);cancel()
      setError(unavailable())
    }
    async function poll(){
      if(!live)return
      if(!document.hidden){
        const {data,error}=await client.rpc('nova_device_status',{device_secret:secret})
        if(!live)return
        if(error){if(++failures>2)fail()}
        else if(data?.name){setPending(data.name);return}
        else if(!data?.pending){fail();return}
        else failures=0
      }
      timer=window.setTimeout(()=>void poll().catch(fail),2200)
    }
    async function open(){
      const {data,error}=await client.rpc('nova_device_open',{platform_name:window.kadr?'Windows':'Android'})
      if(error||!data?.secret||!/^[A-F0-9]{12}$/.test(data.code))throw Error()
      secret=data.secret
      if(!live){cancel();return}
      const image=await import('qrcode').then(q=>q.default.toDataURL(tag+data.code,{width:464,margin:4}))
      if(!live)return
      setRequest({image,secret,code:data.code,pin:data.pin})
      timer=window.setTimeout(()=>void poll().catch(fail),1600)
    }
    void open().catch(fail)
    const clock=window.setInterval(()=>{
      if(!live)return
      const seconds=Math.max(0,Math.ceil((expires-Date.now())/1000))
      setLeft(seconds)
      if(!seconds){fail();setError(l('Код истёк. Создайте новый.','Code expired. Generate a new one.'))}
    },1000)
    return ()=>{live=false;clearTimeout(timer);clearInterval(clock);cancel()}
  },[client,attempt])
  if(error)return <><p role="alert">{error}</p><button className="entry-primary" onClick={()=>{setRequest(undefined);setLeft(120);setError('');setPending('');refresh(n=>n+1)}}>{l('Обновить код','Refresh code')}</button></>
  if(!request)return <p role="status">{l('Создаём одноразовый код…','Creating a one-time code…')}</p>
  if(pending)return <><p>{l('Проверьте, что это ваша почта.','Make sure this is your email.')}</p><button className="entry-primary" disabled={busy} onClick={async()=>{
    setBusy(true)
    try{
      const {data,error}=await client.functions.invoke('nova-pair',{body:{secret:request.secret}})
      if(error||!data?.token)throw Error()
      if((await client.auth.verifyOtp({token_hash:data.token,type:'email'})).error)throw Error()
    }catch{setError(unavailable())}finally{setBusy(false)}
  }}>{l('Войти как ','Sign in as ')}{pending}</button></>
  return <div className="nova-pair">
    <p>{l('На другом устройстве откройте настройки аккаунта NOVA → «Вход на другом устройстве».','On your signed-in device, open NOVA account settings → Sign in on another device.')}</p>
    <img className="entry-qr" src={request.image} alt={l('Одноразовый QR-код для входа','One-time sign-in QR code')}/>
    <strong>{format(request.code)}</strong>
    <p>{l('Сканируйте QR или введите код вручную. Никому не пересылайте его.','Scan or enter this code manually. Never forward it.')}</p>
    <div>{l('Сверьте','Match')} <b>{request.pin}</b> · {Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</div>
  </div>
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
        if(result&&/^nova-login:[A-F0-9]{12}$/.test(result.data))onRead(result.data.slice(tag.length))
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
    {pairingEnabled&&!verified&&!user.app_metadata?.nova_admin&&(!scan?<button type="button" onClick={()=>{setMsg('');setScan(window.kadr?'manual':'camera')}}>{l('Вход на другом устройстве','Sign in on another device')}</button>:<>
      {scan==='camera'?<><Scanner onRead={setScan}/><button onClick={()=>setScan('manual')}>{l('Ввести код вручную','Enter code manually')}</button></>:scan==='manual'?
        <form onSubmit={e=>{e.preventDefault();const code=String(new FormData(e.currentTarget).get('code')).replace(/\s/g,'').toUpperCase();if(/^[A-F0-9]{12}$/.test(code)){setMsg('');setScan(code)}else setMsg(l('Введите все 12 символов.','Enter all 12 characters.'))}}>
          <input name="code" required aria-label={l('Код с другого устройства','Device code')} autoComplete="off" placeholder="0000 0000 0000" maxLength={16}/>
          <button type="submit">{l('Проверить код','Check code')}</button>
        </form>:<ApproveDevice client={client} code={scan} done={()=>{setScan('');setMsg(l('Завершите вход на новом устройстве.','Finish sign-in on your other device.'))}}/>}
      <button type="button" onClick={()=>{setScan('');setMsg('')}}>{l('Отмена','Cancel')}</button>
    </>)}
    {msg&&<p role="status">{msg}</p>}
  </div>
}

function ApproveDevice({client,code,done}:{client:SupabaseClient;code:string;done:()=>void}){
  const [target,setTarget]=useState<{platform:string;pin:string}>()
  const [failed,setFailed]=useState(false)
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    let active=true
    void Promise.resolve(client.rpc('nova_device_check',{device_code:code})).then(({data,error})=>{
      if(!active)return
      if(error||!data?.ok)setFailed(true)
      else setTarget(data)
    }).catch(()=>{if(active)setFailed(true)})
    return ()=>{active=false}
  },[client,code])
  if(failed)return <p role="alert">{l('Код недействителен или истёк. Запросите новый.','Code invalid or expired. Request another.')}</p>
  if(!target)return <p role="status">{l('Проверяем код…','Checking code…')}</p>
  return <><p>{l('Разрешить вход в ваш аккаунт на','Allow sign-in to your account on')} {target.platform}?</p>
    <p>{l('Подтвердите только свой экран с кодом','Only approve your own screen showing')} <strong>{target.pin}</strong></p>
    <button type="button" disabled={busy} onClick={async()=>{
      setBusy(true)
      try{
        const {data,error}=await client.rpc('nova_device_check',{device_code:code,confirm_pin:target.pin})
        if(!data?.ok||error)throw Error()
        done()
      }catch{setFailed(true)}finally{setBusy(false)}
    }}>{l('Код совпадает, разрешить вход','Codes match, approve')}</button></>
}
