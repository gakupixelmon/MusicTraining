import { AP_CONFIG, THEORY_CONFIG } from '../../config/ap'
import { ASSESSMENT_CONFIG } from '../../config/assessment'
import { PITCH_NAMES, type PitchClass } from '../../config/colors'
import { TIMBRES } from '../../config/timbres'
import type { ApState, ApTrial } from '../domain/types'
import { shuffle } from '../lib/random'

export interface TrialSeedOptions { random?: () => number; previousMidi?: number; weakPitchClasses?: number[]; sessionId: string; configHash: string; appVersion: string; colorCue?: boolean; paletteId?: string; monochrome?: boolean; forcedPitchClass?: PitchClass; forcedTimbreId?: string; trialCount?: number; voiceRanges?:Record<string,{minMidi:number;maxMidi:number}>; voiceSampleIds?:Record<number,string[]> }
export function createInitialApState(aptitudeGroup: 'standard'|'high' = 'standard', now = new Date()): ApState {
  return { id:'ap-state', activeSet:[...AP_CONFIG.initialPitchClasses] as PitchClass[], stage:'INTRO', activeTimbres:aptitudeGroup === 'high' ? ['piano','marimba'] : ['piano'], ladderIndex:aptitudeGroup === 'high' ? 1 : 0, pitchStepsSinceTimbreStep:0, heldOutTimbres:['guitar','sine','voiceB'], aptitudeGroup, updatedAt:now.toISOString() }
}
function pcOf(midi: number): PitchClass { return ((midi % THEORY_CONFIG.pitchClasses + THEORY_CONFIG.pitchClasses) % THEORY_CONFIG.pitchClasses) as PitchClass }
function choose<T>(values: T[], random: () => number): T { return values[Math.floor(random()*values.length)] }
function timbreCanPlayPitch(timbreId: string, pc: number, midiRange = AP_CONFIG.trainingMidi, voiceRanges:TrialSeedOptions['voiceRanges'] = {}): number[] {
  const manifest = TIMBRES.find((entry) => entry.id === timbreId)
  if (!manifest || manifest.use !== 'training') return []
  const soundRange=voiceRanges[timbreId];const min = Math.max(midiRange.min,soundRange?.minMidi??manifest.minMidi); const max = Math.min(midiRange.max,soundRange?.maxMidi??manifest.maxMidi)
  return Array.from({length:Math.max(0,max-min+1)},(_,index)=>min+index).filter((midi)=>pcOf(midi)===pc)
}
function distance(a: number,b: number): number { const semitones = Math.abs(a-b); return Math.min(semitones,THEORY_CONFIG.pitchClasses-semitones%THEORY_CONFIG.pitchClasses) }

export function nextPitchClass(active: number[], random: () => number = Math.random): PitchClass {
  const candidates = Array.from({length:THEORY_CONFIG.pitchClasses},(_,pc)=>pc).filter((pc)=>!active.includes(pc))
  const ranked = candidates.map((pc)=>({pc,minDistance:Math.min(...active.map((existing)=>distance(pc,existing)))})); const max = Math.max(...ranked.map((entry)=>entry.minDistance)); const ties = ranked.filter((entry)=>entry.minDistance===max).map((entry)=>entry.pc)
  return choose(ties,random) as PitchClass
}

export function createBalancedPitchBlock(active: PitchClass[], weakPitchClasses: number[] = [], random: () => number = Math.random, trialCount?:number): PitchClass[] {
  const target=trialCount??active.length*AP_CONFIG.blockTrialsPerPitchClass;const base=Math.floor(target/active.length);const counts=active.map((pc)=>({pc,count:base}))
  let remainder=target-base*active.length;while(remainder>0){const index=Math.floor(random()*active.length);counts[index].count+=1;remainder-=1}
  const baseCounts=Object.fromEntries(counts.map(({pc,count})=>[pc,count])) as Record<number,number>
  for(const entry of counts)if(weakPitchClasses.includes(entry.pc))entry.count=Math.min(Math.floor((baseCounts[entry.pc]??0)*AP_CONFIG.maximumWeightedRepeats),entry.count+Math.max(1,Math.floor((baseCounts[entry.pc]??0)*(AP_CONFIG.maximumWeightedRepeats-1))))
  return shuffle(counts.flatMap(({pc,count})=>Array.from({length:count},()=>pc)),random)
}

export function createTrainingTrial(state: ApState, options: TrialSeedOptions): ApTrial {
  const random = options.random ?? Math.random
  const timbreChoices = state.stage==='TIMBRE_BLOCKED' && state.pendingTimbre ? [options.forcedTimbreId??state.pendingTimbre] : state.activeTimbres
  const timbre = state.stage==='TIMBRE_MIXED'&&state.pendingTimbre
    ? random() < AP_CONFIG.mixedNewTimbreWeight/(1+AP_CONFIG.mixedNewTimbreWeight) ? state.pendingTimbre : choose(state.activeTimbres,random)
    : choose(timbreChoices,random)
  const block = createBalancedPitchBlock(state.activeSet,options.weakPitchClasses,random,options.trialCount)
  const pitchClass = options.forcedPitchClass??choose(block,random)
  const manifest = TIMBRES.find((entry)=>entry.id===timbre)
  const sampleExists=(candidate:string,midi:number)=>candidate!=='selfVoice'||Boolean(options.voiceSampleIds?.[midi]?.length)
  const choicesForTimbre = timbreCanPlayPitch(timbre,pitchClass,AP_CONFIG.trainingMidi,options.voiceRanges).filter((midi)=>sampleExists(timbre,midi))
  const alternatives = timbreChoices.flatMap((candidate)=>timbreCanPlayPitch(candidate,pitchClass,AP_CONFIG.trainingMidi,options.voiceRanges).filter((midi)=>sampleExists(candidate,midi)).map((midi)=>({timbre:candidate,midi})))
  const playable = choicesForTimbre.length ? choicesForTimbre.map((midi)=>({timbre,midi})) : alternatives
  if (!manifest || !playable.length) throw new Error(`No active training timbre can play ${PITCH_NAMES[pitchClass]}`)
  const separated = playable.filter(({midi})=>options.previousMidi===undefined || Math.abs(midi-options.previousMidi)>=AP_CONFIG.assessment.minPitchDistance)
  const selected = separated.length ? choose(separated,random) : playable.reduce((best,candidate)=>options.previousMidi===undefined||Math.abs(candidate.midi-options.previousMidi)>Math.abs(best.midi-options.previousMidi!)?candidate:best)
  const activeTimbreId = selected.timbre
  const sampleChoices=options.voiceSampleIds?.[selected.midi]??[];const sampleId=activeTimbreId==='selfVoice'&&sampleChoices.length?choose(sampleChoices,random):undefined
  const timbreMode = state.stage==='TIMBRE_BLOCKED'?'blocked':state.stage==='TIMBRE_MIXED'?'mixed':undefined
  const monochromeRate = state.activeSet.length<=6?AP_CONFIG.monochromeBlockRate.upToSix:state.activeSet.length<=9?AP_CONFIG.monochromeBlockRate.upToNine:AP_CONFIG.monochromeBlockRate.allTwelve
  const cueEnabled=options.colorCue ?? AP_CONFIG.colorCue
  const mono = options.monochrome ?? (!cueEnabled||random()<monochromeRate)
  return {
    id:crypto.randomUUID(), sessionId:options.sessionId, ts:new Date().toISOString(), mode:'train', stage:state.stage, pitchMidi:selected.midi, pc:pitchClass, octave:Math.floor(selected.midi/THEORY_CONFIG.pitchClasses)-1,
    timbreId:activeTimbreId, sampleId, heldOut:false, timbreMode, colorCue:options.colorCue ?? AP_CONFIG.colorCue, buttonColorMode:mono?'mono':'color', paletteId:options.paletteId??'synesthete',
    responsePc:null, correct:null, errorSemitones:null, rtMs:null, windowMs:AP_CONFIG.response.find((entry)=>state.activeSet.length<=entry.maxPitchClasses)!.windowMs,
    prevPitchMidi:options.previousMidi, maskType:'shepard-descending', configHash:options.configHash, appVersion:options.appVersion,
  }
}

export function createTrainingBlock(state:ApState,options:TrialSeedOptions):ApTrial[] {
  const random=options.random??Math.random;const baseNfbTrials=Math.ceil(AP_CONFIG.progression.nfbTrials/state.activeSet.length)*state.activeSet.length;const blockSize=options.trialCount??(state.stage==='NFB'||state.stage==='TIMBRE_NFB'?baseNfbTrials:state.stage==='TIMBRE_BLOCKED'?AP_CONFIG.progression.timbreBlockTrials:state.activeSet.length*AP_CONFIG.blockTrialsPerPitchClass);const queue=createBalancedPitchBlock(state.activeSet,options.weakPitchClasses,random,blockSize);const block:ApTrial[]=[];let previousMidi=options.previousMidi
  const monochromeRate=state.activeSet.length<=6?AP_CONFIG.monochromeBlockRate.upToSix:state.activeSet.length<=9?AP_CONFIG.monochromeBlockRate.upToNine:AP_CONFIG.monochromeBlockRate.allTwelve
  const monochrome=options.monochrome??(!(options.colorCue??AP_CONFIG.colorCue)||random()<monochromeRate)
  while(queue.length){
    const feasibleIndex=queue.findIndex((pc)=>{
      const ids=state.stage==='TIMBRE_BLOCKED'&&state.pendingTimbre?[options.forcedTimbreId??state.pendingTimbre]:state.activeTimbres
      return ids.some((id)=>timbreCanPlayPitch(id,pc,AP_CONFIG.trainingMidi,options.voiceRanges).some((midi)=>(id!=='selfVoice'||Boolean(options.voiceSampleIds?.[midi]?.length))&&(previousMidi===undefined||Math.abs(midi-previousMidi)>=AP_CONFIG.assessment.minPitchDistance)))
    })
    const index=feasibleIndex<0?0:feasibleIndex;const [pitchClass]=queue.splice(index,1)
    const trial=createTrainingTrial(state,{...options,random,monochrome,previousMidi,forcedPitchClass:pitchClass,trialCount:blockSize});block.push(trial);previousMidi=trial.pitchMidi
  }
  return block
}

export function createAssessmentTrials(sessionId: string, options: Pick<TrialSeedOptions,'configHash'|'appVersion'|'random'>, includeSine = false, includeVoice = false): ApTrial[] {
  const random=options.random??Math.random; const rows: Array<{ pc:PitchClass; octaveMidi:number; timbreId:string }> = []
  const sine=TIMBRES.find((entry)=>entry.id==='sine')!;const voice=TIMBRES.find((entry)=>entry.id==='voiceB')!
  for (const pc of Array.from({length:THEORY_CONFIG.pitchClasses},(_,index)=>index as PitchClass)) {
    for (const base of AP_CONFIG.assessment.octaves) for (const timbreId of [AP_CONFIG.assessment.pianoTimbre,AP_CONFIG.assessment.guitarTimbre]) rows.push({pc,octaveMidi:base+pc,timbreId})
    if (includeSine) rows.push(...Array.from({length:ASSESSMENT_CONFIG.voiceTrialsPerPitchClass},(_,index)=>({pc,octaveMidi:sine.minMidi+pc+THEORY_CONFIG.pitchClasses*index,timbreId:sine.id})).filter((entry)=>entry.octaveMidi<=sine.maxMidi))
    if (includeVoice) {
      const allowed=Array.from({length:voice.maxMidi-voice.minMidi+1},(_,index)=>voice.minMidi+index).filter((midi)=>midi%THEORY_CONFIG.pitchClasses===pc)
      rows.push(...Array.from({length:ASSESSMENT_CONFIG.voiceTrialsPerPitchClass},()=>({pc,octaveMidi:choose(allowed,random),timbreId:voice.id})))
    }
  }
  const remaining=shuffle(rows,random);const ordered:typeof rows=[];let previous=undefined as number|undefined
  while(remaining.length){const separated=remaining.map((row,index)=>({row,index,distance:previous===undefined?Infinity:Math.abs(row.octaveMidi-previous)})).filter((entry)=>entry.distance>=AP_CONFIG.assessment.minPitchDistance);const candidates=separated.length?separated:remaining.map((row,index)=>({row,index,distance:previous===undefined?Infinity:Math.abs(row.octaveMidi-previous)})).sort((a,b)=>b.distance-a.distance).slice(0,1);const selected=candidates[Math.floor(random()*candidates.length)];ordered.push(selected.row);remaining.splice(selected.index,1);previous=selected.row.octaveMidi}
  return ordered.map(({pc,octaveMidi,timbreId})=>({ id:crypto.randomUUID(),sessionId,ts:new Date().toISOString(),mode:'test',stage:'ASSESSMENT',pitchMidi:octaveMidi,pc,octave:Math.floor(octaveMidi/THEORY_CONFIG.pitchClasses)-1,timbreId,heldOut:true,colorCue:false,buttonColorMode:'mono',paletteId:'none',responsePc:null,correct:null,errorSemitones:null,rtMs:null,windowMs:AP_CONFIG.assessment.responseWindowMs,maskType:'shepard-descending',configHash:options.configHash,appVersion:options.appVersion }))
}
