export type Channel = {name:string; group:string; url:string}

export function parseM3U(text: string) {
  if (/^#EXT-X-/im.test(text)) throw Error('stream')
  const rows: Channel[] = []
  const seen = new Set<string>()
  let group = '', name = ''
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (/^#EXTINF:/i.test(line)) {
      const metadata = line.match(/^#EXTINF:((?:"[^"]*"|[^",])*)\s*,(.*)$/i)
      name = metadata?.[2].trim() || line.match(/tvg-name="([^"]*)"/i)?.[1] || ''
      group = line.match(/group-title="([^"]*)"/i)?.[1]?.trim() || ''
    } else if (/^#EXTGRP:/i.test(line)) group = line.slice(8).trim()
    else if (line && !line.startsWith('#')) {
      try {
        const url = new URL(line)
        if (url.protocol !== 'https:' || url.username || url.password || seen.has(url.href) || line.includes('|')) continue
        seen.add(url.href)
        rows.push({name:(name || url.hostname).slice(0,120), group:group.slice(0,70), url:url.href})
      } catch { /* Skip malformed rows independently. */ }
      finally { name = group = '' }
    }
  }
  return rows
}

