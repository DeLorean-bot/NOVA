import { NavigationIcon } from '../../src/NavigationIcon'
import type { CSSProperties } from 'react'
import './dock.css'

type Tab = { page: 'home' | 'library' | 'search'; name: string }

export function TabBar<T extends Tab>({ tabs, active, label, select }: {
  tabs: readonly T[]; active: string; label: string; select: (page: T['page']) => void
}) {
  const index = tabs.findIndex(tab => tab.page === active)
  return <nav className="phone-dock" aria-label={label} style={{
    '--tab-count':tabs.length, '--tab-index':Math.max(0,index)
  } as CSSProperties}>
    {index >= 0 && <div className="phone-selection" aria-hidden/>}
    {tabs.map(({page,name}) => <button key={page} type="button"
      aria-current={page === active ? 'page' : undefined}
      onClick={()=>select(page)}>
      <NavigationIcon name={page}/>
      <span>{name}</span>
    </button>)}
  </nav>
}
