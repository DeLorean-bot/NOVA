const outlines = {
  home: 'M2 11 10.5 3.8a2.3 2.3 0 0 1 3 0L22 11h-2.5v7.5q0 2-2 2H14v-6h-4v6H6.5q-2 0-2-2V11Z',
  catalog: 'M4 6Q4 4 6 4h3q1.5 0 1.5 2v3q0 1.5-1.5 1.5H6Q4 10.5 4 9ZM13.5 6q0-2 1.5-2h3q2 0 2 2v3q0 1.5-2 1.5h-3q-1.5 0-1.5-1.5ZM4 15q0-1.5 2-1.5h3q1.5 0 1.5 1.5v3q0 2-1.5 2H6q-2 0-2-2Zm9.5 0q0-1.5 1.5-1.5h3q2 0 2 1.5v3q0 2-2 2h-3q-1.5 0-1.5-2Z',
  releases: 'M10 3c1.2 6.4 2.6 7.8 9 9-6.4 1.2-7.8 2.6-9 9-1.2-6.4-2.6-7.8-9-9 6.4-1.2 7.8-2.6 9-9ZM19 2v5m-2.5-2.5h5M19 17v4m-2-2h4',
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM16 16l5 5',
}

export function NavigationIcon({name}: {name: keyof typeof outlines | "library"}) {
  return <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor"
    strokeWidth={1.85} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    {name === 'library'
      ? <><path d="M5 7h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V9q0-2 2-2ZM6 3.3h12" fill="none"/><path d="M10 10.5l5.5 3.5-5.5 3.5Z" fill="var(--detail-ink,currentColor)" stroke="none"/></>
      : <path d={outlines[name]}/>}
    {name === 'home' && <path d="M2 11 10.5 3.8a2.3 2.3 0 0 1 3 0L22 11" fill="none" stroke="var(--detail-ink,currentColor)" strokeWidth="2.2"/>}
    {name === 'catalog' && <rect x="3" y="3" width="8.5" height="8.5" rx="2.5" stroke="none" fill="var(--detail-ink,transparent)"/>}
    {name === 'releases' && <path d="M19 2v5m-2.5-2.5h5" stroke="var(--detail-ink,currentColor)"/>}
    {name === 'search' && <path d="M16 16l5 5" stroke="var(--detail-ink,currentColor)" strokeWidth="2.2"/>}
  </svg>
}
