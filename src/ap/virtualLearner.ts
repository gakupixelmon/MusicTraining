import { AP_CONFIG } from '../../config/ap'
import { TIMBRE_LADDER } from '../../config/timbres'
import type { ApState } from '../domain/types'
import { advanceApState } from './progression'
import { createInitialApState } from './trialGenerator'

export interface VirtualApSimulation { finalState: ApState; transitions: number; pitchAdditions: number; timbreAdditions: number }

export function simulatePerfectApLearner(aptitudeGroup: 'standard' | 'high' = 'standard'): VirtualApSimulation {
  let state = createInitialApState(aptitudeGroup)
  let transitions = 0
  let pitchAdditions = 0
  let timbreAdditions = 0
  const availableTimbres = TIMBRE_LADDER.flatMap((tier) => tier).filter((id) => id !== 'selfVoice')
  while (transitions < AP_CONFIG.simulationMaxTransitions) {
    if (state.stage === 'MAINT' && state.activeSet.length === 12 && availableTimbres.every((id) => state.activeTimbres.includes(id))) break
    const response = AP_CONFIG.response.find((row) => state.activeSet.length <= row.maxPitchClasses)!
    const result = {
      accuracy: 1,
      accuracyByPitch: state.activeSet.map(() => 1),
      medianRtMs: response.targetMedianRtMs,
      newTimbreAccuracy: 1,
      existingTimbreAccuracy: 1,
      newTimbreTrialCount: AP_CONFIG.progression.timbreRecentTrials,
      existingTimbreTrialCount: AP_CONFIG.progression.timbreRecentTrials,
      nfbPassed: true,
      recentTrialCount: AP_CONFIG.progression.fbTrials,
    }
    const next = advanceApState(state, result, false)
    const addedPitches = next.activeSet.length - state.activeSet.length
    const addedTimbres = next.activeTimbres.length - state.activeTimbres.length
    if (addedPitches < 0 || addedTimbres < 0 || addedPitches + addedTimbres > 1) throw new Error('AP progression raised more than one difficulty axis in one transition')
    pitchAdditions += addedPitches
    timbreAdditions += addedTimbres
    state = next
    transitions += 1
  }
  if (state.stage !== 'MAINT' || state.activeSet.length !== 12 || !availableTimbres.every((id) => state.activeTimbres.includes(id))) throw new Error('Virtual learner did not reach the configured maintenance state')
  return { finalState: state, transitions, pitchAdditions, timbreAdditions }
}
