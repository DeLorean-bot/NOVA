declare module '*.png' {
  const source: string
  export default source
}
declare module '*.svg' { const src: string; export default src }

declare module '*.m3u?raw' { const text: string; export default text }
