import { Button as GlassButton, Glass } from 'glisse'
import { t } from './i18n'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { announceMenu } from './menu-layer'
import { useDialogDismiss } from './useDialogDismiss'
import { Clock3, Film, RotateCw, Settings } from './icons'
import { useNativeMenu } from './useNativeMenu'
import type { NativeMenuItem, RemoteTab } from './types'

export function PlayerMenu({ related, reload, player }: { player?: RemoteTab; related?: () => void; reload: () => void }) {
  const [open, setOpen] = useState(false), id = useId()
  const trigger = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null)
  const restore=useRef(true)
  const focusMenu=useRef(false)
  const dismiss=useDialogDismiss(menu,()=>{setOpen(false);if(restore.current)trigger.current?.focus()},3)
  const finish=(focus=false)=>{setOpen(false);if(focus)trigger.current?.focus()}
  const until = player?.sleepUntil
    ? new Date(player.sleepUntil).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', hour12:false}) : ''
  const timers: NativeMenuItem[] = !player ? [] : until
    ? [{value:'sleep-0', label:t('Отменить таймер · {0}', until), icon:'Clock3'}]
    : [15,30,60].map(minutes => ({value:'sleep-'+minutes, label:t('Таймер сна · {0} мин',minutes), icon:'Clock3'}))
  const choose = (value:string) => {
    if (value==='related') related?.()
    else if (value==='reload') reload()
    else if (player && timers.some(item=>item.value===value)) void window.kadr?.navigate(value,player.id)
  }
  const items:NativeMenuItem[]=[...timers,...(related?[{value:'related',label:t('Актёры и похожие фильмы'),icon:'Film' as const}]:[]),{value:'reload',label:t("Обновить плеер"),icon:'RotateCw'}]
  const native=useNativeMenu({open,id,label:t("Действия плеера"),role:'menu',variant:'playback',items,anchor:trigger,width:268,align:'end',focus:focusMenu.current?'first':null,close:finish,action:choose})
  const close = (focus=true) => {restore.current=focus;if(native.enabled){void window.kadr?.closeMenu?.(id);finish(focus)}else dismiss()}
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!trigger.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node)) close(false) }
    const other = (e: Event) => { const detail = (e as CustomEvent).detail; if (detail.open && detail.id !== id) close(false) }
    document.addEventListener('pointerdown', outside, true); window.addEventListener('kadr:select-open', other)
    return () => { document.removeEventListener('pointerdown', outside, true); window.removeEventListener('kadr:select-open', other); window.dispatchEvent(new CustomEvent('kadr:select-open', { detail: { id, open: false } })) }
  }, [open, id])
  useLayoutEffect(() => {
    if (native.enabled || !open || !trigger.current || !menu.current) return
    const popup = menu.current
    const place = () => { const r = trigger.current!.getBoundingClientRect(); popup.style.left = `${Math.max(12, Math.min(r.right - 268, innerWidth - 280))}px`; popup.style.maxHeight = `${innerHeight - 24}px`; popup.style.overflowY = "auto"; popup.style.top = `${Math.max(12,Math.min(r.bottom + 8,innerHeight-popup.offsetHeight-12))}px`; announceMenu(id,popup) }
    popup.showPopover(); place(); if(focusMenu.current)popup.querySelector<HTMLButtonElement>('button')?.focus()
    window.addEventListener('resize', place)
    return () => { window.removeEventListener('resize', place); popup.hidePopover() }
  }, [open,native.enabled])
  return <>
    <GlassButton className="icon-button playback-menu-trigger" ref={trigger} title={until ? t("Таймер сна до {0}",until) : t("Меню плеера")} aria-label={until ? t("Меню плеера") + ". " + t("Таймер сна до {0}",until) : t("Меню плеера")} aria-haspopup="menu" aria-expanded={open} aria-controls={open && !native.enabled ? id : undefined} onClick={event => {focusMenu.current=event.detail===0;open?close():setOpen(true)}} onKeyDown={event=>{if(event.key==='Escape'&&open){event.preventDefault();close()}if(event.key==='ArrowDown'){event.preventDefault();focusMenu.current=true;if(open&&native.enabled)native.focus('first');else if(open)menu.current?.querySelector<HTMLButtonElement>('button')?.focus();else setOpen(true)}}}>{until ? <Clock3 size={19}/> : <Settings size={19}/>}</GlassButton>
    {open && !native.enabled && createPortal(<Glass className="control-menu player-menu" ref={menu} id={id} role="menu" aria-label={t("Действия плеера")} popover="manual" onKeyDown={e => {
      const buttons = [...menu.current!.querySelectorAll<HTMLButtonElement>('button')], index = buttons.indexOf(document.activeElement as HTMLButtonElement)
      if (e.key === 'Escape') { e.preventDefault(); close() }
      if (e.key === 'Tab') {trigger.current?.focus();close(false)}
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); buttons[(index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus() }
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); buttons[e.key === 'Home' ? 0 : buttons.length - 1]?.focus() }
    }}>
      {timers.map(item=><button key={item.value} role="menuitem" data-icon="Clock3" onClick={()=>{close();choose(item.value)}}><Clock3 size={18}/><span>{item.label}</span></button>)}
      {related && <button role="menuitem" data-icon="Film" onClick={() => { close(); related() }}><Film size={18}/><span>{t('Актёры и похожие фильмы')}</span></button>}
      <button role="menuitem" data-icon="RotateCw" onClick={() => { close(); reload() }}><RotateCw size={18}/><span>{t("Обновить плеер")}</span></button>
    </Glass>, document.body)}
  </>
}
