import { describe, expect, it } from 'vitest'
import { AP_CONFIG } from '../config/ap'
import type { PitchClass } from '../config/colors'
import { TIMBRES } from '../config/timbres'
import { createAssessmentTrials, createBalancedPitchBlock, createInitialApState, createTrainingBlock, createTrainingTrial } from '../src/ap/trialGenerator'
import { nextAssessmentKind } from '../src/ap/assessmentSchedule'
import { advanceApState, calculateApMetrics, stageAfterResumeCheck } from '../src/ap/progression'
import { shouldShowApFeedback } from '../src/ap/feedbackPolicy'
import { simulatePerfectApLearner } from '../src/ap/virtualLearner'
import { contextTimeToPerformanceMs, responseTimeMs } from '../src/audio/timing'
import { circularPitchClassError, centsDeviation, octaveEquivalentCents, positiveModulo } from '../src/lib/metrics'
import { seededRandom } from '../src/lib/random'
import { verifyPitchFrames } from '../src/voice/pitchAnalysis'
import { checkComposition, validateTutorHint, type ComposerStyle } from '../src/composer/rules'
import { advanceFading, validateSkillGraph, SKILL_GRAPH } from '../src/learning/curriculum'
import { eloProbability } from '../src/learning/elo'
import { newFsrsCard, scheduleCard, fsrsScheduler, Rating } from '../src/learning/fsrs'
import { analyzeChordExpectation } from '../src/composer/expectation'
import { requestTutorHint, tutorOverreliance, type TutorProvider } from '../src/tutor/client'
import type { ApState, CompositionData } from '../src/domain/types'

describe('AP trial generation',()=>{
  it('keeps the continuous pitch distance at or above 13 semitones whenever a separated candidate exists over 10,000 trials',()=>{
    const state=createInitialApState();const random=seededRandom(4221);let previous=undefined as number|undefined
    for(let index=0;index<10_000;index+=1){const trial=createTrainingTrial(state,{sessionId:'property',configHash:'test',appVersion:'test',random,previousMidi:previous});const distance=previous===undefined?Infinity:Math.abs(trial.pitchMidi-previous);const timbre=TIMBRES.find((entry)=>entry.id===trial.timbreId)!;const candidates=Array.from({length:Math.max(0,Math.min(AP_CONFIG.trainingMidi.max,timbre.maxMidi)-Math.max(AP_CONFIG.trainingMidi.min,timbre.minMidi)+1)},(_,offset)=>Math.max(AP_CONFIG.trainingMidi.min,timbre.minMidi)+offset).filter((midi)=>midi%12===trial.pc);const feasible=candidates.some((midi)=>previous===undefined||Math.abs(midi-previous)>=AP_CONFIG.assessment.minPitchDistance)
      if(feasible)expect(distance).toBeGreaterThanOrEqual(AP_CONFIG.assessment.minPitchDistance)
      else expect(distance).toBe(Math.max(...candidates.map((midi)=>Math.abs(midi-previous!))))
      previous=trial.pitchMidi
    }
  })
  it('balances active notes and caps weakness weighting at the configured maximum',()=>{
    const random=seededRandom(67);const pitches:PitchClass[]=[0,4,8];const normal=createBalancedPitchBlock(pitches,[],random);for(const pc of pitches)expect(normal.filter((value)=>value===pc)).toHaveLength(AP_CONFIG.blockTrialsPerPitchClass)
    const weighted=createBalancedPitchBlock(pitches,[4],random);expect(weighted.filter((value)=>value===4).length).toBeLessThanOrEqual(AP_CONFIG.blockTrialsPerPitchClass*AP_CONFIG.maximumWeightedRepeats);expect(weighted.filter((value)=>value===0).length).toBe(AP_CONFIG.blockTrialsPerPitchClass)
  })
  it('keeps TIMBRE_BLOCKED trials on one timbre and excludes assessment-only timbres from training',()=>{
    const state={...createInitialApState(),stage:'TIMBRE_BLOCKED' as const,pendingTimbre:'marimba'};const trials=createTrainingBlock(state,{sessionId:'blocked',configHash:'test',appVersion:'test',random:seededRandom(3),forcedTimbreId:'marimba'});expect(new Set(trials.map((trial)=>trial.timbreId))).toEqual(new Set(['marimba']));expect(trials.every((trial)=>TIMBRES.find((timbre)=>timbre.id===trial.timbreId)?.use==='training')).toBe(true)
  })
  it('makes assessment trials grayscale and held out',()=>{const trials=createAssessmentTrials('assessment',{configHash:'x',appVersion:'x',random:seededRandom(5)});expect(trials).toHaveLength(72);expect(trials.every((trial)=>trial.heldOut&&trial.buttonColorMode==='mono'&&!trial.colorCue)).toBe(true);expect(trials.every((trial)=>['piano','guitar'].includes(trial.timbreId))).toBe(true)})
  it('keeps every assessment timbre within its manifest range',()=>{const trials=createAssessmentTrials('assessment',{configHash:'x',appVersion:'x',random:seededRandom(5)},true,true);expect(trials).toHaveLength(144);expect(trials.every((trial)=>{const timbre=TIMBRES.find((entry)=>entry.id===trial.timbreId)!;return trial.pitchMidi>=timbre.minMidi&&trial.pitchMidi<=timbre.maxMidi})).toBe(true);expect(trials.filter((trial)=>trial.timbreId==='sine')).toHaveLength(36);expect(trials.filter((trial)=>trial.timbreId==='voiceB')).toHaveLength(36)})
  it('rounds 48-trial NFB blocks up to a multiple of active notes',()=>{const state={...createInitialApState(),stage:'NFB' as const,activeSet:[0,1,2,3,4,5,6] as (0|1|2|3|4|5|6|7|8|9|10|11)[]};const trials=createTrainingBlock(state,{sessionId:'nfb',configHash:'x',appVersion:'x',random:seededRandom(7)});expect(trials).toHaveLength(49);for(const pc of state.activeSet)expect(trials.filter((trial)=>trial.pc===pc)).toHaveLength(7)})
  it('keeps all trials in one block in one button-color mode',()=>{const state={...createInitialApState(),activeSet:Array.from({length:12},(_,pc)=>pc) as ApState['activeSet']};const trials=createTrainingBlock(state,{sessionId:'color-mode',configHash:'x',appVersion:'x',random:seededRandom(91),colorCue:true});expect(new Set(trials.map((trial)=>trial.buttonColorMode)).size).toBe(1)})
  it('shows per-trial feedback only in the configured feedback stages',()=>{for(const stage of ['FB','TIMBRE_BLOCKED','TIMBRE_MIXED'] as const)expect(shouldShowApFeedback('train',stage)).toBe(true);for(const stage of ['INTRO','NFB','TIMBRE_INTRO','TIMBRE_NFB','MAINT'] as const)expect(shouldShowApFeedback('train',stage)).toBe(false);expect(shouldShowApFeedback('test','ASSESSMENT')).toBe(false)})
  it('keeps every training pitch inside its selected timbre range',()=>{const activeTimbres=TIMBRES.filter((timbre)=>timbre.use==='training'&&timbre.id!=='selfVoice').map((timbre)=>timbre.id);const state={...createInitialApState(),stage:'MAINT' as const,activeSet:Array.from({length:12},(_,pc)=>pc) as ApState['activeSet'],activeTimbres};const random=seededRandom(211);let previousMidi:number|undefined;for(let index=0;index<1000;index+=1){const trial=createTrainingTrial(state,{sessionId:'range',configHash:'x',appVersion:'x',random,previousMidi});const timbre=TIMBRES.find((entry)=>entry.id===trial.timbreId)!;expect(trial.pitchMidi).toBeGreaterThanOrEqual(timbre.minMidi);expect(trial.pitchMidi).toBeLessThanOrEqual(timbre.maxMidi);expect(timbre.use).toBe('training');previousMidi=trial.pitchMidi}})
})

describe('AP level progression and evaluation',()=>{
  it('schedules baseline, periodic, post, and retention assessments from their reference dates',()=>{
    const baseline={kind:'baseline',ts:'2026-01-01T00:00:00.000Z'}
    expect(nextAssessmentKind([],new Date('2026-01-01T00:00:00.000Z'))).toBe('baseline')
    expect(nextAssessmentKind([baseline],new Date('2026-01-15T00:00:00.000Z'))).toBe('periodic')
    expect(nextAssessmentKind([baseline],new Date('2026-02-26T00:00:00.000Z'))).toBe('post')
    const post={kind:'post',ts:'2026-02-26T00:00:00.000Z'}
    expect(nextAssessmentKind([baseline,post],new Date('2026-03-28T00:00:00.000Z'))).toBe('fu30')
    expect(nextAssessmentKind([baseline,post,{kind:'fu30',ts:'2026-03-28T00:00:00.000Z'}],new Date('2026-05-27T00:00:00.000Z'))).toBe('fu90')
  })
  it('changes one difficulty axis at a time and enters maintenance after twelve notes',()=>{
    let state:ApState={...createInitialApState(),stage:'NFB',activeSet:[0,4,8,2,6,10,3,7,11,1,5] as (0|1|2|3|4|5|6|7|8|9|10|11)[],activeTimbres:['piano','marimba','electricPiano','violin','flute','cello','clarinet','voiceA'],pitchStepsSinceTimbreStep:0}
    state=advanceApState(state,{accuracy:1,accuracyByPitch:Array(11).fill(1),medianRtMs:1000,nfbPassed:true})
    expect(state.activeSet).toHaveLength(12);expect(state.stage).toBe('INTRO')
    state=advanceApState({...state,stage:'NFB'},{accuracy:1,accuracyByPitch:Array(12).fill(1),medianRtMs:1000,nfbPassed:true});expect(state.stage).toBe('MAINT')
  })
  it('uses a short resume check to retain or regress the current stage',()=>{expect(stageAfterResumeCheck('NFB',0.9)).toBe('NFB');expect(stageAfterResumeCheck('NFB',0.7)).toBe('FB');expect(stageAfterResumeCheck('TIMBRE_NFB',0.7)).toBe('TIMBRE_MIXED');expect(stageAfterResumeCheck('MAINT',0.7)).toBe('FB')})
  it('computes octave, timbre, and timbre-family metrics for assessment',()=>{const metrics=calculateApMetrics([{pc:0,responsePc:0,rtMs:100,octave:3,timbreId:'piano'},{pc:1,responsePc:2,rtMs:200,octave:4,timbreId:'guitar'}]);expect(metrics.accuracy).toBe(0.5);expect(metrics.confusion).toBeDefined();expect(metrics.timbreOctaveAccuracy).toEqual({piano:{3:1,4:null,5:null},guitar:{3:null,4:0,5:null}});expect(metrics.timbreFamilyAccuracy).toEqual({'打鍵・減衰音':1,'撥弦・減衰音':0})})
  it.each(['standard','high'] as const)('virtual learner reaches MAINT for the %s curriculum without changing two axes at once',group=>{const result=simulatePerfectApLearner(group);expect(result.finalState.stage).toBe('MAINT');expect(result.finalState.activeSet).toHaveLength(12);expect(result.transitions).toBeLessThan(AP_CONFIG.simulationMaxTransitions)})
})

describe('audio timing and pitch math',()=>{
  it('maps audio context times to performance time and computes RT',()=>{expect(contextTimeToPerformanceMs(6,{contextTime:5,performanceTime:1000})).toBe(2000);expect(responseTimeMs(2140,2000)).toBe(140)})
  it('handles negative modulo, circular distance, cents, and octave-equivalent errors',()=>{expect(positiveModulo(-1,12)).toBe(11);expect(circularPitchClassError(0,11)).toBe(1);expect(centsDeviation(880,440)).toBe(1200);expect(octaveEquivalentCents(880,69)).toEqual({cents:0,octaveOffset:1})})
  it('accepts only voice takes within the tolerance window',()=>{const frames=Array.from({length:100},(_,index)=>({frequency:440,clarity:0.95,timeMs:index*20,cents:5}));expect(verifyPitchFrames(frames,2200).verified).toBe(true);const off=frames.map((frame)=>({...frame,cents:35}));expect(verifyPitchFrames(off,2200).verified).toBe(false)})
})

describe('composition and curriculum',()=>{
  it('fades worked examples to constraint tasks and regresses after two low scores',()=>{
    expect(advanceFading('worked',0.9,0)).toEqual({stage:'completion25',lowCount:0})
    expect(advanceFading('completion25',0.9,0)).toEqual({stage:'completion50',lowCount:0})
    expect(advanceFading('completion50',0.9,0)).toEqual({stage:'completion75',lowCount:0})
    expect(advanceFading('completion75',0.9,0)).toEqual({stage:'constraint',lowCount:0})
    expect(advanceFading('constraint',0.4,0)).toEqual({stage:'constraint',lowCount:1})
    expect(advanceFading('constraint',0.4,1)).toEqual({stage:'completion75',lowCount:0})
    expect(advanceFading('constraint',0.7,1)).toEqual({stage:'constraint',lowCount:0})
  })
  const composition=(notes:CompositionData['tracks'][number]['notes']):CompositionData=>({meta:{key:'C',meter:'4/4',tempo:90,ppq:480},tracks:[{id:'melody',name:'旋律',notes},{id:'bass',name:'低音',notes:[]}],chords:[]})
  it('validates a DAG seed and detects cycles',()=>{expect(validateSkillGraph(SKILL_GRAPH)).toEqual([]);const cyclic={...SKILL_GRAPH,nodes:[...SKILL_GRAPH.nodes,{id:'cycle',track:'T0',title:'循環',prerequisites:['cycle'],kcIds:[]}]};expect(validateSkillGraph(cyclic).some((message)=>message.includes('cycle'))).toBe(true)})
  it('includes rule fixtures for a passing and failing melody range',()=>{const good=composition([{pitch:60,startTick:0,durTick:480,velocity:80,voice:'soprano'},{pitch:64,startTick:480,durTick:480,velocity:80,voice:'soprano'}]);const bad=composition([{pitch:48,startTick:0,durTick:480,velocity:80,voice:'soprano'},{pitch:75,startTick:480,durTick:480,velocity:80,voice:'soprano'}]);expect(checkComposition(good,'classical')).toEqual([]);expect(checkComposition(bad,'classical').some((entry)=>entry.id==='MEL-RANGE')).toBe(true)})
  it('detects a form length mismatch from the notes rather than echoing the requested length',()=>{const oneBar=composition([{pitch:60,startTick:0,durTick:480,velocity:80,voice:'melody'}]);expect(checkComposition(oneBar,'classical',{bars:2}).some((entry)=>entry.id==='FORM-SPEC')).toBe(true);expect(checkComposition(oneBar,'classical',{bars:1}).some((entry)=>entry.id==='FORM-SPEC')).toBe(false)})
  it('has positive and negative fixtures for all implemented composition rules',()=>{
    const note=(pitch:number,startTick:number,voice='melody')=>({pitch,startTick,durTick:480,velocity:80,voice})
    const melody=[note(60,0),note(68,480),note(70,960)]
    const cadenceData=composition([note(60,0),note(67,1440)])
    const parallelData:CompositionData={meta:{key:'C',meter:'4/4',tempo:90,ppq:480},tracks:[{id:'soprano',name:'上声',notes:[note(67,0,'soprano'),note(69,480,'soprano')]},{id:'bass',name:'低音',notes:[note(60,0,'bass'),note(62,480,'bass')]}],chords:[]}
    const crossed:CompositionData={meta:{key:'C',meter:'4/4',tempo:90,ppq:480},tracks:[{id:'melody',name:'旋律',notes:[note(72,0),note(60,480)]},{id:'bass',name:'低音',notes:[note(60,0,'bass'),note(65,480,'bass')]}],chords:[]}
    const spaced:CompositionData={meta:{key:'C',meter:'4/4',tempo:90,ppq:480},tracks:[{id:'soprano',name:'上声',notes:[note(80,0,'soprano')]},{id:'alto',name:'中声',notes:[note(65,0,'alto')]},{id:'tenor',name:'下声',notes:[note(50,0,'tenor')]}],chords:[]}
    const leading=composition([note(71,0),note(69,480)])
    const functional:CompositionData={...composition([]),chords:[{startTick:0,durTick:480,symbol:'G',roman:'V'},{startTick:480,durTick:480,symbol:'F',roman:'IV'}]}
    const tooLong=composition([note(60,1920)])
    const cases:[string,CompositionData,ComposerStyle,string,Parameters<typeof checkComposition>[2],CompositionData,ComposerStyle,Parameters<typeof checkComposition>[2]][]=[
      ['MEL-LEAP',composition(melody),'classical', 'MEL-LEAP',{},composition([note(60,0),note(68,480),note(66,960)]),'classical',{}],
      ['MEL-CADENCE',cadenceData,'classical','MEL-CADENCE', {cadences:[{bar:1,type:'PAC'}]},composition([note(60,0),note(72,1440)]),'classical',{cadences:[{bar:1,type:'PAC'}]}],
      ['HAR-PARALLEL',parallelData,'classical','HAR-PARALLEL',{}, {...parallelData,tracks:parallelData.tracks.map((track)=>({...track,notes:track.notes.map((entry)=>({...entry,pitch:entry.voice==='soprano'&&entry.startTick===480?68:entry.pitch}))}))},'classical',{}],
      ['HAR-CROSS',crossed,'chorale','HAR-CROSS',{}, {...crossed,tracks:[crossed.tracks[0],{...crossed.tracks[1],notes:[note(60,0,'bass'),note(55,480,'bass')]}]},'chorale',{}],
      ['HAR-SPACING',spaced,'chorale','HAR-SPACING',{}, {...spaced,tracks:[spaced.tracks[0],{...spaced.tracks[1],notes:[note(72,0,'alto')]},{...spaced.tracks[2],notes:[note(65,0,'tenor')]}]},'chorale',{}],
      ['HAR-LT',leading,'classical','HAR-LT',{},composition([note(71,0),note(72,480)]),'classical',{}],
      ['HAR-FUNC',functional,'classical','HAR-FUNC',{}, {...functional,chords:[functional.chords[0],{...functional.chords[1],roman:'I',symbol:'C'}]},'classical',{}],
      ['FORM-SPEC',tooLong,'classical','FORM-SPEC',{bars:1},composition([note(60,0)]),'classical',{bars:1}],
    ]
    for(const [label,bad,badStyle,id,badOptions,good,goodStyle,goodOptions] of cases){expect(checkComposition(bad,badStyle,badOptions).some((entry)=>entry.id===id),`${label} positive`).toBe(true);expect(checkComposition(good,goodStyle,goodOptions).some((entry)=>entry.id===id),`${label} negative`).toBe(false)}
  })
  it('rejects tutor examples that exceed the hint sequence and one-bar limit',()=>{expect(validateTutorHint({hintLevel:4,message:'試してみましょう',targetBars:[1],example:{bars:2,notes:[60,62]}},[1,2,3],true)).toBe(false);expect(validateTutorHint({hintLevel:4,message:'試してみましょう',targetBars:[1],example:{bars:1,notes:[60]}},[1,2,3],true)).toBe(true)})
  it('requires explicit sharing consent, disables tutor hints in checkpoints, and validates ordered hint levels',async()=>{const hint={hintLevel:1,message:'課題の条件を思い出しましょう。',targetBars:[1]};const provider: TutorProvider={requestHint:async()=>hint};const request={attemptId:'a',taskPrompt:'旋律を作る',violations:[],usedLevels:[],hasResubmitted:false,barCount:1,checkpoint:false,externalSharingConsent:false};await expect(requestTutorHint(provider,request)).rejects.toThrow('同意');await expect(requestTutorHint(provider,{...request,externalSharingConsent:true,checkpoint:true})).rejects.toThrow('チェックポイント');await expect(requestTutorHint(provider,{...request,externalSharingConsent:true})).resolves.toEqual(hint);expect(validateTutorHint({hintLevel:3,message:'続けましょう',targetBars:[1]},[2],false)).toBe(false)})
  it('flags a large gap between AI-supported practice and AI-free checkpoints',()=>{const gap=tutorOverreliance([0.9,0.8],[0.5,0.4]);expect(gap?.gap).toBeCloseTo(0.4);expect(gap?.warning).toBe(true);expect(tutorOverreliance([],[])).toBeUndefined()})
  it('keeps chord expectation analysis disabled without a licensed corpus and interpolates up to trigrams',()=>{const sequence=[{roman:'I'},{roman:'V'},{roman:'I'}];expect(analyzeChordExpectation(sequence,undefined)).toBeUndefined();const corpus={license:'CC0',unigram:{I:8,V:2},bigram:{'*':{I:4,V:6},'I':{V:9,I:1}},trigram:{'*':{I:5,V:5},'I|V':{I:9,V:1}}};const points=analyzeChordExpectation(sequence,corpus);expect(points).toHaveLength(3);expect(points?.[2].probability).toBeGreaterThan(0.5);expect(points?.[2].informationContent).toBeGreaterThan(0)})
  it('calculates Elo probabilities on a 0–1 scale',()=>{expect(eloProbability(0,0)).toBe(0.5);expect(eloProbability(2,0)).toBeGreaterThan(0.85)})
  it('matches the FSRS library output for the same card and rating',()=>{const now=new Date('2025-01-01T00:00:00.000Z');const card=newFsrsCard(now);const result=scheduleCard(card,Rating.Good,now);const direct=fsrsScheduler.repeat(card,now)[Rating.Good];expect(result.card).toEqual(direct.card);expect(result.log).toEqual(direct.log)})
})
