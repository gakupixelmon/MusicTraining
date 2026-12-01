import type { PitchClass } from '../../config/colors'

export type ApStage = 'INTRO'|'FB'|'NFB'|'TIMBRE_INTRO'|'TIMBRE_BLOCKED'|'TIMBRE_MIXED'|'TIMBRE_NFB'|'MAINT'
export interface ApState {
  id: string; activeSet: PitchClass[]; stage: ApStage; activeTimbres: string[]; pendingTimbre?: string; ladderIndex: number
  pitchStepsSinceTimbreStep: number; heldOutTimbres: string[]; aptitudeGroup: 'standard'|'high'; lastPitchMidi?: number; updatedAt: string
}
export interface ApTrial {
  id: string; sessionId: string; ts: string; mode: 'train'|'test'; stage: ApStage|'ASSESSMENT'; pitchMidi: number; pc: PitchClass; octave: number
  timbreId: string; sampleId?: string; heldOut: boolean; timbreMode?: 'blocked'|'mixed'; colorCue: boolean; buttonColorMode: 'color'|'mono'
  paletteId: string; responsePc: PitchClass|null; correct: boolean|null; errorSemitones: number|null; rtMs: number|null; windowMs: number
  prevPitchMidi?: number; maskType: string; configHash: string; appVersion: string
}
export interface VoiceSample { id: string; midi: number; takeIndex: number; wav: Blob; medianCents: number; inTolFraction: number; durationMs: number; verified: boolean; createdAt: string }
export interface PitchObservation { frequency: number; probability: number; clarity: number; ts: number }
export interface VoiceProfile { id: string; rangeMinMidi: number; rangeMaxMidi: number; measuredAt: string }
export interface SingTrial { id: string; ts: string; level: 'S1'|'S2'|'S3'|'S4'; targetMidi: number; targetSource: 'self'|'synth'|'instrument'|'nameOnly'; sampleId?: string; transposeSemitones: number; medianCents: number; octaveOffset: number; toleranceCents: number; success: boolean; configHash: string; appVersion: string }
export interface Attempt { id: string; itemId: string; ts: string; score: number; durationMs: number; hintLevelMax: number; aiUsed: boolean; configHash?:string; appVersion?:string; submission?: unknown; violations?: unknown[] }
export interface CompositionData { meta: { key: string; meter: string; tempo: number; ppq: number; bars?: number }; tracks: { id: string; name: string; notes: { pitch: number; startTick: number; durTick: number; velocity: number; voice: string }[] }[]; chords: { startTick: number; durTick: number; symbol: string; roman: string }[] }
