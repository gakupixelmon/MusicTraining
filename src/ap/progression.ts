import { AP_CONFIG } from '../../config/ap'
import { ASSESSMENT_CONFIG } from '../../config/assessment'
import { TIMBRE_LADDER, TIMBRES } from '../../config/timbres'
import type { ApState, ApStage, ApTrial } from '../domain/types'
import { nextPitchClass } from './trialGenerator'
import { median } from '../lib/metrics'

export interface BlockResult { accuracy: number; accuracyByPitch?: number[]; medianRtMs: number; newTimbreAccuracy?: number; existingTimbreAccuracy?: number; newTimbreTrialCount?: number; existingTimbreTrialCount?: number; nfbPassed?: boolean; recentTrialCount?: number }
export function pitchPromotionMet(result: BlockResult, targetMedianRtMs: number): boolean {
  return result.accuracy>=AP_CONFIG.progression.fbAccuracy && (result.accuracyByPitch??[]).every((score)=>score>=AP_CONFIG.progression.perNoteAccuracy) && result.medianRtMs<=targetMedianRtMs
}
function trainedTimbreOrder(): string[] { return TIMBRE_LADDER.flatMap((tier)=>tier) }
function nextUnusedTimbre(state: ApState,selfVoiceAvailable:boolean): string|undefined { return trainedTimbreOrder().find((id)=>!state.activeTimbres.includes(id)&&(id!=='selfVoice'||selfVoiceAvailable)) }
function withStage(state: ApState, stage: ApStage): ApState { return {...state,stage,updatedAt:new Date().toISOString()} }

export function advanceApState(state: ApState, result: BlockResult,selfVoiceAvailable=false): ApState {
  const response=AP_CONFIG.response.find((row)=>state.activeSet.length<=row.maxPitchClasses)!
  if (state.stage==='INTRO') return withStage(state,'FB')
  if (state.stage==='FB') return pitchPromotionMet(result,response.targetMedianRtMs)?withStage(state,'NFB'):state
  if (state.stage==='NFB') {
    if (!result.nfbPassed) return withStage(state,'FB')
    const stateWithStep={...state,pitchStepsSinceTimbreStep:state.pitchStepsSinceTimbreStep+1,updatedAt:new Date().toISOString()}
    const maxPitches=state.activeSet.length<12
    const stepEvery=state.aptitudeGroup==='high'?AP_CONFIG.progression.timbreStepEvery.high:AP_CONFIG.progression.timbreStepEvery.standard
    const timbreDue=stateWithStep.pitchStepsSinceTimbreStep>=stepEvery
    if (timbreDue) {
      const nextTimbre=nextUnusedTimbre(stateWithStep,selfVoiceAvailable)
      if (nextTimbre) return {...stateWithStep,pendingTimbre:nextTimbre,stage:'TIMBRE_INTRO',updatedAt:new Date().toISOString()}
    }
    if (maxPitches) return {...stateWithStep,activeSet:[...state.activeSet,nextPitchClass(state.activeSet)],stage:'INTRO',pitchStepsSinceTimbreStep:timbreDue?0:stateWithStep.pitchStepsSinceTimbreStep,updatedAt:new Date().toISOString()}
    const nextTimbre=nextUnusedTimbre(stateWithStep,selfVoiceAvailable)
    if (nextTimbre) return {...stateWithStep,pendingTimbre:nextTimbre,stage:'TIMBRE_INTRO',updatedAt:new Date().toISOString()}
    return withStage(stateWithStep,'MAINT')
  }
  if (state.stage==='TIMBRE_INTRO') return withStage(state,state.aptitudeGroup==='high'?'TIMBRE_MIXED':'TIMBRE_BLOCKED')
  if (state.stage==='TIMBRE_BLOCKED') {
    if ((result.newTimbreTrialCount??0)<AP_CONFIG.progression.timbreRecentTrials || (result.existingTimbreTrialCount??0)<AP_CONFIG.progression.timbreRecentTrials) return state
    const meets=(result.newTimbreAccuracy??0)>=AP_CONFIG.progression.timbreAccuracy && Math.abs((result.newTimbreAccuracy??0)-(result.existingTimbreAccuracy??0))<=AP_CONFIG.progression.timbreGap
    return meets?withStage(state,'TIMBRE_MIXED'):state
  }
  if (state.stage==='TIMBRE_MIXED') {
    if (result.recentTrialCount!==undefined&&result.recentTrialCount>=AP_CONFIG.progression.fbTrials&&result.accuracy<AP_CONFIG.progression.mixedFallbackAccuracy) return withStage(state,'TIMBRE_BLOCKED')
    return pitchPromotionMet(result,response.targetMedianRtMs)?withStage(state,'TIMBRE_NFB'):state
  }
  if (state.stage==='TIMBRE_NFB') {
    if (!result.nfbPassed) return withStage(state,'TIMBRE_MIXED')
    const activeTimbres=state.pendingTimbre?[...state.activeTimbres,state.pendingTimbre]:state.activeTimbres
    const pitchStepsSinceTimbreStep=Math.max(0,state.pitchStepsSinceTimbreStep-(state.aptitudeGroup==='high'?AP_CONFIG.progression.timbreStepEvery.high:AP_CONFIG.progression.timbreStepEvery.standard))
    return {...state,activeTimbres,pendingTimbre:undefined,ladderIndex:state.ladderIndex+1,pitchStepsSinceTimbreStep,stage:state.activeSet.length===12?'MAINT':'INTRO',updatedAt:new Date().toISOString()}
  }
  return state
}

export function stageAfterResumeCheck(stage: ApStage, accuracy: number): ApStage {
  if(accuracy>=AP_CONFIG.resumeCheckAccuracy)return stage
  if(stage==='NFB'||stage==='MAINT')return 'FB'
  if(stage==='TIMBRE_NFB')return 'TIMBRE_MIXED'
  if(stage==='TIMBRE_MIXED')return 'TIMBRE_BLOCKED'
  return stage
}

export function calculateApMetrics(trials: { pc:number; responsePc:number|null; rtMs:number|null; timbreId:string; octave:number }[]): Record<string,unknown> {
  const completed=trials.filter((trial)=>trial.responsePc!==null); const accuracy=trials.length?trials.filter((trial)=>trial.pc===trial.responsePc).length/trials.length:0
  const medianRtMs=median(completed.flatMap((trial)=>trial.rtMs===null?[]:[trial.rtMs]))
  const accuracyByPitch=Array.from({length:12},(_,pc)=>{const group=trials.filter((trial)=>trial.pc===pc);return group.length?group.filter((trial)=>trial.pc===trial.responsePc).length/group.length:null})
  const confusion=Array.from({length:12},()=>Array.from({length:12},()=>0)); completed.forEach((trial)=>{if(trial.responsePc!==null)confusion[trial.pc][trial.responsePc]+=1})
  const octaveAccuracy=Array.from({length:3},(_,index)=>{const group=trials.filter((trial)=>trial.octave===index+3);return group.length?group.filter((trial)=>trial.pc===trial.responsePc).length/group.length:null})
  const validOctave=octaveAccuracy.filter((score):score is number=>score!==null); const average=validOctave.reduce((sum,score)=>sum+score,0)/(validOctave.length||1)
  const octaveSd=Math.sqrt(validOctave.reduce((sum,score)=>sum+(score-average)**2,0)/(validOctave.length||1))
  const circularErrors=trials.flatMap((trial)=>trial.responsePc===null?[]:[Math.min((trial.responsePc-trial.pc+12)%12,(trial.pc-trial.responsePc+12)%12)])
  const accuracyOf=(group:typeof trials)=>group.length?group.filter((trial)=>trial.responsePc!==null&&trial.pc===trial.responsePc).length/group.length:null
  const timbreIds=[...new Set(trials.map((trial)=>trial.timbreId))]
  const timbreAccuracy=Object.fromEntries(timbreIds.map((id)=>[id,accuracyOf(trials.filter((trial)=>trial.timbreId===id))]))
  const timbreOctaveAccuracy=Object.fromEntries(timbreIds.map((id)=>[id,Object.fromEntries([3,4,5].map((octave)=>[octave,accuracyOf(trials.filter((trial)=>trial.timbreId===id&&trial.octave===octave))]))]))
  const families=[...new Set(timbreIds.map((id)=>TIMBRES.find((timbre)=>timbre.id===id)?.family??id))]
  const timbreFamilyAccuracy=Object.fromEntries(families.map((family)=>[family,accuracyOf(trials.filter((trial)=>(TIMBRES.find((timbre)=>timbre.id===trial.timbreId)?.family??trial.timbreId)===family))]))
  return { total:trials.length, answered:completed.length, accuracy, plusMinusOneAccuracy:trials.length?trials.filter((trial)=>trial.responsePc!==null&&Math.min((trial.responsePc-trial.pc+12)%12,(trial.pc-trial.responsePc+12)%12)<=1).length/trials.length:0,meanCircularError:circularErrors.length?circularErrors.reduce((sum,value)=>sum+value,0)/circularErrors.length:null,medianRtMs, accuracyByPitch, confusion, octaveAccuracy, octaveAccuracySd:octaveSd, possibleHeightReliance:octaveSd>ASSESSMENT_CONFIG.highOctaveSdWarning, timbreAccuracy, timbreOctaveAccuracy, timbreFamilyAccuracy }
}

export function apProgress(trials: ApTrial[]) {
  const completed=trials.filter((trial)=>trial.mode==='train'&&trial.correct!==null)
  return {count:completed.length,accuracy:completed.length?completed.filter((trial)=>trial.correct).length/completed.length:0,days:new Set(completed.map((trial)=>trial.ts.slice(0,10))).size}
}
