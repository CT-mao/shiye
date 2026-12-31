// GET /api/config payload for the app (same shape as reader/server.mjs).
import { listTranslateModels, pickDefaultModel, modelLabel, DEFAULT_MODEL } from './translate.js'
import { openaiConfig, publicSettings } from './settings.js'
import { getLevels } from './vocab-level.js'
import { pickChatModel } from './words.js'
import { getDictInfo } from './dict.js'
import { voiceList, SAMPLE_RATE } from './tts.js'

export async function getConfig() {
  const ai = openaiConfig()
  const installed = ai ? [] : await listTranslateModels()
  const ollamaChat = ai ? '' : await pickChatModel()
  const settings = publicSettings()
  const provider = ai ? 'openai' : 'ollama'
  const defaultModel = ai ? ai.translateModel : pickDefaultModel(installed)
  const models = ai
    ? [{ id: ai.translateModel, label: ai.translateModel }]
    : (installed.length ? installed : [DEFAULT_MODEL]).map((id) => ({ id, label: modelLabel(id) }))
  const chatModel = ai ? ai.chatModel : ollamaChat
  return {
    provider,
    translateEngine: settings.translateEngine === 'offline' ? 'offline' : 'llm',
    defaultModel,
    models,
    ollama: installed.length > 0,
    voices: voiceList(),
    tts: { sampleRate: SAMPLE_RATE, defaultVoice: 'heart' },
    chatModel,
    features: { wordLookup: true, examples: Boolean(chatModel), favorites: true, roots: true, dictionary: getDictInfo().words > 0 },
    levels: getLevels(),
    settings,
  }
}
