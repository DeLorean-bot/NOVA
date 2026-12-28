import { TabBar } from 'glisse'
import { type ComponentProps } from 'react'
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
  return <TabBar aria-label={label} data-compact={compact}
    className={surface === 'dock' ? 'nova-dock' : 'primary-navigation'}
    items={tabs.map(({page, name}) => ({value: page, label: name, icon: <NavigationIcon name={page}/>}))}
    value={tabs.some(tab => tab.page === active) ? active : null}
    onValueChange={value => {
      const tab = tabs.find(item => item.page === value)
      if (tab) select(tab.page)
    }}/>
}
