// TTS worker for the 拾页 app (adapted from mesm-tts/web/tts-worker.mjs): one voice loaded at a time, everything bundled.
//   - Heart voices (kind "paradee-v3") run on ./v3/ (pdn v3 engine + compact lossless PLX2 phonemizer, built-in OOV G2P).
//   - Phonon voices (kind "pv") run on ./pv/, reading front-end data from ./v2/ (as the mesm-tts page does).
// The eSpeak NG fallback (./espeak.mjs -> bundled ./phonemizer.js) is imported only when a word needs it, so it works offline.
//   in:  { op: "load", id, voice, model, kind, cfg: { engine, join, gain_db }, text? }
//        { op: "speak", id, text, speed }
//   out: { op: "loaded", id, engine, build, loadMs }   { op: "done", id, pcm, sampleRate, audioS, ... }   { op: "error", id, message }
import { normJoin, joinStream } from './pv/flow.mjs'
import * as pvEngine from './pv/pv.mjs'
import * as v3Engine from './v3/paradee.mjs'

let tts = null
let join = null
let gain = 1

const espeakUrl = new URL('./espeak.mjs', import.meta.url).href
let espeak = null
// eSpeak NG (1.3 MB, ~0.4 s of CPU to import and start) loads only when a word needs it. The engines warm it up in the background
// with phonemize("Hi.") once a voice speaks; "Hi" is in the lexicon, so that call is never a real one.
const lazyEspeak = async () => ({
  phonemize: (text, lang) => (text === 'Hi.' && !espeak ? Promise.resolve('') : (espeak ??= import(espeakUrl)).then((m) => m.phonemize(text, lang))),
})

async function fetchPdn(voice) {
  const url = new URL(`./voices/${voice}.pdn`, import.meta.url).href
  const r = await fetch(url)
  if (!r.ok) throw new Error(`语音模型加载失败（${voice}.pdn: HTTP ${r.status}）`)
  return new Uint8Array(await r.arrayBuffer())
}

self.onmessage = async ({ data: m }) => {
  try {
    if (m.op === 'load') {
      const pv = m.kind === 'pv'
      let next
      if (pv) {
        const relaxed = pvEngine.relaxedSimdSupported()
        const bytes = await fetchPdn(m.voice)
        next = await pvEngine.loadParadee({
          model: bytes,
          base: new URL('./v2/', import.meta.url).href,
          relaxed,
          wasm: new URL(`./pv/engine/${relaxed ? 'pdn_r' : 'pdn'}.wasm`, import.meta.url).href,
          join: m.cfg?.join,
          espeak: lazyEspeak,
        })
      } else {
        next = await v3Engine.loadParadee({
          model: m.model,
          int8: 2,
          base: new URL('./v3/', import.meta.url).href,
          text: m.text || undefined,
        })
      }
      tts = next
      join = normJoin(m.cfg?.join)
      gain = 10 ** ((m.cfg?.gain_db ?? 0) / 20)
      self.postMessage({
        op: 'loaded',
        id: m.id,
        engine: tts.info.engine ?? (pv ? 'pv' : 'pdn-v3'),
        build: tts.info.build,
        loadMs: tts.info.load_ms,
      })
      return
    }
    if (m.op !== 'speak') return
    if (!tts) throw new Error('语音引擎尚未加载')

    const t0 = performance.now()
    let synth = 0
    let g2p = 0
    let n = 0
    let first = 0
    let piece = 0
    const skipped = []
    const parts = []
    const timed = function* (it) {
      for (;;) {
        const t = performance.now()
        const r = it.next()
        synth += performance.now() - t
        if (r.done) return
        yield r.value
      }
    }

    // each sentence is phonemised once, on demand: the join of a sentence needs to know whether any later one will be spoken
    const S = tts.splitSentences(m.text)
    const plans = []
    const plan = (k) =>
      (plans[k] ??= (async () => {
        const t = performance.now()
        try {
          return { ps: (await tts.plan(S[k])).filter((p) => p.ids.length > 2) }
        } catch (e) {
          return { ps: [], err: String(e?.message || e) }
        } finally {
          g2p += performance.now() - t
        }
      })())

    for (let k = 0; k < S.length; k++) {
      const { ps, err } = await plan(k)
      if (err) {
        skipped.push({ sentence: S[k], message: err })
        continue
      }
      for (let p = 0; p < ps.length; p++) {
        const isLast = async () => {
          if (p < ps.length - 1) return false
          for (let q = k + 1; q < S.length; q++) if ((await plan(q)).ps.length) return false
          return true
        }
        for await (const value of joinStream(piece, timed(tts.engine.stream(ps[p].ids, m.speed ?? 1, 16, 40)), join, isLast)) {
          if (!first) first = performance.now() - t0
          n += value.length
          parts.push(value)
        }
        piece++
      }
    }
    const sampleRate = tts.sampleRate || 24000
    if (!n) {
      // Nothing speakable (for example a line left in Chinese): answer with a short silence, like the desktop
      // engine does, so playback moves on to the next line instead of stopping on an error.
      const silent = new Int16Array(Math.round(sampleRate / 100))
      self.postMessage(
        {
          op: 'done',
          id: m.id,
          pcm: silent,
          sampleRate,
          audioS: silent.length / sampleRate,
          build: tts.info.build,
          synthMs: synth,
          g2pMs: g2p,
          firstMs: 0,
          totalMs: performance.now() - t0,
          skipped,
        },
        [silent.buffer],
      )
      return
    }

    // the voice's level, then a soft knee above 0.9 (as mesm-tts tts-worker.mjs), into 16-bit PCM
    const all = new Float32Array(n)
    let o = 0
    for (const c of parts) {
      all.set(c, o)
      o += c.length
    }
    const pcm = new Int16Array(n)
    for (let i = 0; i < n; i++) {
      const y = all[i] * gain
      const a = Math.abs(y)
      const v = a <= 0.9 ? y : Math.sign(y) * (0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1))
      pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff
    }
    self.postMessage(
      {
        op: 'done',
        id: m.id,
        pcm,
        sampleRate,
        audioS: n / sampleRate,
        build: tts.info.build,
        synthMs: synth,
        g2pMs: g2p,
        firstMs: first,
        totalMs: performance.now() - t0,
        skipped,
      },
      [pcm.buffer],
    )
  } catch (e) {
    self.postMessage({ op: 'error', id: m.id, message: String(e?.message || e) })
  }
}
