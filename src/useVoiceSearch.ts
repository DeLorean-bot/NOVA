import { useCallback, useEffect, useRef, useState } from 'react'

type Status = 'downloadFailed' | 'idle' | 'preparing' | 'listening' | 'processing' | 'denied' | 'missing' | 'empty' | 'failed'
type Session = { stop: () => void }

export function useVoiceSearch(language: string, receive: (query: string) => void) {
  const active = useRef<Session | null>(null)
  const onResult = useRef(receive)
  onResult.current = receive
  const [status, setStatus] = useState<Status>('idle')
  const [download, setDownload] = useState<number | null>(null)
  const cancel = useCallback(() => {
    active.current?.stop()
    active.current = null
    setStatus('idle')
  }, [])
  useEffect(() => () => { active.current?.stop(); active.current = null }, [])

  const toggle = useCallback(async () => {
    if (active.current) { cancel(); return }
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    let node: AudioWorkletNode | undefined
    let timer: number | undefined
    const session = {
      stop() {
        clearTimeout(timer)
        node?.port.close()
        node?.disconnect()
        stream?.getTracks().forEach(track => track.stop())
        if (context && context.state !== 'closed') void context.close()
      }
    }
    active.current = session
    const finish = (state: Status) => {
      if (active.current !== session) return
      active.current = null
      session.stop()
      setStatus(state)
    }
    setDownload(null)
    setStatus('preparing')
    const stopProgress = window.kadr!.onVoiceDownload(bytes => {
      if (active.current === session) setDownload(bytes)
    })
    try { await window.kadr!.prepareVoice(language) }
    catch { finish('downloadFailed'); return }
    finally { stopProgress() }
    if (active.current !== session) return
    setDownload(null)
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: {
        channelCount: 1, noiseSuppression: true, echoCancellation: true, autoGainControl: true
      } })
      if (active.current !== session) { session.stop(); return }
      context = new AudioContext({ sampleRate: 16000 })
      await context.audioWorklet.addModule('./voice-capture.js')
      if (active.current !== session) return
      await context.resume()
      if (active.current !== session) return
      node = new AudioWorkletNode(context, 'nova-voice', { numberOfOutputs: 0 })
      const audio = new Float32Array(16000 * 10)
      let count = 0, lastSound = 0, voiced = 0, done = false
      const decode = async () => {
        if (done || active.current !== session) return
        done = true
        session.stop()
        if (voiced < 4) { finish('empty'); return }
        setStatus('processing')
        try {
          const text = await window.kadr!.recognizeVoice(audio.slice(0, count), language)
          if (active.current !== session) return
          if (text) onResult.current(text)
          finish(text ? 'idle' : 'empty')
        } catch { finish('failed') }
      }
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (done || active.current !== session) return
        if (count + data.length > audio.length) { void decode(); return }
        audio.set(data, count)
        count += data.length
        const power = data.reduce((sum, s) => sum + s * s, 0) / data.length
        if (power > 0.00006) { lastSound = count; voiced++ }
        if (voiced >= 4 && count - lastSound > 14400) void decode()
      }
      stream.getAudioTracks()[0].onended = () => { if (!done) finish('missing') }
      context.createMediaStreamSource(stream).connect(node)
      setStatus('listening')
      timer = window.setTimeout(decode, 10000)
    } catch (error) {
      const name = error instanceof DOMException ? error.name : ''
      finish(name === 'NotAllowedError' ? 'denied' :
        name === 'NotFoundError' || name === 'NotReadableError' ? 'missing' : 'failed')
    }
  }, [cancel, language])
  return { status, toggle, cancel, download }
}
