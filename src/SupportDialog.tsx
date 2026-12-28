import { Button as GlassButton } from 'glisse'
import { useEffect, useRef, useState } from 'react'
import { CreditCard, QrCode } from 'lucide-react'
import { t } from './i18n'
import { X } from './icons'
import { useDialogDismiss } from './useDialogDismiss'
import cryptoInvoiceQR from '../docs/crypto-bot-qr.png'
import './support.css'

const cloudTips = 'https://pay.cloudtips.ru/p/07bbd5f2'
const cryptoInvoice = 'https://t.me/send?start=IVSeNofaAg0e'

export function SupportDialog({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cryptoButton = useRef<HTMLButtonElement>(null)
  const backButton = useRef<HTMLButtonElement>(null)
  const [crypto, setCrypto] = useState(false)
  const [failed, setFailed] = useState(false)
  const dismiss = useDialogDismiss(dialog, close)
  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [])
  useEffect(() => { if (crypto) backButton.current?.focus() }, [crypto])
  function back() {
    setFailed(false)
    setCrypto(false)
    requestAnimationFrame(() => cryptoButton.current?.focus())
  }
  async function open(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!window.kadr) return
    event.preventDefault()
    setFailed(false)
    try { await window.kadr.navigate('external-url', event.currentTarget.href) }
    catch { setFailed(true) }
  }
  return <dialog ref={dialog} className="support-dialog" aria-labelledby="support-title"
    onCancel={event => { event.preventDefault(); if (crypto) back(); else dismiss() }}
    onClick={event => {
      if (event.target !== event.currentTarget) return
      const r = event.currentTarget.getBoundingClientRect()
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dismiss()
    }}>
    <header><h2 id="support-title">{crypto ? t('Поддержать криптовалютой') : t('Поддержать автора')}</h2>
      <GlassButton className="support-close" onClick={dismiss} aria-label={t('Закрыть')}><X/></GlassButton>
    </header>
    {crypto ? <>
      <p>{t('Откройте счёт в Telegram или отсканируйте QR-код с телефона. Валюту можно выбрать в Crypto Bot.')}</p>
      <img className="support-qr" src={cryptoInvoiceQR} width="185" height="185" alt={t('QR-код счёта NOVA в Crypto Bot')}/>
      <footer><button ref={backButton} onClick={back}>{t('Назад')}</button>
        <a className="support-primary" href={cryptoInvoice} target="_blank" rel="noreferrer" onClick={open}>{t('Открыть Crypto Bot')}</a></footer>
    </> : <>
      <p>{t('NOVA бесплатна. Если вам нравится приложение, вы можете поддержать его разработку.')}</p>
      <footer><button ref={cryptoButton} onClick={() => { setFailed(false); setCrypto(true) }}><QrCode size={17}/>{t('Криптовалютой')}</button>
        <a className="support-primary" href={cloudTips} target="_blank" rel="noreferrer" onClick={open}><CreditCard size={17}/>{t('Картой или СБП')}</a></footer>
    </>}
    {failed && <p role="alert">{t('Не удалось открыть ссылку в браузере.')}</p>}
  </dialog>
}
