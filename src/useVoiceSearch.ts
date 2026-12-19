import { useCallback, useEffect, useRef, useState } from 'react'

type Recognition = EventTarget & {
  lang: string
  processLocally: boolean
  start(): void
  abort(): void
}
type LanguageOptions = { langs: string[]; processLocally: true }
type RecognitionEngine = {
  new(): Recognition
  available?(options: LanguageOptions): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>
  install?(options: LanguageOptions): Promise<boolean>
}
type SpeechResult = Event & { results: ArrayLike<ArrayLike<{ transcript: string }>> }
type Status = 'idle' | 'preparing' | 'listening' | 'unavailable' | 'empty'

export function useVoiceSearch(language: string, receive: (query: string) => void) {
  const active = useRef<Recognition | null>(null)
  const onResult = useRef(receive)
  onResult.current = receive
  const [status, setStatus] = useState<Status>('idle')

  const stop = useCallback(() => {
    const recognition = active.current
    active.current = null
    if (recognition) recognition.abort()
  }, [])
  useEffect(() => stop, [stop])

  const toggle = useCallback(async () => {
    if (active.current) {
      stop()
      setStatus('idle')
      return
    }
    const { SpeechRecognition, webkitSpeechRecognition } = window as Window & {
      SpeechRecognition?: RecognitionEngine; webkitSpeechRecognition?: RecognitionEngine
    }
    const Engine = SpeechRecognition ?? webkitSpeechRecognition
    if (!Engine?.available) { setStatus('unavailable'); return }
    const recognition = new Engine()
    const options: LanguageOptions = { langs: [language], processLocally: true }
    active.current = recognition
    let received = false
    const finish = (next: Status) => {
      if (active.current !== recognition) return
      active.current = null
      setStatus(next)
    }
    recognition.addEventListener('start', () => {
      if (active.current === recognition) setStatus('listening')
    })
    recognition.addEventListener('result', event => {
      if (active.current !== recognition || received) return
      const query = (event as SpeechResult).results[0]?.[0]?.transcript.trim().slice(0, 500)
      if (query) { received = true; onResult.current(query) }
    })
    recognition.addEventListener('error', event => {
      const code = (event as Event & { error: string }).error
      finish(code === 'no-speech' ? 'empty' : 'unavailable')
    })
    recognition.addEventListener('end', () => finish(received ? 'idle' : 'empty'))
    setStatus('preparing')
    try {
      const availability = await Engine.available(options)
      if (active.current !== recognition) return
      const ready = availability === 'available' ||
        ((availability === 'downloadable' || availability === 'downloading') && await Engine.install?.(options))
      if (active.current !== recognition) return
      if (!ready) { finish('unavailable'); return }
      recognition.lang = language
      recognition.processLocally = true
      recognition.start()
    } catch { finish('unavailable') }
  }, [language, stop])

  return { status, toggle }
}
