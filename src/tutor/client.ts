import { LEARNING_CONFIG } from '../../config/learning'
import { validateTutorHint, type TutorHint } from '../composer/rules'

export interface TutorRequest {
  attemptId: string
  taskPrompt: string
  violations: { id: string; bar: number; beat: number; message: string }[]
  usedLevels: (1 | 2 | 3 | 4)[]
  hasResubmitted: boolean
  barCount: number
  checkpoint: boolean
  externalSharingConsent: boolean
}

export interface TutorProvider { requestHint(request: TutorRequest): Promise<unknown> }
export interface TutorResponse extends TutorHint { hintLevel: 1 | 2 | 3 | 4 }

function parseHint(value: unknown): TutorResponse | undefined {
  if (!value || typeof value !== 'object') return undefined
  const row = value as Record<string, unknown>
  if (typeof row.message !== 'string' || !Array.isArray(row.targetBars)) return undefined
  const level = row.hintLevel
  if (level !== 1 && level !== 2 && level !== 3 && level !== 4) return undefined
  const example = row.example
  if (example !== undefined && (!example || typeof example !== 'object')) return undefined
  return { hintLevel: level, message: row.message, targetBars: row.targetBars as number[], ...(example ? { example: example as TutorHint['example'] } : {}) }
}

export async function requestTutorHint(provider: TutorProvider, request: TutorRequest): Promise<TutorResponse> {
  if (request.checkpoint) throw new Error('チェックポイント課題ではAIヒントを使えません。')
  if (!request.externalSharingConsent) throw new Error('課題内容をサーバーへ送る前に、この操作への同意が必要です。')
  const value = await provider.requestHint(request)
  const hint = parseHint(value)
  if (!hint || hint.targetBars.some((bar) => bar > request.barCount) || !validateTutorHint(hint, request.usedLevels, request.hasResubmitted)) throw new Error('学習ガードレールに合わないヒントを受け取りました。')
  return hint
}

export function createServerTutorProvider(endpoint = '/api/tutor/hint', fetcher: typeof fetch = fetch): TutorProvider {
  return {
    async requestHint(request) {
      const response = await fetcher(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) })
      if (!response.ok) throw new Error('AIヒントを取得できませんでした。')
      return response.json()
    },
  }
}

export function tutorOverreliance(aiPracticeScores: number[], noAiCheckpointScores: number[]): { gap: number; warning: boolean } | undefined {
  if (!aiPracticeScores.length || !noAiCheckpointScores.length) return undefined
  const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  const gap = average(aiPracticeScores) - average(noAiCheckpointScores)
  return { gap, warning: gap > LEARNING_CONFIG.tutor.overrelianceGap }
}
