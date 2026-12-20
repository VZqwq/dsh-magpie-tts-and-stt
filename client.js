/*
 * Browser half: two buttons drawn by this plugin, using the official voice-input
 * and read-aloud icons. No official UI bundle is loaded, so no plugin prompt shows.
 * Talks to the Host half over same-origin routes.
 */
window.__ModuleLoader__.load({
  id: '@vzqwq/dsh-magpie-tts-and-stt',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    function MicIcon() {
      return h('svg', { width: 18, height: 18, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1, 'aria-hidden': true },
        h('rect', { x: 5.15, y: 1.65, width: 5.7, height: 8.7, rx: 2.85 }),
        h('path', { d: 'M2.35 8.675C3.075 11.3 5.2 13.125 8 13.125C10.8 13.125 12.925 11.3 13.65 8.675M8 13.125V15' }))
    }

    function ReadIcon() {
      return h('svg', { width: 18, height: 18, viewBox: '0 0 16 16', fill: 'none', strokeWidth: 1, 'aria-hidden': true },
        h('path', { vectorEffect: 'non-scaling-stroke', d: 'M2 5H4.1L7.47 1.88C7.77 1.6 8.2 1.8 8.2 2.2V13.8C8.2 14.2 7.77 14.4 7.47 14.12L4.1 11H2C1.72 11 1.5 10.78 1.5 10.5V5.5C1.5 5.22 1.72 5 2 5Z', stroke: 'currentColor' }),
        h('path', { vectorEffect: 'non-scaling-stroke', d: 'M10.46 5.91C11.91 6.93 11.91 9.07 10.46 10.09', stroke: 'currentColor' }),
        h('path', { vectorEffect: 'non-scaling-stroke', d: 'M12.01 3.7C15 5.79 15 10.21 12.01 12.3', stroke: 'currentColor' }))
    }

    function StopIcon() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M12.5 2.5H3.5C2.94772 2.5 2.5 2.94772 2.5 3.5V12.5C2.5 13.0523 2.94772 13.5 3.5 13.5H12.5C13.0523 13.5 13.5 13.0523 13.5 12.5V3.5C13.5 2.94772 13.0523 2.5 12.5 2.5Z', fill: 'currentColor' }))
    }

    function encodeWave(samples) {
      const bytes = new Uint8Array(44 + samples.length * 2)
      const view = new DataView(bytes.buffer)
      const text = (at, value) => { for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i) }
      text(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); text(8, 'WAVE'); text(12, 'fmt ')
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
      view.setUint32(24, 16000, true); view.setUint32(28, 32000, true)
      view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data')
      view.setUint32(40, samples.length * 2, true)
      for (let i = 0; i < samples.length; i++) {
        const value = Math.max(-1, Math.min(1, samples[i]))
        view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true)
      }
      return bytes
    }

    function makeStatusStore() {
      let running = false
      const listeners = new Set()
      return {
        getSnapshot: () => running,
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
        set(next) { if (next !== running) { running = next; for (const listener of listeners) listener() } },
      }
    }

    function MicButton({ status, inputActions }) {
      const running = React.useSyncExternalStore(status.subscribe, status.getSnapshot)
      const [phase, setPhase] = React.useState('idle')
      const [message, setMessage] = React.useState('')
      const recorderRef = React.useRef(null)
      const streamRef = React.useRef(null)
      const contextRef = React.useRef(null)
      const chunksRef = React.useRef([])
      const timerRef = React.useRef(null)

      const release = () => {
        if (timerRef.current !== null) { clearTimeout(timerRef.current); timerRef.current = null }
        try { if (recorderRef.current?.state === 'recording') recorderRef.current.stop() } catch {}
        recorderRef.current = null
        streamRef.current?.getTracks().forEach(track => track.stop())
        streamRef.current = null
        const context = contextRef.current
        contextRef.current = null
        chunksRef.current = []
        if (context && context.state !== 'closed') void context.close()
      }

      React.useEffect(() => () => { release() }, [])

      const finish = async () => {
        const recorder = recorderRef.current
        const context = contextRef.current
        if (!recorder || !context || recorder.state !== 'recording') { release(); setPhase('idle'); return }
        const span = inputActions?.captureInsertion ? inputActions.captureInsertion() : undefined
        setPhase('busy')
        try {
          await new Promise(resolve => { recorder.onstop = () => resolve(); recorder.stop() })
          streamRef.current?.getTracks().forEach(track => track.stop())
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType })
          chunksRef.current = []
          if (blob.size === 0) throw new Error('empty recording')
          const decoded = await context.decodeAudioData(await blob.arrayBuffer())
          const offline = new OfflineAudioContext(1, Math.max(1, Math.floor(decoded.duration * 16000)), 16000)
          const source = offline.createBufferSource()
          source.buffer = decoded
          source.connect(offline.destination)
          source.start()
          const resampled = await offline.startRendering()
          const wav = encodeWave(resampled.getChannelData(0))
          const response = await fetch('/magpie-voice/transcribe', { method: 'POST', body: wav })
          const result = await response.json()
          if (!response.ok) throw new Error(result?.error || 'transcribe failed')
          const text = typeof result?.text === 'string' ? result.text : ''
          if (text.length > 0) {
            let inserted = false
            if (inputActions?.insertText && span !== undefined) inserted = inputActions.insertText(text, span)
            if (!inserted && inputActions?.insertText) inserted = inputActions.insertText(text, inputActions.captureInsertion())
            if (!inserted) {
              const target = document.activeElement
              if (target && typeof target.setRangeText === 'function') {
                const start = target.selectionStart ?? target.value.length
                target.setRangeText(text, start, target.selectionEnd ?? start, 'end')
                target.dispatchEvent(new Event('input', { bubbles: true }))
                inserted = true
              }
            }
            setMessage(inserted ? text : text)
          } else {
            setMessage('no text')
          }
        } catch (error) {
          setMessage(error instanceof Error ? error.message : String(error))
        } finally {
          release()
          setPhase('idle')
        }
      }

      const start = async () => {
        if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') return
        setMessage('')
        setPhase('recording')
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false })
          streamRef.current = stream
          const context = new AudioContext()
          contextRef.current = context
          const recorder = new MediaRecorder(stream)
          recorderRef.current = recorder
          recorder.ondataavailable = event => { if (event.data.size > 0) chunksRef.current.push(event.data) }
          recorder.start()
          timerRef.current = setTimeout(() => { void finish() }, 60000)
        } catch (error) {
          release()
          setPhase('idle')
          setMessage(error instanceof Error ? error.message : String(error))
        }
      }

      if (!running) return null
      const busy = phase === 'busy'
      return h('span', { title: message || (phase === 'recording' ? 'Stop recording' : 'Voice input'), style: { display: 'inline-flex', alignItems: 'center' } },
        h('button', {
          type: 'button', disabled: busy,
          onClick: () => { if (phase === 'recording') void finish(); else void start() },
          style: { width: 30, height: 30, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: 'none', background: 'transparent', cursor: busy ? 'default' : 'pointer', padding: 0, opacity: busy ? 0.5 : 1 },
        }, phase === 'recording' ? h(StopIcon) : h(MicIcon)))
    }

    function ReadButton({ status, sessionId, messageId }) {
      const running = React.useSyncExternalStore(status.subscribe, status.getSnapshot)
      const [busy, setBusy] = React.useState(false)
      const [playing, setPlaying] = React.useState(false)
      const audioRef = React.useRef(null)

      const stop = () => {
        const audio = audioRef.current
        audioRef.current = null
        if (audio) { try { audio.pause() } catch {} }
        setPlaying(false)
      }

      React.useEffect(() => () => { stop() }, [])

      const toggle = async () => {
        if (playing) { stop(); return }
        if (!sessionId || !messageId) return
        setBusy(true)
        try {
          const infoResponse = await fetch('/magpie-voice/message', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId, messageId }),
          })
          const info = await infoResponse.json()
          if (!infoResponse.ok) throw new Error(info?.error || 'message read failed')
          if (typeof info?.text !== 'string' || info.text.length === 0) return
          const speechResponse = await fetch('/magpie-voice/synthesize', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: info.text }),
          })
          if (!speechResponse.ok) {
            const err = await speechResponse.json().catch(() => ({}))
            throw new Error(err?.error || 'synthesize failed')
          }
          const blob = await speechResponse.blob()
          const audio = new Audio(URL.createObjectURL(blob))
          audioRef.current = audio
          audio.onended = () => { if (audioRef.current === audio) audioRef.current = null; setPlaying(false) }
          await audio.play()
          setPlaying(true)
        } catch {
          setPlaying(false)
        } finally {
          setBusy(false)
        }
      }

      if (!running) return null
      return h('button', {
        type: 'button', disabled: busy,
        onClick: () => { void toggle() },
        title: playing ? 'Stop reading' : 'Read aloud',
        style: { width: 24, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: 'none', background: 'transparent', cursor: busy ? 'default' : 'pointer', padding: 0, opacity: busy ? 0.5 : 1 },
      }, h(ReadIcon))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const status = makeStatusStore()
        const poll = async () => {
          try {
            const response = await fetch('/magpie-voice/status')
            const result = await response.json()
            status.set(response.ok && result?.running === true)
          } catch {
            status.set(false)
          }
        }
        ctx.effect(() => {
          void poll()
          const timer = setInterval(() => { void poll() }, 5000)
          return () => clearInterval(timer)
        }, 'magpie-tts-and-stt: status poll')

        ctx.slots.inject('conversation.input.activity', () => ctx.slots.register({
          name: 'conversation.input.activity', id: 'magpie-voice-mic', order: 30,
        }, props => h(MicButton, { status, inputActions: props.inputActions })))

        ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
          name: 'conversation.chat.assistant-actions', id: 'magpie-read-aloud', order: 30,
        }, props => h(ReadButton, { status, sessionId: props.sessionId, messageId: props.messageId })))
      },
    }
  },
})
