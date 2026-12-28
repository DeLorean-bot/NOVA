import { TabBar } from 'glisse'
import { useRef, type ComponentProps } from 'react'
import { SelectionHighlight } from './SelectionHighlight'
import { NavigationIcon } from './NavigationIcon'

type Page = ComponentProps<typeof NavigationIcon>['name']

export function LiquidGlass<T extends Page>({ surface, label, tabs, active, select, compact }: {
  surface: 'toolbar' | 'dock'
  label: string
  tabs: readonly { page: T; name: string }[]
  active: string | null
  select: (page: T) => void
  compact?: boolean
}) {
  const track = useRef<HTMLElement>(null)
  if (surface === 'toolbar') {
    return <nav className="nav-pill primary-navigation" aria-label={label} ref={track}>
      <SelectionHighlight container={track} value={active} axis="horizontal"/>
      {tabs.map(({page,name}) => <button type="button" key={page}
        data-selection-key={page} aria-label={name} aria-current={page === active ? 'page' : undefined}
        onClick={()=>select(page)}
        onKeyDown={event=>{
          const buttons = track.current?.querySelectorAll('button')
          if (!buttons?.length) return
          const i = Array.from(buttons).indexOf(event.currentTarget)
          const target = event.key === 'ArrowRight' ? (i+1)%buttons.length
            : event.key === 'ArrowLeft' ? (i+buttons.length-1)%buttons.length
            : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length-1 : -1
          if (target < 0) return
          event.preventDefault()
          buttons[target].focus()
        }}>
        <span className="section-symbol" aria-hidden="true"><NavigationIcon name={page}/></span>
        <span className="section-name">{name}</span>
      </button>)}
    </nav>
  }
  return <TabBar aria-label={label} data-compact={compact}
    className="nova-dock"
    items={tabs.map(({page, name}) => ({value: page, label: name, icon: <NavigationIcon name={page}/>}))}
    value={tabs.some(tab => tab.page === active) ? active : null}
    onValueChange={value => {
      const tab = tabs.find(item => item.page === value)
      if (tab) select(tab.page)
    }}/>
}
