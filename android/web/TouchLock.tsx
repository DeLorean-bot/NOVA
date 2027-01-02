import {useEffect,useRef,useState} from 'react'
import {LockKeyhole,LockKeyholeOpen} from 'lucide-react'

export function TouchLock({english}:{english:boolean}) {
  const [mode,set]=useState<'open'|'locked'|'confirm'>('open')
  const button=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    if(mode==='open')return
    const unlock=(event:KeyboardEvent)=>{
      if(event.key==='Escape')set('open')
    }
    window.addEventListener('keydown',unlock)
    const timer=mode==='confirm'?setTimeout(()=>set('locked'),3500):undefined
    return ()=>{clearTimeout(timer);window.removeEventListener('keydown',unlock)}
  },[mode])
  const toggle=()=>set(mode==='open'?'locked':mode==='locked'?'confirm':'open')
  const name=mode==='open'?(english?'Lock controls':'Заблокировать касания'):(english?'Unlock controls':'Разблокировать')
  return <div className="touch-shield" data-lock={mode}>
    {mode==='locked' && <button className="tap-unlock" type="button" aria-label={name} tabIndex={-1}
      onClick={()=>{set('confirm');button.current?.focus()}}/>}
    <button ref={button} type="button" aria-label={name} aria-pressed={mode!=='open'} onClick={toggle}>
      {mode==='open'?<LockKeyholeOpen size={16}/>:<LockKeyhole size={16}/>}
      {mode==='confirm'&&name}
    </button>
  </div>
}
