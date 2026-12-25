import { useEffect, useRef, useState } from 'react'
import { NovaOrbit } from './NovaOrbit'
import { getLanguage } from './i18n'
import { goal } from './Audience'
import { client, useAccount } from './LiveCommunity'
import './welcome.css'

const label = (ru: string, en: string) => getLanguage() === 'en' ? en : ru
const skipped = 'nova.welcome.dismissed'
const openEvent = 'nova:open-auth'

let pendingLogin = ''
async function confirm(code: string) {
  if (!client || typeof code !== 'string' || (code && !/^[a-zA-Z0-9_-]{20,160}$/.test(code))) return
  if ((await client.auth.getSession()).data.session) return
  if (code) {
    try {
      const result = await client.auth.exchangeCodeForSession(code)
      if (result.data.session) { goal('login'); return }
    } catch { /* The browser may be on a different device. */ }
  }
  pendingLogin = label('Войдите с подтверждённой почтой и паролем.', 'Sign in with your confirmed email and password.')
  window.dispatchEvent(new CustomEvent(openEvent, {detail:pendingLogin}))
}
window.kadr?.onConfirmation?.(confirm)
window.addEventListener('nova:confirmation', event => void confirm((event as CustomEvent).detail))

export function Welcome() {
  const user = useAccount()
  const dialog = useRef<HTMLDialogElement>(null)
  const [open,setOpen] = useState(() => !!pendingLogin || !localStorage.getItem(skipped))
  const [register,setRegister] = useState(!pendingLogin)
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState(pendingLogin)
  const [show,setShow] = useState(false)
  useEffect(() => {
    const launch = (event: Event) => { setRegister(false); setMessage((event as CustomEvent).detail || ''); setShow(false); setOpen(true) }
    window.addEventListener(openEvent,launch)
    return () => window.removeEventListener(openEvent,launch)
  }, [])
  useEffect(() => {
    if (user) setOpen(false)
    const node = dialog.current
    if (!node) return
    node.showModal()
    return () => node.close()
  }, [open,user])
  if (!client || user !== null || !open) return null
  function dismiss() {
    pendingLogin = ''
    localStorage.setItem(skipped,'1')
    setOpen(false)
  }
  const create = label('Создать аккаунт','Create account')
  const login = label('Войти','Sign in')
  return <dialog ref={dialog} className="nova-welcome" aria-labelledby="welcome-title"
    onCancel={event => { event.preventDefault(); dismiss() }}
    onKeyDown={event => event.stopPropagation()}>
    <button className="welcome-close" aria-label={label('Закрыть','Close')} onClick={dismiss}><span aria-hidden="true">×</span></button>
    <div className="intro-wordmark"><NovaOrbit still/><span>NOVA</span></div>
    <h1 key={String(register)} id="welcome-title">{register ? label('Добро пожаловать','Welcome') : label('С возвращением','Welcome back')}</h1>
    <div className="welcome-mode" data-login={!register}>
      {[true,false].map(mode => <button key={String(mode)} type="button" aria-pressed={mode === register}
        disabled={busy} onClick={() => {setRegister(mode); setMessage(''); setShow(false)}}>
        {mode ? label('Регистрация','Sign up') : label('Вход','Sign in')}
      </button>)}
    </div>
    <form onSubmit={async event => {
      event.preventDefault()
      if (busy || !client) return
      const form = event.currentTarget
      const values = new FormData(form)
      const loginId = String(values.get('email')).trim()
      const email = !register && loginId.toLowerCase() === 'god' ? 'god@admin.nova.invalid' : loginId
      const credentials = {email, password:String(values.get('password'))}
      setBusy(true)
      setMessage('')
      try {
        const result = register ? await client.auth.signUp({...credentials,options:{emailRedirectTo:'https://delorean-bot.github.io/NOVA/confirmed.html'}}) : await client.auth.signInWithPassword(credentials)
        if (result.error) {
          setMessage(result.error.status === 429 ? label('Слишком много попыток. Попробуйте позже.', 'Too many requests. Try later.') :
            register ? label('Не удалось создать аккаунт. Проверьте почту и пароль.', 'Check your email and password.') :
              label('Проверьте почту, пароль и подтверждение адреса.', 'Check your credentials and confirm your email.'))
          return
        }
        goal(register ? 'register' : 'login')
        if (!result.data.session) {
          setRegister(false)
          setShow(false)
          setMessage(label('Подтвердите почту по ссылке из письма, затем войдите.', 'Confirm your email, then sign in.'))
        }
      } catch {
        setMessage(label('Проверьте подключение к интернету.', 'Check your connection.'))
      } finally { setBusy(false) }
    }}>
      <label>{register ? label('Электронная почта','Email') : label('Почта или логин','Email or username')}
        <input type={register ? 'email' : 'text'} name="email" placeholder={register ? 'name@example.com' : label('Почта или логин','Email or username')} autoCapitalize="none" autoComplete={register ? 'email' : 'username'} required/>
      </label>
      <label>{label('Пароль','Password')}
        <span className="welcome-password">
          <input type={show ? 'text' : 'password'} name="password" required minLength={register ? 8 : 1}
            autoComplete={register ? 'new-password' : 'current-password'}
            placeholder={register ? label('От 8 символов','8+ characters') : label('Ваш пароль','Password')}/>
          <button type="button" aria-pressed={show} onClick={() => setShow(!show)}>
            {show ? label('Скрыть','Hide') : label('Показать','Show')}
          </button>
        </span>
      </label>
      {message && <p role="status">{message}</p>}
      <button className="welcome-submit" aria-busy={busy} disabled={busy}>{busy ? label('Подождите…','Please wait…') : register ? create : login}<span key={String(register)} aria-hidden="true">{busy ? "" : "→"}</span></button>
    </form>
    <button className="welcome-guest" onClick={dismiss}>{label('Продолжить как гость','Continue as guest')}</button>
  </dialog>
}
