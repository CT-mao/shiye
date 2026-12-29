// Local TTS for the reader: reuses the mesm-tts web engines deployed in ../mesm-tts.
//   heart                -> pdn v3 engine (v3 / v4 / v2g_v3 models, built-in OOV G2P, no eSpeak needed)
//   other 9 voices       -> Phonon pv engine with web/voices/<id>.pdn
// Engines are cached per voice+model (LRU 3) and return 24 kHz mono 16-bit WAV.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..')
export const MESM_ROOT = join(ROOT, 'mesm-tts')
const modUrl = (rel) => pathToFileURL(join(MESM_ROOT, rel)).href

export const voices = JSON.parse(readFileSync(join(MESM_ROOT, 'voices.json'), 'utf8')).voices
export const SAMPLE_RATE = 24000

const engines = new Map()

async function loadEngine(voiceId, model) {
  const v = voices[voiceId]
  if (!v) throw Object.assign(new Error(`未知音色 "${voiceId}"，可选：${Object.keys(voices).join(', ')}`), { status: 400 })

  if (v.engine === 'paradee') {
    const m = model || v.v3_default_model || v.default_model
    if (v.v3_models && m in v.v3_models) {
      const { loadParadee } = await import(modUrl('web/v3/paradee.mjs'))
      const tts = await loadParadee({ model: m, int8: 2 })
      return { tts, label: `${v.name} ${m}`, gainDb: v.gain_db }
    }
    if (v.models && m in v.models) {
      const { loadParadee } = await import(modUrl('web/v2/paradee.mjs'))
      const tts = await loadParadee({ model: m, espeak: async () => ({ phonemize: async (t) => t }) })
      return { tts, label: `${v.name} ${m}`, gainDb: v.gain_db }
    }
    const names = [...Object.keys(v.v3_models || {}), ...Object.keys(v.models || {})]
    throw Object.assign(new Error(`音色 ${voiceId} 没有模型 "${m}"，可选：${names.join(', ')}`), { status: 400 })
  }

  // Phonon voices (pv engine; front-end data shared with web/v2/)
  const { loadParadee, relaxedSimdSupported } = await import(modUrl('web/pv/pv.mjs'))
  const relaxed = relaxedSimdSupported()
  const bytes = new Uint8Array(readFileSync(join(MESM_ROOT, v.pdn)))
  const tts = await loadParadee({
    model: bytes,
    base: new URL('web/v2/', pathToFileURL(join(MESM_ROOT, 'x')).href).href,
    relaxed,
    wasm: join(MESM_ROOT, 'web/pv/engine', relaxed ? 'pdn_r.wasm' : 'pdn.wasm'),
    join: v.join,
    espeak: async () => ({ phonemize: async (t) => t }),
  })
  return { tts, label: v.name, gainDb: v.gain_db }
}

export async function getEngine(voiceId, model) {
  const v = voices[voiceId]
  if (!v) throw Object.assign(new Error(`未知音色 "${voiceId}"`), { status: 400 })
  const key = v.engine === 'paradee' ? `${voiceId}:${model || v.v3_default_model || v.default_model}` : voiceId
  if (engines.has(key)) {
    const e = engines.get(key)
    engines.delete(key)
    engines.set(key, e)
    return e
  }
  const e = await loadEngine(voiceId, model)
  engines.set(key, e)
  while (engines.size > 3) engines.delete(engines.keys().next().value)
  return e
}

export function encodeWav(y, gainDb) {
  const g = 10 ** ((gainDb || 0) / 20)
  const wav = Buffer.alloc(44 + 2 * y.length)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + 2 * y.length, 4)
  wav.write('WAVE', 8)
  wav.write('fmt ', 12)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(SAMPLE_RATE, 24)
  wav.writeUInt32LE(2 * SAMPLE_RATE, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(2 * y.length, 40)
  for (let i = 0; i < y.length; i++) {
    const s = y[i] * g
    const a = Math.abs(s)
    // soft knee above 0.9, same as mesm-tts tts-worker.mjs
    const v = a <= 0.9 ? s : Math.sign(s) * (0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1))
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + 2 * i)
  }
  return wav
}

export async function synthesize({ text, voice = 'heart', model, speed = 1 }) {
  if (typeof text !== 'string' || !text.trim()) throw Object.assign(new Error('缺少 text 参数'), { status: 400 })
  if (text.length > 20000) throw Object.assign(new Error('text 过长（最多 20000 字符）'), { status: 400 })
  const sp = Number(speed)
  if (!(sp >= 0.5 && sp <= 2)) throw Object.assign(new Error('speed 需在 0.5–2 之间'), { status: 400 })

  const t0 = performance.now()
  const { tts, label, gainDb } = await getEngine(voice, model)
  const loadMs = performance.now() - t0
  const t1 = performance.now()
  const y = await tts.synth(text.trim(), { speed: sp })
  const ms = performance.now() - t1
  const seconds = y.length / tts.sampleRate
  return { wav: encodeWav(y, gainDb), label, seconds, ms, loadMs, build: tts.info?.build || '' }
}

export function voiceList() {
  return Object.entries(voices).map(([id, v]) => ({
    id,
    name: v.name,
    gender: v.gender,
    accent: v.accent,
    tag: v.tag,
    about: v.about,
    engine: v.engine === 'paradee' ? 'heart (paradee v3)' : 'phonon (pv)',
    defaultModel: v.engine === 'paradee' ? v.v3_default_model || v.default_model : undefined,
  }))
}
