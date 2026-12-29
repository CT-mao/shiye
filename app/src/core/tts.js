// Local TTS for the 拾页 app (port of reader/lib/tts.js): the mesm-tts web engines run inside a module worker
// (tts/worker.js, bundled from mesm-tts/web) and return 24 kHz mono 16-bit WAV.
//   heart           -> pdn v3 engine (v3 / v4 / v2g_v3 models, built-in OOV G2P, no eSpeak needed)
//   other 9 voices  -> Phonon pv engine with tts/voices/<id>.pdn
// Everything is bundled: synthesis works offline.
import { registerPlugin } from '@capacitor/core'
import { loadAssetJson, assetUrl } from '../assets.js'
import { isNative, platform } from '../platform.js'

export const SAMPLE_RATE = 24000

const httpError = (status, message) => Object.assign(new Error(message), { status })

// NeuTTS Mini 1 voices: the native plugin "NeuTts" (Android: NeuTtsPlugin.java + libneutts.so; iOS: NeuTtsPlugin.swift +
// NeuTTS.xcframework), see app/native/README.md. The model is loaded lazily on the first synthesis (about 1-2 s).
export const NEU_VOICES = [
  { id: 'neu-amelia', speaker: 'amelia', name: 'Amelia', gender: 'female', accent: 'us', lang: 'en', tag: 'NeuTTS', about: 'NeuTTS Mini 1 neural voice running natively on the phone. Clear American English.' },
  { id: 'neu-oscar', speaker: 'oscar', name: 'Oscar', gender: 'male', accent: 'us', lang: 'en', tag: 'NeuTTS', about: 'NeuTTS Mini 1 neural voice running natively on the phone. Warm American English.' },
  { id: 'neu-wei', speaker: 'wei', name: 'Wei', gender: 'male', accent: 'cn', lang: 'zh', tag: 'NeuTTS', about: 'NeuTTS Mini 1 Mandarin voice running natively on the phone.' },
  { id: 'neu-mei', speaker: 'mei', name: 'Mei', gender: 'female', accent: 'cn', lang: 'zh', tag: 'NeuTTS', about: 'NeuTTS Mini 1 Mandarin voice running natively on the phone.' },
  { id: 'neu-hao', speaker: 'hao', name: 'Hao', gender: 'male', accent: 'cn', lang: 'zh', tag: 'NeuTTS', about: 'NeuTTS Mini 1 Mandarin voice running natively on the phone.' },
]

let neuPlugin = null
let neuChecked = false
// null until the plugin has been asked; false when the native part is missing (an Android build without jniLibs/arm64-v8a,
// or an iOS build without NeuTTS.xcframework: there the plugin is not registered and status() fails)
let neuSupported = null

export function neuAvailable() {
  if (!neuChecked) {
    neuChecked = true
    try {
      if (isNative && (platform === 'android' || platform === 'ios')) neuPlugin = registerPlugin('NeuTts')
    } catch (e) {
      neuPlugin = null
    }
  }
  return !!neuPlugin
}

let voices = {}
let initPromise = null

export function initTts() {
  if (!initPromise) {
    initPromise = loadAssetJson('tts/voices.json')
      .then((j) => {
        voices = j.voices || {}
      })
      .catch((e) => console.warn('[tts] voices.json not loaded:', e?.message || e))
      // Ask the native plugin whether its native part is there: a build without it offers no Neu voices.
      .then(async () => {
        if (!neuAvailable()) return
        try {
          const st = await neuPlugin.status()
          neuSupported = !!st && st.supported !== false
        } catch (e) {
          neuSupported = false
          console.warn('[tts] NeuTTS unavailable:', e?.message || e)
        }
      })
  }
  return initPromise
}

export function voiceList() {
  const list = Object.entries(voices).map(([id, v]) => ({
    id,
    name: v.name,
    gender: v.gender,
    accent: v.accent,
    tag: v.tag,
    about: v.about,
    engine: v.engine === 'paradee' ? 'heart (paradee v3)' : 'phonon (pv)',
    defaultModel: v.engine === 'paradee' ? v.v3_default_model || v.default_model : undefined,
  }))
  if (neuAvailable() && neuSupported !== false) {
    for (const v of NEU_VOICES) {
      list.push({ id: v.id, name: v.name, gender: v.gender, accent: v.accent, tag: v.tag, about: v.about, engine: 'neutts-mini-1' })
    }
  }
  return list
}

/* ---------- worker client (one request at a time) ---------- */

let worker = null
let loadedKey = null
let seq = 0
let chain = Promise.resolve()
const pending = new Map()

function failAll(err) {
  for (const p of pending.values()) p.reject(err)
  pending.clear()
}

function getWorker() {
  if (!worker) {
    worker = new Worker(assetUrl('tts/worker.js'), { type: 'module' })
    worker.onmessage = ({ data: m }) => {
      const p = pending.get(m.id)
      if (!p) return
      if (m.op === 'loaded' || m.op === 'done') {
        pending.delete(m.id)
        p.resolve(m)
      } else if (m.op === 'error') {
        pending.delete(m.id)
        p.reject(new Error(m.message || '语音合成失败'))
      }
    }
    worker.onerror = (e) => {
      loadedKey = null
      failAll(new Error('语音引擎加载失败：' + (e?.message || 'worker error')))
      try {
        worker.terminate()
      } catch {}
      worker = null
    }
    worker.onmessageerror = () => failAll(new Error('语音引擎返回了无法读取的数据'))
  }
  return worker
}

function request(msg) {
  const run = () =>
    new Promise((resolve, reject) => {
      const id = ++seq
      pending.set(id, { resolve, reject })
      try {
        getWorker().postMessage({ ...msg, id })
      } catch (e) {
        pending.delete(id)
        reject(e)
      }
    })
  const p = chain.then(run, run)
  chain = p.then(
    () => {},
    () => {},
  )
  return p
}

/* ---------- WAV encoding ---------- */

export function encodeWav(pcm, sampleRate = SAMPLE_RATE) {
  const bytes = 44 + pcm.length * 2
  const out = new Uint8Array(bytes)
  const dv = new DataView(out.buffer)
  const ascii = (off, s) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i))
  }
  ascii(0, 'RIFF')
  dv.setUint32(4, 36 + pcm.length * 2, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  dv.setUint32(16, 16, true)
  dv.setUint16(20, 1, true)
  dv.setUint16(22, 1, true)
  dv.setUint32(24, sampleRate, true)
  dv.setUint32(28, 2 * sampleRate, true)
  dv.setUint16(32, 2, true)
  dv.setUint16(34, 16, true)
  ascii(36, 'data')
  dv.setUint32(40, pcm.length * 2, true)
  for (let i = 0; i < pcm.length; i++) dv.setInt16(44 + i * 2, pcm[i], true)
  return out
}

/* ---------- NeuTTS (native plugin: Android + iOS) ---------- */

function b64ToBytes(b64) {
  const bin = atob(String(b64 || ''))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function synthesizeNeu(v, text, speed) {
  if (!neuAvailable()) throw httpError(400, `音色 ${v.id} 仅在 Android / iOS App 中可用`)
  if (neuSupported === false) throw httpError(400, `音色 ${v.id} 在此设备上不可用（缺少 NeuTTS 原生库）`)
  const t0 = performance.now()
  let res
  try {
    // NeuTTS has no speed control; speed is ignored for these voices.
    res = await neuPlugin.synthesize({ text, voice: v.speaker, language: v.lang, seed: 0 })
  } catch (e) {
    throw httpError(502, e?.message || 'NeuTTS 语音合成失败')
  }
  const pcm = b64ToBytes(res.pcm)
  const sampleRate = res.sampleRate || SAMPLE_RATE
  const n = Math.floor(pcm.length / 2)
  const samples = new Int16Array(n)
  for (let i = 0; i < n; i++) samples[i] = ((pcm[2 * i] | (pcm[2 * i + 1] << 8)) << 16) >> 16
  const seconds = res.seconds || n / sampleRate
  const ms = res.ms || performance.now() - t0
  return {
    wav: encodeWav(samples, sampleRate),
    label: `${v.name} (NeuTTS)`,
    seconds,
    ms,
    loadMs: res.loadMs || 0,
    build: `neutts ${res.version || ''}`.trim(),
    cutShort: !!res.cutShort,
  }
}

/* ---------- synthesis ---------- */

export async function synthesize({ text, voice = 'heart', model, speed = 1 } = {}) {
  if (typeof text !== 'string' || !text.trim()) throw httpError(400, '缺少 text 参数')
  if (text.length > 20000) throw httpError(400, 'text 过长（最多 20000 字符）')
  const sp = Number(speed)
  if (!(sp >= 0.5 && sp <= 2)) throw httpError(400, 'speed 需在 0.5–2 之间')

  await initTts()
  const neu = NEU_VOICES.find((v) => v.id === voice)
  if (neu) return synthesizeNeu(neu, text.trim(), sp)

  const v = voices[voice]
  if (!v) throw httpError(400, `未知音色 "${voice}"，可选：${Object.keys(voices).join(', ')}`)

  let kind, engineModel
  if (v.engine === 'paradee') {
    const m = model || v.v3_default_model || v.default_model
    const names = Object.keys(v.v3_models || {})
    if (!v.v3_models || !(m in v.v3_models)) {
      throw httpError(400, `音色 ${voice} 没有模型 "${m}"，可选：${names.join(', ')}`)
    }
    kind = 'paradee-v3'
    engineModel = m
  } else {
    kind = 'pv'
    engineModel = ''
  }
  const label = kind === 'paradee-v3' ? `${v.name} ${engineModel}` : v.name
  const key = kind === 'paradee-v3' ? `${voice}:${engineModel}` : voice
  const clean = text.trim()

  const t0 = performance.now()
  try {
    if (loadedKey !== key) {
      await request({ op: 'load', voice, model: engineModel, kind, cfg: { engine: v.engine, join: v.join, gain_db: v.gain_db }, text: clean })
      loadedKey = key
    }
    const t1 = performance.now()
    const res = await request({ op: 'speak', text: clean, speed: sp })
    const ms = performance.now() - t1
    const sampleRate = res.sampleRate || SAMPLE_RATE
    const seconds = res.audioS || res.pcm.length / sampleRate
    return { wav: encodeWav(res.pcm, sampleRate), label, seconds, ms, loadMs: t1 - t0, build: res.build || '' }
  } catch (e) {
    if (e?.status) throw e
    loadedKey = null
    throw httpError(502, e?.message || '语音合成失败')
  }
}
