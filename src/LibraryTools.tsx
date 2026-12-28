import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, FolderPlus, Pencil, Trash2, X, ExternalLink } from 'lucide-react'
import type { Movie, MovieList, RemoteTab } from './types'
import './library-tools.css'

function Sheet({title,close,children}:{title:string;close:()=>void;children:ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{const dialog=ref.current!;dialog.showModal();return ()=>dialog.close()},[])
  return <dialog ref={ref} className="library-sheet" aria-label={title} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}>
    <div><header><h2>{title}</h2><button type="button" aria-label="Закрыть" onClick={close}><X size={18}/></button></header>{children}</div>
  </dialog>
}

export function Suggestion({close}:{close:()=>void}) {
  const [idea,setIdea]=useState('')
  const [title,setTitle]=useState('')
  const [error,setError]=useState('')
  return <Sheet title="Предложить идею" close={close}>
    <form onSubmit={async e=>{
      e.preventDefault()
      const params=new URLSearchParams({title:'Идея · '+title.trim(),body:idea.trim()})
      try { await window.kadr!.navigate('external-url','https://github.com/DeLorean-bot/NOVA/issues/new?'+params); close() }
      catch {setError('Не удалось открыть GitHub. Скопируйте текст и повторите позже.')}
    }}>
      <label>Что улучшить?<input autoFocus maxLength={80} placeholder="Короткое название" value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label>Как это должно работать?<textarea rows={5} maxLength={750} value={idea} onChange={e=>setIdea(e.target.value)}/></label>
      <p>Черновик откроется на GitHub. Для публикации нужен аккаунт. Предложение будет видно всем, не указывайте личные данные.</p>
      {error && <p role="alert">{error}</p>}
      <button className="confirm" disabled={!idea.trim()||!title.trim()}>Проверить на GitHub <ExternalLink size={15}/></button>
    </form>
  </Sheet>
}

export function Lists({lists,selected,select,movies}:{lists:MovieList[];selected:string;select:(name:string)=>void;movies:Movie[]}) {
  const [draft,setDraft]=useState<MovieList>()
  const [error,setError]=useState('')
  const [remove,setRemove]=useState(false)
  const [busy,setBusy]=useState(false)
  const current=lists.find(l=>l.name===selected)
  const edit=(list:MovieList)=>{setDraft(list);setError('');setRemove(false)}
  async function save(){
    if(!draft || busy)return
    setBusy(true)
    const next={...draft,name:draft.name.trim()}
    try{
      await window.kadr!.lists(remove ? lists.filter(l=>l!==current) : current ? lists.map(l=>l===current?next:l) : [...lists,next])
      select(remove?'':next.name);setDraft(undefined)
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  return <div className="nova-lists">
    {lists.length>0 && <select aria-label="Список" value={current?.name||''} onChange={e=>select(e.target.value)}>
      <option value="">Вся коллекция</option>
      {lists.map(l=><option key={l.name} value={l.name}>{l.name} · {movies.filter(m=>l.ids.includes(m.id)).length}</option>)}
    </select>}
    {current && <button onClick={()=>edit(current)}><Pencil size={15}/>Изменить</button>}
    <button onClick={()=>{select('');edit({name:'',ids:[]})}}><FolderPlus size={16}/>Новый список</button>
    {draft && <Sheet title={remove?'Удалить список?':current?'Изменить список':'Новый список'} close={()=>setDraft(undefined)}>
      <form onSubmit={e=>{e.preventDefault();void save()}}>
        {remove?<p>«{draft.name}» исчезнет со всеми отметками. Фильмы останутся в коллекции.</p>:<>
          <input autoFocus aria-label="Название списка" placeholder="Например, на выходные" maxLength={40} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/>
          <div className="list-picker">{movies.map(m=><label key={m.id}>
            <input type="checkbox" checked={draft.ids.includes(m.id)} onChange={e=>setDraft({...draft,ids:e.target.checked?[...draft.ids,m.id]:draft.ids.filter(id=>id!==m.id)})}/>
            {m.title} {m.year && <small>{m.year}</small>}</label>)}</div>
          <p>Списки сохраняются на этом устройстве.</p>
        </>}
        {error && <p role="alert">{error}</p>}
        <footer>{current && <button type="button" onClick={()=>setRemove(!remove)}>{remove?'Назад':<><Trash2 size={15}/>Удалить</>}</button>}
        <button className="confirm" disabled={busy || !draft.name.trim()}><Check size={16}/>{remove?'Удалить список':'Сохранить'}</button></footer>
      </form>
    </Sheet>}
  </div>
}

export async function dockPlayer(tab:Pick<RemoteTab,"id"|"movie">,home:()=>void,motion:boolean){
  const art=document.querySelector<HTMLImageElement>('.player-preview-art img, .playback-art img')
  const start=art?.getBoundingClientRect()
  const ghost=art?.cloneNode() as HTMLImageElement|undefined
  if(tab.id) await window.kadr!.closeTab(tab.id)
  else if(tab.movie) await window.kadr!.dismissPreview(tab.movie.id)
  home()
  if(!motion || matchMedia('(prefers-reduced-motion: reduce)').matches)return
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const row=document.querySelector<HTMLElement>('[data-resume-id="'+tab.movie?.id+'"] .home-library-art')
    const target=row && row.getBoundingClientRect().height && row.getBoundingClientRect().top<innerHeight && row.checkVisibility({opacityProperty:true}) && !row.closest('[inert]') ? row : document.querySelector('.home-library-heading')
    if(!target)return
    const end=target.getBoundingClientRect()
    if(!end.width)return
    target.animate([{backgroundColor:'transparent'},{backgroundColor:'rgba(94,158,255,.42)'},{backgroundColor:'transparent'}],{duration:520,delay:190})
    if(!start?.width || !ghost)return
    document.body.append(ghost)
    ghost.style.cssText='position:fixed;pointer-events:none;z-index:99999;object-fit:cover;border-radius:8px;left:'+start.left+'px;top:'+start.top+'px;width:'+start.width+'px;height:'+start.height+'px'
    const x=end.left+(target===row?end.width/2:22)-start.left-start.width/2
    const y=end.top+end.height/2-start.top-start.height/2
    ghost.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translate('+x+'px,'+y+'px) scale(.6)'}],{duration:350,easing:'cubic-bezier(.22,.72,.28,1)'}).finished.finally(()=>ghost.remove())
  }))
}
