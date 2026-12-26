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

    const SAMPLE_RATE = 16000
    const STREAM_INTERVAL_MS = 600
    const MIN_STREAM_SAMPLES = 4800
    const MAX_RECORDING_MS = 60000
    const STOP_GRACE_MS = 250
    const FINAL_PADDING_SAMPLES = 4800
    const SILENCE_MIN_RMS = 0.006
    const SILENCE_MAX_RMS = 0.03
    const SILENCE_RATIO = 0.12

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
      view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE * 2, true)
      view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data')
      view.setUint32(40, samples.length * 2, true)
      for (let i = 0; i < samples.length; i++) {
        const value = Math.max(-1, Math.min(1, samples[i]))
        view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true)
      }
      return bytes
    }

    function describeError(error) {
      if (error && typeof error.name === 'string') {
        if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return '麦克风权限被拒绝'
        if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') return '未找到麦克风设备'
        if (error.name === 'NotReadableError') return '麦克风被其他程序占用'
      }
      return error instanceof Error ? error.message : String(error)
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

    function cleanSpeechText(text) {
      return text
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/[*_~#>]+/g, ' ')
        .replace(/\r/g, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{2,}/g, '\n')
        .trim()
    }

    function splitSpeechSegments(text, chunkSize = 100) {
      const clean = cleanSpeechText(text)
      if (clean === '') return []
      const sentences = clean.replace(/\n+/g, '。').match(/[^。！？!?；;.]+[。！？!?；;.]*/g) || [clean]
      const pieces = []
      for (const raw of sentences) {
        const sentence = raw.trim()
        if (sentence === '') continue
        if (sentence.length <= chunkSize) { pieces.push(sentence); continue }
        const parts = sentence.match(/[^，,、：:]+[，,、：:]*/g) || [sentence]
        let buffer = ''
        for (const rawPart of parts) {
          let part = rawPart.trim()
          while (part.length > chunkSize) {
            if (buffer !== '') { pieces.push(buffer); buffer = '' }
            pieces.push(part.slice(0, chunkSize))
            part = part.slice(chunkSize)
          }
          if (part === '') continue
          if (buffer !== '' && buffer.length + part.length > chunkSize) { pieces.push(buffer); buffer = part }
          else buffer += part
        }
        if (buffer !== '') pieces.push(buffer)
      }
      const segments = []
      let current = ''
      for (const piece of pieces) {
        if (current !== '' && current.length + piece.length > chunkSize) { segments.push(current); current = piece }
        else current += piece
      }
      if (current !== '') segments.push(current)
      return segments
    }

    function collectSamples(session, limit) {
      const count = Math.max(0, Math.min(session.totalSamples, limit ?? session.totalSamples))
      const merged = new Float32Array(count)
      let offset = 0
      for (const chunk of session.samples) {
        if (offset >= count) break
        const take = Math.min(chunk.length, count - offset)
        merged.set(take === chunk.length ? chunk : chunk.subarray(0, take), offset)
        offset += take
      }
      return merged
    }

    function releaseAudio(session) {
      session.released = true
      if (session.timer !== null) { clearInterval(session.timer); session.timer = null }
      if (session.maxTimer !== null) { clearTimeout(session.maxTimer); session.maxTimer = null }
      if (session.controller) { try { session.controller.abort() } catch {} session.controller = null }
      try { if (session.processor) session.processor.disconnect() } catch {}
      try { if (session.source) session.source.disconnect() } catch {}
      try { if (session.sink) session.sink.disconnect() } catch {}
      try { session.stream?.getTracks().forEach(track => track.stop()) } catch {}
      const context = session.context
      session.context = null
      if (context && context.state !== 'closed') void context.close().catch(() => {})
    }

    function insertFallback(inputActions, text, span) {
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
      return inserted
    }

    function applyTranscript(session, inputActions, text, isFinal) {
      const insertion = session.insertion
      if (!insertion || text.length === 0) return
      if (insertion.mode === 'append') {
        if (!isFinal) return
        insertFallback(inputActions, text, insertion.span)
        return
      }
      if (session.liveDraft !== insertion.appliedDraft && !insertion.appliedDrafts.has(session.liveDraft)) {
        insertion.mode = 'append'
        if (!isFinal) return
        insertFallback(inputActions, text, insertion.span)
        return
      }
      const candidate = insertion.baseDraft.slice(0, insertion.start) + text + insertion.baseDraft.slice(insertion.end)
      inputActions.setDraft(candidate)
      insertion.appliedDraft = candidate
      insertion.appliedDrafts.add(candidate)
      session.liveDraft = candidate
      insertion.lastText = text
    }

    function MicButton({ status, inputActions, useInput }) {
      const running = React.useSyncExternalStore(status.subscribe, status.getSnapshot)
      const liveDraft = useInput(s => s.draft)
      const hasReferences = useInput(s => s.occurrences.length > 0)
      const [phase, setPhase] = React.useState('idle')
      const [error, setError] = React.useState('')
      const sessionRef = React.useRef(null)
      const liveDraftRef = React.useRef(liveDraft)
      const hasReferencesRef = React.useRef(hasReferences)
      liveDraftRef.current = liveDraft
      hasReferencesRef.current = hasReferences
      if (sessionRef.current) sessionRef.current.liveDraft = liveDraft

      const cancel = () => {
        const session = sessionRef.current
        if (!session) return
        session.cancelled = true
        releaseAudio(session)
        sessionRef.current = null
        setPhase('idle')
      }

      React.useEffect(() => () => { cancel() }, [])

      const sendPartial = async (session) => {
        if (session.cancelled || session.finishing || session.inFlight) return
        if (session.insertion?.mode !== 'set') return
        const total = session.totalSamples
        if (total < MIN_STREAM_SAMPLES) return
        let boundarySamples = total
        if (session.lastSilentChunk >= 0) {
          const silentBoundary = session.chunkEnds[session.lastSilentChunk] ?? 0
          if (silentBoundary > session.lastSentSamples) boundarySamples = silentBoundary
          else if (total - session.lastSentSamples < MIN_STREAM_SAMPLES) return
        } else if (total - session.lastSentSamples < MIN_STREAM_SAMPLES) return
        if (boundarySamples <= session.lastSentSamples) return
        session.inFlight = true
        const controller = new AbortController()
        session.controller = controller
        try {
          const response = await fetch('/magpie-voice/transcribe', {
            method: 'POST', body: encodeWave(collectSamples(session, boundarySamples)), signal: controller.signal,
          })
          const result = await response.json()
          if (!response.ok) throw new Error(result?.error || 'transcribe failed')
          if (session.cancelled || session.finishing || sessionRef.current !== session) return
          session.lastSentSamples = boundarySamples
          const text = typeof result?.text === 'string' ? result.text : ''
          if (text.length > 0) applyTranscript(session, inputActions, text, false)
        } catch {
          // Partial failures stay silent; the final request reports errors.
        } finally {
          if (session.controller === controller) session.controller = null
          session.inFlight = false
        }
      }

      const finish = async () => {
        const session = sessionRef.current
        if (!session || session.finishing || session.phase !== 'recording') return
        session.finishing = true
        if (session.timer !== null) { clearInterval(session.timer); session.timer = null }
        if (session.controller) { try { session.controller.abort() } catch {} session.controller = null }
        setPhase('busy')
        try {
          await new Promise(resolve => setTimeout(resolve, STOP_GRACE_MS))
          if (session.cancelled) { releaseAudio(session); return }
          const samples = collectSamples(session, session.totalSamples)
          releaseAudio(session)
          if (samples.length === 0) throw new Error('没有录到音频')
          const padded = new Float32Array(samples.length + FINAL_PADDING_SAMPLES)
          padded.set(samples)
          const response = await fetch('/magpie-voice/transcribe', { method: 'POST', body: encodeWave(padded) })
          const result = await response.json()
          if (!response.ok) throw new Error(result?.error || '转写失败')
          const text = typeof result?.text === 'string' ? result.text : ''
          if (text.length > 0) {
            applyTranscript(session, inputActions, text, true)
          } else if (session.insertion?.lastText.length === 0) {
            setError('没有识别到文字')
          }
        } catch (failure) {
          setError(describeError(failure))
        } finally {
          if (sessionRef.current === session) sessionRef.current = null
          setPhase('idle')
        }
      }

      const start = async () => {
        if (!navigator.mediaDevices || typeof AudioContext === 'undefined') return
        if (sessionRef.current) return
        setError('')
        setPhase('requesting')
        const baseDraft = liveDraftRef.current
        const span = inputActions?.captureInsertion ? inputActions.captureInsertion() : undefined
        const startPos = span && Number.isFinite(span.start) ? span.start : baseDraft.length
        const endPos = span && Number.isFinite(span.end) ? span.end : startPos
        const session = {
          phase: 'requesting', cancelled: false, finishing: false, released: false, inFlight: false,
          samples: [], totalSamples: 0, chunkEnds: [], peakRms: 0, lastSilentChunk: -1, lastSentSamples: 0,
          timer: null, maxTimer: null, controller: null,
          stream: null, context: null, source: null, processor: null, sink: null,
          liveDraft: baseDraft,
          insertion: {
            baseDraft, start: startPos, end: endPos, span, lastText: '', appliedDraft: baseDraft,
            appliedDrafts: new Set([baseDraft]),
            mode: hasReferencesRef.current ? 'append' : 'set',
          },
        }
        sessionRef.current = session
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true }, video: false,
          })
          if (session.cancelled) { stream.getTracks().forEach(track => track.stop()); return }
          session.stream = stream
          const context = new AudioContext({ sampleRate: SAMPLE_RATE })
          session.context = context
          if (context.state === 'suspended') void context.resume().catch(() => {})
          const source = context.createMediaStreamSource(stream)
          const processor = context.createScriptProcessor(4096, 1, 1)
          processor.onaudioprocess = event => {
            if (session.cancelled || session.released) return
            const input = event.inputBuffer.getChannelData(0)
            const copy = new Float32Array(input)
            session.samples.push(copy)
            session.totalSamples += copy.length
            session.chunkEnds.push(session.totalSamples)
            let sum = 0
            for (let i = 0; i < copy.length; i++) sum += copy[i] * copy[i]
            const rms = Math.sqrt(sum / copy.length)
            if (rms > session.peakRms) session.peakRms = rms
            const threshold = Math.min(SILENCE_MAX_RMS, Math.max(SILENCE_MIN_RMS, session.peakRms * SILENCE_RATIO))
            if (rms < threshold) session.lastSilentChunk = session.samples.length - 1
          }
          const sink = context.createGain()
          sink.gain.value = 0
          source.connect(processor)
          processor.connect(sink)
          sink.connect(context.destination)
          session.source = source
          session.processor = processor
          session.sink = sink
          session.phase = 'recording'
          setPhase('recording')
          session.timer = setInterval(() => { void sendPartial(session) }, STREAM_INTERVAL_MS)
          session.maxTimer = setTimeout(() => { void finish() }, MAX_RECORDING_MS)
        } catch (failure) {
          releaseAudio(session)
          if (sessionRef.current === session) sessionRef.current = null
          if (!session.cancelled) {
            setError(describeError(failure))
            setPhase('idle')
          }
        }
      }

      if (!running) return null
      const busy = phase === 'busy'
      const requesting = phase === 'requesting'
      const label = error
        ? error
        : phase === 'recording' ? '停止录音'
          : requesting ? '正在请求麦克风权限'
            : busy ? '正在识别' : '语音输入'
      return h('span', { title: label, style: { display: 'inline-flex', alignItems: 'center' } },
        h('button', {
          type: 'button', disabled: busy || requesting, 'aria-label': label,
          onClick: () => { if (phase === 'recording') void finish(); else void start() },
          style: {
            width: 30, height: 30, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            border: 'none', background: 'transparent', cursor: busy || requesting ? 'default' : 'pointer',
            padding: 0, opacity: busy || requesting ? 0.5 : 1,
          },
        }, phase === 'recording' ? h(StopIcon) : h(MicIcon)))
    }

    function ReadButton({ status, sessionId, messageId }) {
      const running = React.useSyncExternalStore(status.subscribe, status.getSnapshot)
      const [busy, setBusy] = React.useState(false)
      const [playing, setPlaying] = React.useState(false)
      const [error, setError] = React.useState('')
      const sessionRef = React.useRef(null)

      const stop = (keepError) => {
        const session = sessionRef.current
        if (!session) return
        session.cancelled = true
        sessionRef.current = null
        for (const controller of session.controllers) { try { controller.abort() } catch {} }
        session.controllers.clear()
        for (const source of session.sources) { try { source.stop() } catch {} }
        session.sources.clear()
        const context = session.context
        if (context && context.state !== 'closed') void context.close().catch(() => {})
        setPlaying(false)
        setBusy(false)
        if (!keepError) setError('')
      }

      React.useEffect(() => () => { stop(true) }, [])

      const start = async () => {
        if (!sessionId || !messageId) return
        setError('')
        setBusy(true)
        const context = new (window.AudioContext || window.webkitAudioContext)()
        const session = {
          cancelled: false, context, sources: new Set(), controllers: new Set(),
          nextStartTime: 0, allScheduled: false,
        }
        sessionRef.current = session
        if (context.state === 'suspended') void context.resume().catch(() => {})
        try {
          const infoResponse = await fetch('/magpie-voice/message', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId, messageId }),
          })
          const info = await infoResponse.json()
          if (!infoResponse.ok) throw new Error(info?.error || '读取回复失败')
          if (session.cancelled) return
          const segments = typeof info?.text === 'string' ? splitSpeechSegments(info.text) : []
          if (segments.length === 0) { stop(true); setError('没有可朗读的文字'); return }

          const fetchSegment = (index) => {
            const controller = new AbortController()
            session.controllers.add(controller)
            return (async () => {
              const response = await fetch('/magpie-voice/synthesize', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: segments[index] }),
                signal: controller.signal,
              })
              if (!response.ok) {
                const detail = await response.json().catch(() => ({}))
                throw new Error(detail?.error || '语音合成失败')
              }
              const bytes = await response.arrayBuffer()
              session.controllers.delete(controller)
              if (session.cancelled) return null
              return await context.decodeAudioData(bytes)
            })()
          }

          const PREFETCH = 2
          const tasks = []
          const prefetch = (index) => {
            if (index < segments.length && tasks[index] === undefined) tasks[index] = fetchSegment(index)
          }
          prefetch(0)
          prefetch(1)
          let started = false
          for (let i = 0; i < segments.length; i++) {
            if (session.cancelled) return
            const buffer = await tasks[i]
            if (session.cancelled) return
            if (!buffer) continue
            prefetch(i + PREFETCH)
            const source = context.createBufferSource()
            source.buffer = buffer
            source.connect(context.destination)
            const startAt = Math.max(context.currentTime + 0.05, session.nextStartTime)
            session.nextStartTime = startAt + buffer.duration
            session.sources.add(source)
            source.onended = () => {
              session.sources.delete(source)
              if (sessionRef.current !== session) return
              if (session.allScheduled && session.sources.size === 0) {
                sessionRef.current = null
                setPlaying(false)
                setBusy(false)
                if (context.state !== 'closed') void context.close().catch(() => {})
              }
            }
            source.start(startAt)
            if (!started) { started = true; setBusy(false); setPlaying(true) }
          }
          session.allScheduled = true
          if (session.sources.size === 0) {
            sessionRef.current = null
            setPlaying(false)
            setBusy(false)
            if (context.state !== 'closed') void context.close().catch(() => {})
          }
        } catch (failure) {
          if (sessionRef.current === session) {
            stop(true)
            setError(describeError(failure))
          }
        }
      }

      if (!running) return null
      const label = error ? error : busy ? '正在合成语音' : playing ? '停止朗读' : '朗读'
      return h('button', {
        type: 'button', 'aria-label': label,
        onClick: () => { if (sessionRef.current) stop(false); else void start() },
        title: label,
        style: { width: 24, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, opacity: busy ? 0.5 : 1 },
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
        }, props => h(MicButton, { status, inputActions: props.inputActions, useInput: props.useInput })))

        ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
          name: 'conversation.chat.assistant-actions', id: 'magpie-read-aloud', order: 30,
        }, props => h(ReadButton, { status, sessionId: props.sessionId, messageId: props.messageId })))
      },
    }
  },
})
