import Dexie, { type EntityTable } from 'dexie'
import type { ApState, ApTrial, Attempt, SingTrial, VoiceProfile, VoiceSample } from '../domain/types'

export interface ProfileRecord { id: string; settings: Record<string, unknown>; onboarding: Record<string, unknown>; researchConsent: boolean; voiceRecordingConsent: boolean }
export interface AssessmentRecord { id: string; ts: string; kind: string; metrics: Record<string, unknown>; configHash?:string; appVersion?:string }
export interface ApSessionRecord { id: string; startedAt: string; endedAt?: string; trials: number; accuracy: number; medianRtMs: number|null;configHash?:string;appVersion?:string }
export interface SkillNodeRecord { id: string; track: string; title: string; prerequisites: string[]; kcIds: string[] }
export interface ItemRecord { id: string; type: string; kcIds: string[]; eloDifficulty: number; content: Record<string, unknown>; assets?: string[] }
export interface KcMasteryRecord { kcId: string; theta: number; checkpointPassed: boolean; lastPracticed?: string; updateCount: number }
export interface FadingProgressRecord { kcId: string; stage: 'worked'|'completion25'|'completion50'|'completion75'|'constraint'; lowCount: number; attempts: number; updatedAt: string }
export interface ReviewRecord { id: string; cardId: string; ts: string; rating: number; reviewLog: unknown; configHash?: string; appVersion?: string }
export interface SrsCardRecord { id: string; itemId: string; card: unknown; updatedAt: string }
export interface CompositionRecord { id: string; title: string; data: unknown; createdAt: string; updatedAt: string; configHash?:string; appVersion?:string }
export interface TutorLogRecord { id: string; attemptId: string; hintLevel: number; request: unknown; response: unknown; validatorResult: boolean; ts: string; configHash?:string; appVersion?:string }

class OtoDatabase extends Dexie {
  profiles!: EntityTable<ProfileRecord,'id'>; apStates!: EntityTable<ApState,'id'>; apTrials!: EntityTable<ApTrial,'id'>; apSessions!: EntityTable<ApSessionRecord,'id'>; assessments!: EntityTable<AssessmentRecord,'id'>
  voiceProfiles!: EntityTable<VoiceProfile,'id'>; voiceSamples!: EntityTable<VoiceSample,'id'>; singTrials!: EntityTable<SingTrial,'id'>
  skillNodes!: EntityTable<SkillNodeRecord,'id'>; items!: EntityTable<ItemRecord,'id'>; mastery!: EntityTable<KcMasteryRecord,'kcId'>; fadingProgress!: EntityTable<FadingProgressRecord,'kcId'>; cards!: EntityTable<SrsCardRecord,'id'>; reviews!: EntityTable<ReviewRecord,'id'>
  attempts!: EntityTable<Attempt,'id'>; compositions!: EntityTable<CompositionRecord,'id'>; tutorLogs!: EntityTable<TutorLogRecord,'id'>
  constructor() {
    super('oto-learning-v02')
    const tables={ profiles:'id', apStates:'id', apTrials:'id,sessionId,ts,mode,timbreId,[sessionId+ts]', apSessions:'id,startedAt,endedAt', assessments:'id,ts,kind', voiceProfiles:'id', voiceSamples:'id,midi,verified', singTrials:'id,ts,level,success', skillNodes:'id,track', items:'id,type,*kcIds', mastery:'kcId,checkpointPassed', cards:'id,itemId,updatedAt', reviews:'id,cardId,ts', attempts:'id,itemId,ts,aiUsed', compositions:'id,updatedAt', tutorLogs:'id,attemptId,ts' }
    this.version(1).stores(tables)
    this.version(2).stores({...tables,fadingProgress:'kcId'})
  }
}
export const db = new OtoDatabase()
export const PROFILE_ID = 'local-profile'
