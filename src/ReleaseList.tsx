import {useState} from 'react'
import {getLanguage,t} from './i18n'
import type {Movie,Release} from './types'
import {RotateCw} from './icons'
import {ShelfTitle} from './PosterShelf'
import type {ReactNode} from 'react'

type Props={
  items:Release[]
  check:()=>Promise<unknown>
  open:(m:Movie)=>void
  action:(m:Movie)=>ReactNode
}
export function ReleaseList({items,check,open,action}:Props) {
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const refresh=async()=>{
    setBusy(true)
    setError('')
    try {await check()}
    catch(e){setError((e as Error).message)}
    finally {setBusy(false)}
  }
  return <section className="follow-shelf" aria-label={t('Отслеживаю')}>
    <header>
      <p>{t('Сообщим, когда у фильма или сериала появится плеер.')}</p>
      <button type="button" className="quiet-button" disabled={busy} onClick={refresh}>
        <RotateCw className={busy?'spin':''} size={16}/>{t('Проверить')}
      </button>
    </header>
    {error&&<p role="alert">{error}</p>}
    <div className="poster-shelf">{items.map(m=>
      <ShelfTitle key={m.id} movie={m} open={open} kind="follow-open" action={action(m)}
        caption={<>
          {m.available?t('Доступно для просмотра'):m.error?(getLanguage()==='en'?'Check failed':'Не удалось проверить'):m.premiereDate?
            <time dateTime={m.premiereDate}>{new Date(m.premiereDate+'T12:00:00').toLocaleDateString(getLanguage(),{day:'numeric',month:'long',year:'numeric'})}</time>
            :m.available===false?t('Пока нет плеера'):t('Проверяем доступность…')}
          {m.unread&&<span className="release-dot" aria-label={t('Новое поступление')}/>}
        </>}/>
    )}</div>
  </section>
}
