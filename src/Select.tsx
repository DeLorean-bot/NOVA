import { t } from './i18n'
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from './icons'
import { announceMenu } from './menu-layer'
import { SelectionHighlight } from './SelectionHighlight'
import { useNativeMenu } from './useNativeMenu'
import { MenuIcon } from './MenuIcon'
import type { MenuIconName } from './types'

export type Choice = { value: string; label: string; icon?:MenuIconName; secondary?: string }
export function Select({ value, options, onChange, label, className = '', typeahead = false, prefix, leading, playbackIcon }: { value: string; options: Choice[]; onChange: (value: string) => void; label: string; className?: string; typeahead?: boolean; prefix?: string; leading?: React.ReactNode; playbackIcon?: 'source' | 'audio' }) {
  const [open, setOpen] = useState(false), id = useId()
  const trigger = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null)
  const focusMenu = useRef<'first'|'last'|null>(null)
  const typed = useRef({ digits: '', deadline: 0 })
  const findByYear = (event: KeyboardEvent) => {
    if (!typeahead || !/^[0-9]$/.test(event.key) || event.ctrlKey || event.altKey || event.metaKey) return
    event.preventDefault()
    const now = Date.now()
    const digits = now < typed.current.deadline ? typed.current.digits + event.key : event.key
    typed.current = { digits: digits.slice(-4), deadline: now + 1200 }
    if (digits.length < 4) return
    const year = options.find(option => option.value === typed.current.digits)
    typed.current = { digits: '', deadline: 0 }
    if (year) {
      onChange(year.value)
      if (open) close(true)
    }
  }
  const selected = options.find(o => o.value === value)
  const alternatives = options.filter(option => option.value !== value)
  const finish = (focus=false) => {setOpen(false);if(focus)trigger.current?.focus({preventScroll:true})}
  const optionIcon = (option:Choice):MenuIconName|undefined=>option.icon||(!playbackIcon ? (label===t('Озвучка')?'Volume2':label===t('Плеер')?'Play':undefined) : undefined)
  const preferredWidth = playbackIcon === 'audio' ? 328 : playbackIcon === 'source' ? 216 : label === t('Озвучка') ? 300 : 200
  const native=useNativeMenu({open,id,label,anchor:trigger,width:Math.max(trigger.current?.offsetWidth||0,preferredWidth),title:playbackIcon?label:undefined,variant:playbackIcon?'playback':undefined,align:playbackIcon?'end':undefined,focus:focusMenu.current,items:alternatives.map(option=>({...option,label:t(option.label),icon:optionIcon(option),provider:playbackIcon==='source',checked:false})),action:next=>{if(options.some(option=>option.value===next))onChange(next)},close:finish})
  const close = (focus = false) => {
    if (native.enabled) void window.kadr?.closeMenu?.(id)
    finish(focus)
  }
  useEffect(() => {
    if(!open)return
    const outside=(event:PointerEvent)=>{if(!trigger.current?.contains(event.target as Node)&&!menu.current?.contains(event.target as Node))close()}
    const other=(event:Event)=>{const d=(event as CustomEvent).detail;if(d.open&&d.id!==id)close()}
    document.addEventListener('pointerdown',outside,true);window.addEventListener('kadr:select-open',other)
    return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('kadr:select-open',other);window.dispatchEvent(new CustomEvent('kadr:select-open',{detail:{id,open:false}}))}
  },[open,id])
  useLayoutEffect(()=>{
    if(native.enabled||!open||!trigger.current||!menu.current)return
    const popup=menu.current
    popup.showPopover()
    const place=()=>{
      const r=trigger.current!.getBoundingClientRect(),width=Math.min(Math.max(r.width,preferredWidth),innerWidth-24)
      const height=Math.min(280,alternatives.length*(playbackIcon?44:40)+(playbackIcon?50:16),innerHeight-48)
      const below=r.bottom+8+height<innerHeight-96||r.top-height-8<32
      popup.style.width=`${width}px`;popup.style.maxHeight=`${height}px`
      popup.style.left=`${Math.max(12,Math.min(playbackIcon?r.right-width:r.left,innerWidth-width-12))}px`
      popup.style.top=`${below?r.bottom+8:Math.max(12,r.top-height-8)}px`
      popup.dataset.side=below?'bottom':'top'
      announceMenu(id,popup)
    }
    place()
    if(focusMenu.current){const buttons=[...popup.querySelectorAll<HTMLButtonElement>('[role=option]')];(focusMenu.current==='last'?buttons.at(-1):buttons[0])?.focus({preventScroll:true})}
    const scroll = (event: Event) => {
      const button = trigger.current
      if (!button || !(event.target instanceof Element) || !event.target.contains(button)) return
      const anchor = button.getBoundingClientRect(), viewport = event.target.getBoundingClientRect()
      if (anchor.bottom <= viewport.top || anchor.top >= viewport.bottom) finish()
      else place()
    }
    document.addEventListener('scroll', scroll, true)
    window.addEventListener('resize',place)
    return()=>{document.removeEventListener('scroll',scroll,true);window.removeEventListener('resize',place);popup.hidePopover()}
  },[open,options.length,label,id,native.enabled])
  return <>
    <button ref={trigger} type="button" role="combobox" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={open&&!native.enabled?id:undefined} disabled={!alternatives.length} data-icon={selected?.icon} className={`select-trigger ${className}${playbackIcon?' playback-select':''}`} title={playbackIcon && selected ? t(selected.label) : undefined} onClick={event=>{if(open)close();else{focusMenu.current=event.detail===0?'first':null;setOpen(true)}}} onKeyDown={event=>{
      findByYear(event)
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();focusMenu.current=event.key==='ArrowUp'?'last':'first';if(open&&native.enabled)native.focus(focusMenu.current);else if(open){const items=[...menu.current!.querySelectorAll<HTMLButtonElement>('[role=option]')];(focusMenu.current==='last'?items.at(-1):items[0])?.focus()}else setOpen(true)}
      if(event.key==='Escape'&&open){event.preventDefault();close(true)}
    }}>{playbackIcon ? <>
      {playbackIcon === 'audio' ? <AudioWaves/> : <PlayerScreen/>}
      <span className="playback-select-copy"><span className="playback-select-label">{label}</span><span className="playback-select-value">{selected ? t(selected.label) : value}</span></span>
      {selected?.secondary && <span className="playback-quality">{selected.secondary}</span>}
    </> : <>{leading}{prefix && <span className="select-prefix">{prefix}</span>}{selected&&optionIcon(selected)&&<MenuIcon name={optionIcon(selected)!}/>}<span>{selected ? t(selected.label) : value}</span></>}
    {alternatives.length > 0&&<ChevronDown className={playbackIcon?'playback-chevron':undefined} size={14}/>}</button>
    {open&&!native.enabled&&createPortal(<div ref={menu} id={id} className={`control-menu${playbackIcon?' playback-options-menu':''}`} popover="manual" role="listbox" aria-label={label} onKeyDown={event=>{
      findByYear(event)
      const buttons=[...menu.current!.querySelectorAll<HTMLButtonElement>('[role=option]')],index=buttons.indexOf(document.activeElement as HTMLButtonElement)
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true)}
      if(event.key==='Tab'){trigger.current?.focus();close()}
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();buttons[(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus()}
      if(event.key==='Home'||event.key==='End'){event.preventDefault();buttons[event.key==='Home'?0:buttons.length-1]?.focus()}
    }}>
      {playbackIcon && <div className="playback-options-title" aria-hidden="true">{label}</div>}
      <SelectionHighlight container={menu} axis="horizontal" value={value} layoutKey={options.map(o=>o.value).join('|')}/>
      {alternatives.map(option => {
        const icon = optionIcon(option)
        const provider = playbackIcon === 'source' ? option.label.trim() : ''
        return <button key={option.value} data-icon={icon} data-selection-key={option.value} type="button" role="option"
          aria-selected={false} onClick={() => { onChange(option.value); close(true) }}>
          {provider ? <span aria-hidden="true" className="provider-mark" data-provider={provider}>{provider.charAt(0)}</span>
            : icon && <MenuIcon name={icon}/>}
          <span>{t(option.label)}</span>
          {playbackIcon && option.secondary && <span className="playback-quality">{option.secondary}</span>}
        </button>
      })}
    </div>,document.body)}
  </>
}

function PlayerScreen() {
  return <svg className="playback-source-icon" aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="4" width="20" height="16" rx="3.5"/>
    <path className="source-play" d="M10 8.5v7l5.5-3.5Z"/>
    <path className="source-progress" d="M6 16.8h12" pathLength="1"/>
  </svg>
}

function AudioWaves() {
  return <svg className="playback-audio-icon" aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 10v4h3l4 4V6l-4 4H4Z"/>
    <path className="audio-wave-inner" d="M14 9a4 4 0 0 1 0 6"/>
    <path className="audio-wave-outer" d="M17 6a8 8 0 0 1 0 12"/>
  </svg>
}
