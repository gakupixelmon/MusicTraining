import { AP_CONFIG } from '../../config/ap'
import { TIMBRES } from '../../config/timbres'
import { VOICE_CONFIG } from '../../config/voice'
import { LEARNING_CONFIG } from '../../config/learning'
import { APP_CONFIG } from '../../config/runtime'
import { AUDIO_CONFIG } from '../../config/audio'
import { ASSESSMENT_CONFIG } from '../../config/assessment'
import { COMPOSITION_CONFIG } from '../../config/composition'
import { COLOR_PALETTES } from '../../config/colors'
import { EAR_CONFIG } from '../../config/ear'
import { CHECKPOINT_CONFIG } from '../../config/checkpoint'
import { EXPECTATION_CONFIG } from '../../config/expectation'
import { AWM_CONFIG } from '../../config/awm'
import { ONBOARDING_CONFIG } from '../../config/onboarding'

export async function configHash(overrides:Record<string,unknown> = {}): Promise<string> {
  const payload = JSON.stringify({ AP_CONFIG, TIMBRES, VOICE_CONFIG, LEARNING_CONFIG, AUDIO_CONFIG, ASSESSMENT_CONFIG, COMPOSITION_CONFIG, COLOR_PALETTES, EAR_CONFIG, CHECKPOINT_CONFIG, EXPECTATION_CONFIG, AWM_CONFIG, ONBOARDING_CONFIG, APP_CONFIG, overrides })
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2,'0')).join('')
  }
  return `fnv-${[...payload].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261).toString(16)}`
}
