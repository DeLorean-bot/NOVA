import { accountKey } from './accountStorage'
import { Button as GlassButton } from 'glisse'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Tv, X, Play, Upload, ExternalLink } from 'lucide-react'
import { useLanguage } from './i18n'
import { parseM3U, type Channel } from './m3u'
import builtIn from './nova-ru.m3u?raw'
import { sportSites } from './sports'
import './channels.css'

const catalogue = parseM3U(builtIn)
const windowsCatalogue = parseM3U(builtIn.replace(/^#NOVA-ANDROID\r?\n#EXTINF:.*\r?\nhttps:.*$/gm, ''))


type Picker = { command:(cmd:string)=>boolean; subscribe:(fn:(e:{event:string;data?:unknown})=>void)=>()=>void }
const key = 'nova.tv.local'
function read() {
  try { return parseM3U(localStorage.getItem(accountKey(key)) || '') } catch { return [] }
}

export function Channels({native,rail}: {native?:Picker;rail?:boolean}) {
  const Trigger = rail ? "button" : GlassButton
  const en = useLanguage() === 'en'
  const title = en ? 'TV channels' : 'Телеканалы'
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [opened, setOpened] = useState(false)
  const [personal, setPersonal] = useState<Channel[]>([])
  const [mine, setMine] = useState(false)
  const bundled = native ? catalogue : windowsCatalogue
  const channels = useMemo(() => {
    if (mine) return personal
    const urls = new Set(personal.map(channel => channel.url))
    return [...personal, ...bundled.filter(channel => !urls.has(channel.url))]
  }, [personal, bundled, mine])
  const [selected, select] = useState<Channel>()
  const [filter, setFilter] = useState('')
  const [sports, setSports] = useState(false)
  const [error, setError] = useState('')
  const invalid = en ? 'Choose an M3U playlist up to 1 MB with HTTPS links.' : 'Выберите плейлист M3U до 1 МБ со ссылками HTTPS.'
  function save(text:string) {
    try {
      const next = parseM3U(text)
      if (!next.length) { setError(invalid); return }
      localStorage.setItem(accountKey(key),text)
      setPersonal(next); setMine(true); select(undefined); setFilter(''); setSports(false); setError('')
    } catch (e) {
      setError(e instanceof Error && e.message === 'stream' ? (en ? 'Select a channel list, not a single HLS stream.' : 'Это один поток HLS. Выберите список каналов.') : invalid)
    }
  }
  useEffect(() => native?.subscribe(({event,data})=>{
    if (!dialog.current?.open) return
    if (event === 'tv-error') setError(invalid)
    if (event === 'tv-imported' && data && typeof data === 'object' && 'text' in data && typeof data.text === 'string') save(data.text)
  }),[native,en])
  const query = filter.trim().toLowerCase()
  const sites = opened && !mine && (sports || query)
    ? sportSites.filter(c => (c.name + ' ' + c.provider + ' спорт').toLowerCase().includes(query))
    : []
  const visible = !opened ? [] : channels.filter(c=> {
    const line = c.name + ' ' + c.group
    return (!sports || /спорт|sport|матч|футбол|хоккей|теннис|баскетбол|football|hockey|tennis|soccer|basketball|espn|евроспорт/i.test(line)) &&
      line.toLowerCase().includes(query)
  })
  return <>
    <Trigger type="button" className={rail ? undefined : "section-extra tv-open"} onClick={()=>{setOpened(true);setPersonal(read());setMine(false);setSports(false);setFilter('');setError('');dialog.current?.showModal()}}><Tv size={17}/>{title}</Trigger>
    <dialog ref={dialog} className="tv-dialog" aria-label={title} onClose={()=>{setOpened(false);select(undefined);setPersonal([])}}>
      <header><strong>{selected?.name || title}{!selected && <small className="tv-count"> {new Set([...visible, ...sites].map(c=>c.name)).size}</small>}</strong>
        <GlassButton aria-label={en?'Close':'Закрыть'} onClick={()=>selected?select(undefined):dialog.current?.close()}><X size={18}/></GlassButton>
      </header>
      {selected ? (!native && !/\.(mp4|webm|ogv)(?:[?#]|$)/i.test(selected.url)
        ? <iframe title={selected.name} sandbox="allow-scripts" allow="autoplay; fullscreen" allowFullScreen src={(en?'./tv.html?en#':'./tv.html#')+encodeURIComponent(selected.url)}/>
        : <video controls autoPlay playsInline src={selected.url} onError={()=>setError(en?'Stream unavailable':'Поток недоступен')}/>)
      : <>
        <input ref={file} type="file" hidden accept=".m3u,.m3u8" onChange={async e=>{
          const f=e.target.files?.[0]; e.target.value=''
          if(!f)return
          if(f.size>1048576){setError(invalid);return}
          try {save(await f.text())} catch {setError(invalid)}
        }}/>
        <div className="tv-actions">
          <GlassButton onClick={()=>{if(!native)file.current?.click();else if(!native.command('tv-import'))setError(invalid)}}><Upload size={16}/> {en?'Import M3U':'Импорт M3U'}</GlassButton>
          {personal.length>0 && <GlassButton aria-pressed={mine} onClick={()=>{setMine(!mine);setFilter('');setSports(false)}}>{en?'My list':'Мой список'}</GlassButton>}
          {channels.length>0 && <GlassButton aria-pressed={sports} onClick={()=>setSports(!sports)}>{en?'Sports':'Спорт'}</GlassButton>}
        </div>
          <input type="search" aria-label={title} placeholder={en?'Channel or group':'Канал или группа'} value={filter} onChange={e=>setFilter(e.target.value)}/>
          <div className="tv-list" key={String(mine)+String(sports)+filter}>
            {sites.length > 0 && visible.length > 0 && <h3>{en?'In NOVA':'В плеере NOVA'}</h3>}
            {visible.map(c=><button key={c.url} onClick={()=>{select(c);setError('')}}><Play size={15}/><span>{c.name}</span><small>{c.group}</small></button>)}
            {sites.length > 0 && <>
              <h3>{en?'On provider sites':'На сайтах вещателей'}</h3>
              <p className="tv-note">{en?'Some channels require a subscription or are region restricted.':'Для части эфиров нужна подписка. Доступ зависит от региона.'}</p>
              {sites.map(c=><a key={c.url} href={c.url} rel="noreferrer" onClick={e=>{
                if (native || !window.kadr) return
                e.preventDefault()
                void window.kadr.navigate('external-url', c.url).catch(()=>setError(en?'Cannot open site':'Не удалось открыть сайт'))
              }}><ExternalLink size={15}/><span>{c.name}</span><small>{c.provider}</small></a>)}
            </>}
          </div>
          {!visible.length && !sites.length && <p>{en?'No matches':'Каналы не найдены'}</p>}
          {mine && <button onClick={()=>{localStorage.removeItem(accountKey(key));setPersonal([]);setMine(false);setFilter('');setSports(false);setError('')}}>{en?'Remove my playlist':'Убрать мой плейлист'}</button>}
      </>}
      {error && <p role="alert">{error}</p>}
    </dialog>
  </>
}
