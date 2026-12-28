import { Switch } from 'glisse'

export function GlassToggle({checked,change,label}:{checked:boolean;change:(value:boolean)=>void;label:string}) {
  return <Switch aria-label={label} checked={checked} onCheckedChange={change}/>
}
