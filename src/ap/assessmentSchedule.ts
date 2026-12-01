import { ASSESSMENT_CONFIG } from '../../config/assessment'

export type AssessmentKind = 'baseline' | 'periodic' | 'post' | 'fu30' | 'fu90'
export interface AssessmentTimestamp { kind: string; ts: string }

const dayMs = 24 * 60 * 60 * 1000
const afterDays = (timestamp: string, days: number, now: Date) => now.getTime() >= new Date(timestamp).getTime() + days * dayMs

export function nextAssessmentKind(records: AssessmentTimestamp[], now = new Date()): AssessmentKind | undefined {
  const ordered = [...records].sort((a, b) => a.ts.localeCompare(b.ts))
  const baseline = ordered.find((record) => record.kind === 'baseline')
  if (!baseline) return 'baseline'

  const post = ordered.find((record) => record.kind === 'post')
  if (!post && afterDays(baseline.ts, 56, now)) return 'post'
  if (post) {
    const hasThirtyDayFollowup = ordered.some((record) => record.kind === 'fu30')
    const hasNinetyDayFollowup = ordered.some((record) => record.kind === 'fu90')
    if (!hasThirtyDayFollowup && afterDays(post.ts, ASSESSMENT_CONFIG.followupDays[0], now)) return 'fu30'
    if (!hasNinetyDayFollowup && afterDays(post.ts, ASSESSMENT_CONFIG.followupDays[1], now)) return 'fu90'
  }

  const last = ordered.at(-1)!
  return afterDays(last.ts, ASSESSMENT_CONFIG.assessmentIntervalDays, now) ? 'periodic' : undefined
}
