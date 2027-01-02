import { useEffect, useRef, useState } from 'react'
import { Moon } from 'lucide-react'

export function SleepTimer({english, expire}: {english:boolean; expire:()=>void}) {
  const [until,setUntil]=useState(0)
  const latest=useRef(expire)
  latest.current=expire
  useEffect(()=>{
    if (!until) return
    let done=false
    const check=()=>{
      if (done || Date.now()<until) return
      done=true
      setUntil(0)
      latest.current()
    }
    const timer=window.setTimeout(check, Math.max(0,until-Date.now())+10)
    document.addEventListener('visibilitychange',check)
    return ()=>{
      done=true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange',check)
    }
  },[until])
  const title=english?'Sleep timer':'Таймер сна'
  const time=until ? new Date(until).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',hour12:false}) : ''
  return <label className="sleep-control">
    <Moon size={18} aria-hidden="true"/>
    {time && <span aria-hidden="true">{time}</span>}
    <select aria-label={title} value={time?'active':''} onChange={event=>{
      const minutes=Number(event.target.value)
      if ([0,15,30,60].includes(minutes)) setUntil(minutes ? Date.now()+minutes*60000 : 0)
    }}>
      {time ? <option disabled value="active">{title} · {time}</option> : <option disabled value="">{title}</option>}
      {[15,30,60].map(n=><option key={n} value={n}>{n} {english?'min':'мин'}</option>)}
      {time && <option value="0">{english?'Cancel timer':'Отменить таймер'}</option>}
    </select>
  </label>
}
