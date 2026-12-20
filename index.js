/**
 * Self-contained Magpie speech plugin for DeepSeek Harness.
 *
 * Host half: probes the local Magpie gateway on activation and every 50 seconds,
 * and exposes same-origin HTTP routes for the browser buttons. No official voice
 * UI bundle is required, so no plugin prompts appear.
 *
 * @module @vzqwq/dsh-magpie-tts-and-stt
 */
import { randomUUID } from 'node:crypto'

export const name = 'magpie-tts-and-stt'
export const inject = ['webServer', 'sessions', 'sessionPersistence']

const DEFAULT_BASE_URL = 'http://127.0.0.1:3425/v1'
const DEFAULT_STT_MODEL = 'workbuddy/workbuddy-transcribe'
const DEFAULT_TTS_MODEL = 'workbuddy/workbuddy-tts'
const DEFAULT_VOICE = 'alloy'
const DEFAULT_CHECK_INTERVAL_MS = 50000
const DEFAULT_TIMEOUT_MS = 5000
const LOG_TAG = '[magpie-tts-and-stt]'

function readConfig(config) {
  const source = config && typeof config === 'object' ? config : {}
  return {
    baseUrl: typeof source.baseUrl === 'string' && source.baseUrl.length > 0
      ? source.baseUrl.replace(/\/+$/, '') : DEFAULT_BASE_URL,
    sttModel: typeof source.sttModel === 'string' && source.sttModel.length > 0 ? source.sttModel : DEFAULT_STT_MODEL,
    ttsModel: typeof source.ttsModel === 'string' && source.ttsModel.length > 0 ? source.ttsModel : DEFAULT_TTS_MODEL,
    voice: typeof source.voice === 'string' && source.voice.length > 0 ? source.voice : DEFAULT_VOICE,
    checkIntervalMs: Number.isFinite(source.checkIntervalMs) && source.checkIntervalMs >= 1000
      ? source.checkIntervalMs : DEFAULT_CHECK_INTERVAL_MS,
    timeoutMs: Number.isFinite(source.timeoutMs) && source.timeoutMs >= 500 ? source.timeoutMs : DEFAULT_TIMEOUT_MS,
  }
}

function createMonitor(options) {
  let running = false
  let probed = false
  let timer = undefined

  const probe = async () => {
    let next = false
    try {
      const response = await fetch(`${options.baseUrl}/models`, { signal: AbortSignal.timeout(options.timeoutMs) })
      next = response.ok
    } catch {
      next = false
    }
    if (!probed || next !== running) {
      probed = true
      running = next
      console.info(LOG_TAG, `Magpie ${next ? 'online' : 'offline'}`)
    }
  }

  return {
    get running() { return running },
    start() {
      void probe()
      timer = setInterval(() => { void probe() }, options.checkIntervalMs)
    },
    stop() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
    },
  }
}

function sendJson(res, value, status = 200) {
  const body = Buffer.from(JSON.stringify(value))
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': body.length,
  })
  res.end(body)
}

async function readBody(req, maxBytes = 16 * 1024 * 1024) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > maxBytes) throw new Error('request body too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

function wavDataChunk(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  const ascii = (offset, count) => {
    let text = ''
    for (let i = 0; i < count; i++) text += String.fromCharCode(view.getUint8(offset + i))
    return text
  }
  if (buffer.byteLength < 12 || ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WAVE') {
    throw new Error('Magpie TTS returned data that is not a WAV file')
  }
  let offset = 12
  while (offset + 8 <= buffer.byteLength) {
    const id = ascii(offset, 4)
    const size = view.getUint32(offset + 4, true)
    const start = offset + 8
    if (id === 'data') return { start, size }
    offset = start + size + (size % 2)
  }
  throw new Error('Magpie TTS WAV has no data chunk')
}

function multipartBody(recording, model) {
  const boundary = `dsh-magpie-${randomUUID()}`
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\n${model}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="recording.wav"\r\nContent-Type: audio/wav\r\n\r\n`),
    Buffer.from(recording),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])
  return { body, contentType: `multipart/form-data; boundary=${boundary}` }
}

async function transcribe(options, recording, signal) {
  const { body, contentType } = multipartBody(recording, options.sttModel)
  const response = await fetch(`${options.baseUrl}/audio/transcriptions`, {
    method: 'POST', headers: { 'Content-Type': contentType }, body, signal,
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`Magpie STT HTTP ${response.status}: ${detail.slice(0, 200)}`)
  }
  const payload = await response.json()
  if (typeof payload?.text !== 'string') throw new Error('Magpie STT returned no text')
  return payload.text
}

async function synthesize(options, text, voice, signal) {
  const response = await fetch(`${options.baseUrl}/audio/speech`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: options.ttsModel, input: text, voice: voice || options.voice }),
    signal,
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`Magpie TTS HTTP ${response.status}: ${detail.slice(0, 200)}`)
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength === 0) throw new Error('Magpie TTS returned no audio')
  const chunk = wavDataChunk(bytes)
  const end = chunk.start + chunk.size
  if (end > bytes.byteLength) throw new Error('Magpie TTS WAV data chunk is truncated')
  return bytes.slice(chunk.start, end)
}

function textOfMessage(message) {
  if (!message || message.role !== 'assistant') return ''
  return (message.content || []).filter(block => block && block.type === 'text').map(block => block.text).join('')
}

function findInEvents(events, messageId) {
  for (const event of events) {
    if (event.type === 'assistant/message' && event.data?.message?.id === messageId) {
      return textOfMessage(event.data.message)
    }
  }
  return ''
}

async function findAssistantText(ctx, sessionId, messageId) {
  const live = ctx.sessions?.get(sessionId)
  if (live !== undefined) {
    await ctx.sessions.flush(live)
    const found = findInEvents(live.snapshotEvents(), messageId)
    if (found !== '') return found
  }
  const stored = live === undefined ? await ctx.sessionPersistence?.stat(sessionId) : undefined
  if (live === undefined && stored === undefined) return ''
  await using handle = await ctx.sessionPersistence.open(sessionId, 'read')
  const length = live?.seq ?? stored?.eventCount
  const WINDOW = 256
  if (length !== undefined) {
    for (let stop = length; stop > 0; stop -= WINDOW) {
      const from = Math.max(0, stop - WINDOW)
      const { events } = await handle.read(from, stop - from)
      const found = findInEvents(events, messageId)
      if (found !== '') return found
    }
    return ''
  }
  for (let from = 0; ; from += WINDOW) {
    const { events } = await handle.read(from, WINDOW)
    const found = findInEvents(events, messageId)
    if (found !== '' || events.length < WINDOW) return found
  }
}

export function apply(ctx, config = {}) {
  const options = readConfig(config)
  const monitor = createMonitor(options)
  ctx.effect(() => () => { monitor.stop() }, 'magpie-tts-and-stt: monitor')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/magpie-voice/status',
    auth: 'anonymous',
    handler: (req, res) => sendJson(res, { running: monitor.running }),
  }), 'magpie-tts-and-stt: status route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/magpie-voice/transcribe',
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        const bytes = await readBody(req)
        if (bytes.length === 0) return sendJson(res, { error: 'empty audio' }, 400)
        const text = await transcribe(options, new Uint8Array(bytes), new AbortController().signal)
        return sendJson(res, { text })
      } catch (error) {
        return sendJson(res, { error: error instanceof Error ? error.message : String(error) }, 500)
      }
    },
  }), 'magpie-tts-and-stt: transcribe route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/magpie-voice/synthesize',
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        const raw = await readBody(req)
        const body = JSON.parse(raw.toString('utf8'))
        if (typeof body?.text !== 'string' || body.text.length === 0) return sendJson(res, { error: 'empty text' }, 400)
        const pcm = await synthesize(options, body.text, body.voice, new AbortController().signal)
        res.writeHead(200, {
          'Content-Type': 'audio/wav',
          'Cache-Control': 'no-store',
          'Content-Length': pcm.length,
        })
        res.end(Buffer.from(pcm))
      } catch (error) {
        if (!res.headersSent) return sendJson(res, { error: error instanceof Error ? error.message : String(error) }, 500)
        res.end()
      }
    },
  }), 'magpie-tts-and-stt: synthesize route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/magpie-voice/message',
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        const raw = await readBody(req)
        const body = JSON.parse(raw.toString('utf8'))
        if (typeof body?.sessionId !== 'string' || typeof body?.messageId !== 'string') {
          return sendJson(res, { error: 'sessionId and messageId required' }, 400)
        }
        const text = await findAssistantText(ctx, body.sessionId, body.messageId)
        return sendJson(res, { text })
      } catch (error) {
        return sendJson(res, { error: error instanceof Error ? error.message : String(error) }, 500)
      }
    },
  }), 'magpie-tts-and-stt: message route')

  monitor.start()
  console.info(LOG_TAG, `ready (baseUrl=${options.baseUrl}, interval=${options.checkIntervalMs}ms)`)
}
