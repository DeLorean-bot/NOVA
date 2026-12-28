import { getLanguage } from './i18n'
import { goal } from './Audience'
import { client } from './LiveCommunity'
import './welcome.css'

const label = (ru: string, en: string) => getLanguage() === 'en' ? en : ru
const openEvent = 'nova:open-auth'

let pendingLogin = ''
async function confirm(code: string) {
  if (!client || typeof code !== 'string' || (code && !/^[a-zA-Z0-9_-]{20,160}$/.test(code))) return
  if ((await client.auth.getSession()).data.session) return
  if (code) {
    try {
      const result = await client.auth.exchangeCodeForSession(code)
      if (result.data.session) { if('redirectType' in result.data && result.data.redirectType==='recovery') localStorage.setItem('nova.recovery', result.data.session.user.id); goal('login'); return }
    } catch { /* The browser may be on a different device. */ }
  }
  pendingLogin = label('Войдите с подтверждённой почтой и паролем.', 'Sign in with your confirmed email and password.')
  window.dispatchEvent(new CustomEvent(openEvent, {detail:pendingLogin}))
}
window.kadr?.onConfirmation?.(confirm)
window.addEventListener('nova:confirmation', event => void confirm((event as CustomEvent).detail))

import { useEffect, useState, useRef, type ReactNode } from 'react'
import { Eye, EyeOff, LockKeyhole, Mail, Minus, QrCode, Square, X, ArrowLeft, Check } from 'lucide-react'
import { AuthFire } from './AuthFire'
import { StartupIntro } from './StartupIntro'
import { openLibrary } from './accountStorage'
import { PairLogin, pairingEnabled } from './AccountSecurity'
import mark from './assets/nova-mark.png'
import type { Session } from '@supabase/supabase-js'

type Mode = 'login'|'register'|'forgot'|'qr'|'mfa'|'password'|'import'|'loading'|'offline'|'success'|'ready'
const redirectTo='https://delorean-bot.github.io/NOVA/confirmed.html'
const l=label
export function Welcome({children,mobile=false,playCue}:{children:ReactNode;mobile?:boolean;playCue?:()=>()=>void}) {
  const [mode,setMode]=useState<Mode>('loading')
  const [invalid,setInvalid]=useState(false)
  const [busy,setBusy]=useState(false)
  const [show,setShow]=useState(false)
  const [email,setEmail]=useState('')
  const [message,setMessage]=useState(pendingLogin)
  const [factor,setFactor]=useState('')
  const [session,setSession]=useState<Session|null>()
  const [attempt,retry]=useState(0)
  const [owner,setOwner]=useState('')
  const entered=useRef(false)
  const ready=useRef('')
  function go(next:Mode,msg=''){
    setInvalid(false);setShow(false); setMessage(msg); setMode(next)
  }
  useEffect(()=>{
    if(!client){go('offline');return}
    const {data}=client.auth.onAuthStateChange((event,next)=>{
      if(event==='PASSWORD_RECOVERY' && next)localStorage.setItem('nova.recovery',next.user.id)
      if(!next){
        ready.current=''
        setOwner('')
        setEmail('')
        entered.current=true
        go('login',pendingLogin)
        pendingLogin=''
        if(event==='SIGNED_OUT'){
          localStorage.removeItem('nova.recovery')
          void window.kadr?.accountLibrary(null)
        }
      } else if(ready.current!==next.user.id || event==='PASSWORD_RECOVERY'){
        ready.current=''
        go('loading')
      }
      setSession(next)
    })
    const launch=()=>go('login',pendingLogin)
    window.addEventListener(openEvent,launch)
    return ()=>{data.subscription.unsubscribe();window.removeEventListener(openEvent,launch)}
  },[])
  useEffect(()=>{
    if(!session||!client||ready.current===session.user.id)return
    const auth=client.auth, token=session.access_token
    let active=true
    async function unlock(){
      const {data:{user},error}=await auth.getUser(token)
      if(!active)return
      if(error||!user||user.is_anonymous||!user.email_confirmed_at||user.id!==session?.user.id)throw Error()
      setEmail(user.email||'')
      const verified=user.factors?.filter(f=>f.status==='verified')||[]
      if(verified.length){
        const level=await auth.mfa.getAuthenticatorAssuranceLevel(token)
        if(!active)return
        if(level.error)throw level.error
        if(level.data.currentLevel!=='aal2'){
          const totp=verified.find(f=>f.factor_type==='totp')
          if(!totp)throw Error()
          setFactor(totp.id);go('mfa');return
        }
      }
      if(localStorage.getItem('nova.recovery')===user.id){go('password');return}
      const ok=await openLibrary(user.id)
      if(!active)return
      if(!ok){go('import');return}
      ready.current=user.id
      setOwner(user.id)
      go(entered.current?'success':'ready')
    }
    void unlock().catch(()=>{if(active)go('offline')})
    return ()=>{active=false}
  },[session,attempt])
  useEffect(()=>{
    if(mode!=='success')return
    const id=setTimeout(()=>go('ready'),matchMedia('(prefers-reduced-motion: reduce)').matches?0:760)
    return ()=>clearTimeout(id)
  },[mode])
  async function run(action:()=>Promise<void>){
    if(busy)return
    setInvalid(false);setBusy(true);setMessage('')
    try{await action()}catch{
      setMessage(l('Не удалось выполнить действие. Проверьте подключение и повторите.','Could not complete this action. Check your connection and retry.'))
    }finally{setBusy(false)}
  }
  async function submit(form:HTMLFormElement){
    if(!client)return
    const auth=client.auth, values=new FormData(form)
    const password=String(values.get('password')||'')
    const address=email.trim()
    if(mode==='import'&&session){
      if(!await openLibrary(session.user.id,true))throw Error()
      go('loading');retry(n=>n+1);return
    }
    if(mode==='mfa'){
      const {error}=await auth.mfa.challengeAndVerify({factorId:factor,code:String(values.get('code')).trim()})
      if(error)setMessage(l('Проверьте код в приложении и попробуйте снова.','Check the code and try again.'))
      return
    }
    if(mode==='password'){
      const {error}=await auth.updateUser({password})
      if(error){setMessage(l('Выберите другой пароль из 8 или более символов.','Choose a different password of at least 8 characters.'));return}
      localStorage.removeItem('nova.recovery')
      go('loading');retry(n=>n+1);return
    }
    if(mode==='forgot'){
      const {error}=await auth.resetPasswordForEmail(address,{redirectTo})
      if(error)throw error
      go('login',l('Если аккаунт есть, письмо уже в пути. Откройте ссылку на этом устройстве.','If registered, open the link in your inbox on this device.'))
      return
    }
    const register=mode==='register'
    const credentials={email:!register&&address.toLowerCase()==='god'?'god@admin.nova.invalid':address,password}
    const result=register?await auth.signUp({...credentials,options:{emailRedirectTo:redirectTo}}):await auth.signInWithPassword(credentials)
    if(result.error){
      setInvalid(!register && result.error.code==='invalid_credentials')
      setMessage(result.error.code==='invalid_credentials'?l('Неверная почта или пароль.','Incorrect email or password.'):result.error.status===429?l('Слишком много попыток. Попробуйте позже.','Too many attempts. Try later.'):register?l('Проверьте адрес и надёжность пароля.','Check your email and password strength.'):l('Проверьте почту, пароль и подтверждение адреса.','Check your credentials and confirm your email.'))
    }else{
      goal(register?'register':'login')
      if(!result.data.session)go('login',l('Подтвердите почту по ссылке из письма, затем войдите.','Confirm your email, then sign in.'))
    }
  }
  const login=mode==='login',register=mode==='register',forgot=mode==='forgot'
  const titles:Record<Mode,string>={
    login:l('С возвращением','Welcome back'),register:l('Создать аккаунт','Create account'),
    forgot:l('Сброс пароля','Reset password'),password:l('Новый пароль','New password'),
    mfa:l('Подтвердите вход','Verify sign-in'),qr:l('Вход по QR-коду','QR sign-in'),
    import:l('Ваша медиатека','Your library'),loading:l('Открываем NOVA…','Opening NOVA…'),
    offline:l('Не удалось войти','Could not sign in'),success:l('Добро пожаловать','Welcome'),ready:''
  }
  const action=login?l('Войти','Sign in'):register?l('Зарегистрироваться','Sign up'):forgot?l('Отправить ссылку','Send reset link'):mode==='import'?l('Привязать медиатеку','Link library'):mode==='password'?l('Сохранить пароль','Save password'):l('Подтвердить','Verify')
  return <><StartupIntro mobile={mobile} playCue={playCue}/>
    {mode==='ready'&&owner&&session?.user.id===owner?<div style={{display:"contents"}} key={owner}>{children}</div>:
    <div className="nova-entry ym-hide-content" data-mode={mode} data-invalid={invalid}>
      <AuthFire scene={mode} invalid={invalid}/>
      {window.kadr&&<div className="entry-caption">{['minimize','maximize','close'].map((key,i)=><button key={key} aria-label={[l('Свернуть','Minimize'),l('Развернуть','Maximize'),l('Закрыть','Close')][i]} onClick={()=>window.kadr?.window(key)}>{[<Minus/>,<Square/>,<X/>][i]}</button>)}</div>}
      <div className="entry-scroll"><div className="entry-sheet">
      <section aria-labelledby="entry-title">
        <div className="entry-logo">{mode==='success'?<Check/>:<img src={mark} alt="NOVA"/>}</div>
        <h1 id="entry-title">{titles[mode]}</h1>
        {(login||register)&&<div className="entry-switch">
          <button disabled={busy} aria-pressed={login} onClick={()=>!login&&go('login')}>{l('Вход','Sign in')}</button>
          <button disabled={busy} aria-pressed={register} onClick={()=>!register&&go('register')}>{l('Регистрация','Sign up')}</button>
        </div>}
        {forgot&&<p>{l('Пришлём ссылку на почту, с которой вы зарегистрировались.','Enter your account email for a reset link.')}</p>}
        {mode==='import'&&<p>{l('На устройстве есть локальные данные. Сохранить их для','Link the data on this device to')} <b>{email}</b>? {l('Перед привязкой сохраним резервную копию на этом устройстве.','We’ll keep a local backup on this device.')}</p>}
        {mode==='mfa'&&<p>{l('Введите код из Google Authenticator.','Enter your Google Authenticator code.')}</p>}
        {mode==='loading'&&<i className='entry-loading' aria-hidden='true'/>}
        {mode==='offline'&&<><p>{l('Проверьте сеть и доступ к локальному хранилищу.','Check network and storage access.')}</p><button className="entry-primary" onClick={()=>location.reload()}>{l('Повторить','Retry')}</button></>}
        {mode==='qr'&&client&&<PairLogin client={client}/>}
        {(login||register||forgot||mode==='password'||mode==='import'||mode==='mfa')&&<form key={mode} onSubmit={e=>{e.preventDefault();const form=e.currentTarget;void run(()=>submit(form))}}>
          {(login||register||forgot)&&<label>{l('Электронная почта','Email')}<span><Mail/><input disabled={busy} name="email" type={login?'text':'email'} inputMode="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="username" required placeholder="name@example.com"/></span></label>}
          {(login||register||mode==='password')&&<label>{l('Пароль','Password')}<span><LockKeyhole/><input disabled={busy} name="password" type={show?'text':'password'} required minLength={login?1:8} autoComplete={login?'current-password':'new-password'} placeholder={login?'••••••••':l('Не менее 8 символов','At least 8 characters')}/><button type="button" aria-label={l('Показать пароль','Show password')} aria-pressed={show} onClick={()=>setShow(!show)}>{show?<EyeOff/>:<Eye/>}</button></span></label>}
          {mode==='mfa'&&<label>{l('Код из 6 цифр','Six-digit code')}<span><input autoFocus name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}/></span></label>}
          {login&&<button type="button" className="entry-forgot" disabled={busy} onClick={()=>go('forgot')}>{l('Забыли пароль?','Forgot password?')}</button>}
          <button disabled={busy} aria-busy={busy} className="entry-primary">{busy?<><i aria-hidden="true"/>{login?l('Проверяем пароль…','Checking password…'):l('Подождите…','Please wait…')}</>:action}</button>
        </form>}
        {(message||login||register)&&<p role="status">{message||l('Медиатека и история синхронизируются с вашим аккаунтом NOVA.','Your library and history sync with your NOVA account.')}</p>}
        {!mobile&&pairingEnabled&&(login||forgot)&&<button className="entry-other" disabled={busy} onClick={()=>go('qr')}><QrCode/>{forgot?l('Другой способ входа','Try another method'):l('Войти по QR-коду','Sign in with QR')}</button>}
        {(forgot||mode==='qr')&&<button className="entry-back" disabled={busy} onClick={()=>go('login')}><ArrowLeft/>{l('Вернуться ко входу','Back to sign in')}</button>}
        {session&&['offline','mfa','import','password'].includes(mode)&&<button className="entry-back" disabled={busy} onClick={()=>void run(async()=>{if((await client!.auth.signOut({scope:'local'})).error)throw Error()})}>{l('Войти в другой аккаунт','Switch account')}</button>}
      </section>
      {forgot&&<aside><QrCode/><strong>{l('Пароль можно забыть. Место, где вы остановились, — нет.','Forget your password. Never lose your place.')}</strong><p>{l('Скоро вы сможете войти на компьютере без пароля. Для этого понадобится телефон с открытым профилем NOVA и QR-код на экране компьютера.','Coming soon: sign in on a computer by scanning a QR code from your NOVA profile on your phone.')}</p></aside>}
      </div></div>
    </div>}
  </>
}