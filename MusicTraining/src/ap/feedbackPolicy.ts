import type { ApStage } from '../domain/types'

export function shouldShowApFeedback(mode: 'train' | 'test', stage: ApStage | 'ASSESSMENT'): boolean {
  return mode === 'train' && (stage === 'FB' || stage === 'TIMBRE_BLOCKED' || stage === 'TIMBRE_MIXED')
}
