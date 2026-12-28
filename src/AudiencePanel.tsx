import { SegmentedControl, Button as GlassButton } from 'glisse'
import { useState } from 'react'
import { RefreshCw, Monitor, Smartphone, UsersRound, Radio, Play } from 'lucide-react'
import { getLanguage } from './i18n'
import { useLive } from './LiveCommunity'
import './audience-panel.css'

export function AudiencePanel() {
  const {data,refresh,loading,failed,updated} = useLive()
  const [metric,setMetric] = useState<'viewers'|'plays'>('viewers')
  const en = getLanguage() === 'en'
  const tr = (ru:string, english:string) => en ? english : ru
  const admin = data?.admin
  if (!admin) return <div role="status" className="nova-report">
    {failed ? tr('Не удалось загрузить статистику.','Could not load statistics.') : tr('Загружаем статистику…','Loading statistics…')}
    {failed && <button onClick={refresh}>{tr('Повторить','Retry')}</button>}
  </div>
  const max = Math.max(1,...admin.week.map(day => day[metric]))
  const date = new Intl.DateTimeFormat(en ? 'en' : 'ru',{day:'numeric',month:'short',timeZone:'UTC'})
  const time = new Date(updated).toLocaleTimeString(en ? 'en' : 'ru',{hour:'2-digit',minute:'2-digit'})
  return <section className="nova-report">
    <header>
      <div><h2>{tr('Аудитория','Audience')}</h2>
        <small role="status">{failed ? tr('Нет связи · ','Offline · ') : tr('Обновлено в ','Updated at ')}{time}</small>
      </div>
      <GlassButton className="report-refresh" disabled={loading} onClick={refresh} aria-label={tr('Обновить статистику','Refresh statistics')}><RefreshCw size={17}/></GlassButton>
    </header>
    <div className="report-totals">
      {[
        {title:tr('Онлайн','Online'),value:admin.online,Icon:Radio},
        {title:tr('Смотрят','Watching'),value:admin.watching,Icon:Play},
        {title:tr('Аккаунты','Accounts'),value:admin.accounts,Icon:UsersRound}
      ].map(({title,value,Icon}) => <div key={title}><small><Icon size={16}/>{title}</small><strong>{value}</strong></div>)}
    </div>
    <section className="report-week">
      <header><h3>{tr('Последние 7 дней','Last 7 days')}</h3>
        <SegmentedControl className="nova-report-filter" aria-label={tr('Метрика','Metric')} value={metric}
          items={[{value:'viewers', label:tr('Зрители','Viewers')},{value:'plays',label:tr('Просмотры','Plays')}]}
          onValueChange={value => setMetric(value === 'plays' ? 'plays' : 'viewers')}/>
      </header>
      <div className="report-plot">
        {admin.week.map(day => <div key={day.day}>
          <strong>{day[metric]}</strong>
          <i style={{height:day[metric] ? Math.max(4,day[metric] / max * 96) : 2}}/>
          <small>{date.format(new Date(day.day))}</small>
        </div>)}
      </div>
      <small>{metric === 'viewers' ? tr('Уникальные зрители за день, UTC','Unique viewers per day, UTC') :
        tr('Один просмотр каждого фильма или сериала на зрителя в день, UTC','One play per title per viewer per day, UTC')}</small>
    </section>
    <section className="report-devices">
      <h3>{tr('Сейчас онлайн','Online now')}</h3>
      <div><span><Monitor size={16}/>Windows <b>{admin.windows}</b></span>
        <span><Smartphone size={16}/>Android <b>{admin.android}</b></span></div>
      <div className="report-share" data-empty={!admin.online}>
        <i style={{width:(admin.windows / (admin.online || 1) * 100)+'%'}}/>
      </div>
      <small>{tr('Учитываются аккаунты, включившие статистику просмотров.','Includes accounts that opted in to viewing statistics.')}</small>
    </section>
    <section className="report-titles">
      <h3>{tr('Сейчас смотрят','Watching now')}</h3>
      {admin.titles.length ? admin.titles.map(item => <div key={item.id}>
        <span>{item.title}</span><strong>{item.viewers}</strong>
      </div>) : <small>{tr('Активных просмотров пока нет','No active streams')}</small>}
    </section>
  </section>
}
