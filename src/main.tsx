import { Welcome } from './Welcome'
import React, { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
const loadApp=()=>import('./App')
const App=lazy(loadApp)
// Start parsing the library only once the access screen can paint.
window.requestIdleCallback(()=>void loadApp().catch(()=>{}),{timeout:900})
import '@fontsource-variable/geologica'
import './style.css'
import './themes.css'
import './discovery.css'
import './shell.css'
import './motion.css'
import './navigation.css'
import '../electron/menu-material.css'
import './profile.css'
import './panel.css'
import './search.css'
import './polish.css'
import './liquid-material.css'
import './liquid-navigation.css'
import './desktop-lens.css'
import './press-response.css'
import './glass-buttons.css'
import './header-capsules.css'
import { installPressResponse } from './press-response'

installPressResponse()
import '../electron/menu-icons.css'

const params = new URLSearchParams(location.search)
document.documentElement.dataset.theme = window.kadr?.initialTheme || 'light'
document.documentElement.dataset.motion = window.kadr?.initialMotion === false ? 'off' : 'on'
const Gold = lazy(() => import('../design/dark-hero-original'))
const SourceDemo = lazy(() => import('./SourceDemo').then(m => ({ default: m.SourceDemo })))
createRoot(document.getElementById('root')!).render(
  <Welcome><Suspense fallback={null}>{params.has('gold') ? <Gold /> : params.has('demo') ? <div className="demo-route"><SourceDemo /></div> : <App />}</Suspense></Welcome>,
)
