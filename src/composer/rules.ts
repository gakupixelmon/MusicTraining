import { COMPOSITION_CONFIG } from '../../config/composition'
import { LEARNING_CONFIG } from '../../config/learning'
import type { CompositionData } from '../domain/types'

export type ComposerStyle='chorale'|'classical'|'pop'|'jazz'
export type RuleId='MEL-RANGE'|'MEL-LEAP'|'MEL-CADENCE'|'HAR-PARALLEL'|'HAR-CROSS'|'HAR-SPACING'|'HAR-LT'|'HAR-FUNC'|'FORM-SPEC'
export interface RuleViolation {id:RuleId;severity:'warning'|'info'|'error';bar:number;beat:number;voice?:string;message:string}
const styles:Record<RuleId,ComposerStyle[]>={'MEL-RANGE':['chorale','classical','pop','jazz'],'MEL-LEAP':['chorale','classical'],'MEL-CADENCE':['chorale','classical','pop','jazz'],'HAR-PARALLEL':['chorale','classical'],'HAR-CROSS':['chorale'],'HAR-SPACING':['chorale'],'HAR-LT':['chorale','classical'],'HAR-FUNC':['classical'],'FORM-SPEC':['chorale','classical','pop','jazz']}
export interface CadenceRequirement {bar:number;type:'HC'|'PAC'}
const keyPcs:Record<string,number>={C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11}
const notePc=(midi:number)=>((midi%COMPOSITION_CONFIG.pitchClassCount)+COMPOSITION_CONFIG.pitchClassCount)%COMPOSITION_CONFIG.pitchClassCount
function meterBarTicks(data:CompositionData){const [beats,unit]=data.meta.meter.split('/').map(Number);return data.meta.ppq*beats*COMPOSITION_CONFIG.beatsPerWholeNote/unit}
function chordFunction(roman:string):'T'|'S'|'D'|'?'{const value=roman.replace(/[0-9+°ø]/g,'');if(['I','i','vi','VI'].includes(value))return'T';if(['IV','iv','ii','II'].includes(value))return'S';if(['V','v','vii','VII'].includes(value))return'D';return'?'}
export function checkComposition(data:CompositionData,style:ComposerStyle,options:{maxSemitones?:number;bars?:number;cadenceBars?:number[];cadences?:CadenceRequirement[];tonicPitchClass?:number}={}):RuleViolation[] {
  const violations:RuleViolation[]=[];const active=(id:RuleId)=>styles[id].includes(style);const notes=data.tracks.flatMap((track)=>track.notes.map((note)=>({...note,voice:note.voice||track.id})));const byVoice=new Map<string,typeof notes>()
  for(const note of notes)byVoice.set(note.voice,[...(byVoice.get(note.voice)??[]),note])
  const barTicks=meterBarTicks(data);const actualBars=notes.length?Math.ceil(Math.max(...notes.map((note)=>note.startTick+note.durTick))/barTicks):0;const tonic=options.tonicPitchClass??keyPcs[data.meta.key]??COMPOSITION_CONFIG.melodyTonicPc
  const firstTrack=data.tracks[0]
  const melody=firstTrack?[...firstTrack.notes.map((note)=>({...note,voice:note.voice||firstTrack.id}))].sort((a,b)=>a.startTick-b.startTick):[]
  if(active('MEL-RANGE')&&melody.length){const pitches=melody.map((note)=>note.pitch);if(Math.max(...pitches)-Math.min(...pitches)>(options.maxSemitones??COMPOSITION_CONFIG.melodyMaxRangeSemitones))violations.push({id:'MEL-RANGE',severity:'warning',bar:1,beat:1,voice:melody[0].voice,message:'旋律の音域が設定範囲を超えています。'})}
  if(active('MEL-LEAP'))for(let index=1;index<melody.length;index+=1){const previous=melody[index-1],current=melody[index];const leap=current.pitch-previous.pitch;if(Math.abs(leap)>=COMPOSITION_CONFIG.melodyLeapWarningSemitones&&index+1<melody.length){const next=melody[index+1];if(Math.sign(next.pitch-current.pitch)!==-Math.sign(leap)||Math.abs(next.pitch-current.pitch)>COMPOSITION_CONFIG.stepwiseMaximumSemitones)violations.push({id:'MEL-LEAP',severity:'warning',bar:Math.floor(current.startTick/barTicks)+1,beat:1,voice:current.voice,message:'跳躍の後に反対方向の順次進行がありません。'})}}
  if(active('FORM-SPEC')&&options.bars!==undefined&&actualBars!==options.bars)violations.push({id:'FORM-SPEC',severity:'error',bar:Math.max(1,actualBars),beat:1,message:`小節数が課題条件（${options.bars}小節）と異なります。`})
  for(const bar of options.cadenceBars??[])if(active('MEL-CADENCE')){const barNotes=melody.filter((note)=>Math.floor(note.startTick/barTicks)+1===bar);if(!barNotes.length)violations.push({id:'MEL-CADENCE',severity:'error',bar,beat:1,message:'指定された終止位置に旋律がありません。'})}
  if(active('MEL-CADENCE'))for(const requirement of options.cadences??[]){const barNotes=melody.filter((note)=>Math.floor(note.startTick/barTicks)+1===requirement.bar);const finalNote=barNotes.at(-1);const expected=requirement.type==='PAC'?tonic:(tonic+COMPOSITION_CONFIG.dominantPcOffset)%COMPOSITION_CONFIG.pitchClassCount;if(!finalNote||notePc(finalNote.pitch)!==expected)violations.push({id:'MEL-CADENCE',severity:'error',bar:requirement.bar,beat:1,voice:finalNote?.voice,message:`指定された${requirement.type==='PAC'?'完全終止':'半終止'}の音階度数を確認しましょう。`})}
  const voiceGroups=[...byVoice.entries()].map(([name,voiceNotes])=>({name,notes:voiceNotes.sort((a,b)=>a.startTick-b.startTick),average:voiceNotes.reduce((sum,note)=>sum+note.pitch,0)/(voiceNotes.length||1)})).sort((a,b)=>b.average-a.average)
  for(let upperIndex=0;upperIndex<voiceGroups.length;upperIndex+=1)for(let lowerIndex=upperIndex+1;lowerIndex<voiceGroups.length;lowerIndex+=1){const upper=voiceGroups[upperIndex],lower=voiceGroups[lowerIndex];const shared=upper.notes.flatMap((a)=>lower.notes.filter((b)=>a.startTick===b.startTick).map((b)=>({a,b}))).sort((a,b)=>a.a.startTick-b.a.startTick)
    for(const pair of shared){const bar=Math.floor(pair.a.startTick/barTicks)+1;if(active('HAR-CROSS')&&pair.a.pitch<pair.b.pitch)violations.push({id:'HAR-CROSS',severity:'warning',bar,beat:1,voice:upper.name,message:'声部が交差しています。'});if(active('HAR-SPACING')&&upperIndex<COMPOSITION_CONFIG.upperVoicesForSpacing-1&&lowerIndex===upperIndex+1&&pair.a.pitch-pair.b.pitch>COMPOSITION_CONFIG.adjacentUpperVoiceSpacingSemitones)violations.push({id:'HAR-SPACING',severity:'warning',bar,beat:1,voice:upper.name,message:'隣接する上声部の間隔が1オクターブを超えています。'})}
    for(let index=1;index<shared.length;index+=1){const previous=shared[index-1],current=shared[index];const intervalA=Math.abs(previous.a.pitch-previous.b.pitch)%COMPOSITION_CONFIG.pitchClassCount;const intervalB=Math.abs(current.a.pitch-current.b.pitch)%COMPOSITION_CONFIG.pitchClassCount;const moveA=Math.sign(current.a.pitch-previous.a.pitch);const moveB=Math.sign(current.b.pitch-previous.b.pitch);const consonant=(interval:number)=>interval===COMPOSITION_CONFIG.parallelIntervalFifths||interval===0;if(active('HAR-PARALLEL')&&consonant(intervalA)&&intervalB===intervalA&&moveA===moveB&&moveA!==0)violations.push({id:'HAR-PARALLEL',severity:'warning',bar:Math.floor(current.a.startTick/barTicks)+1,beat:1,message:intervalA===0?'連続するオクターブがあります。':'連続する5度があります。'})}
  }
  if(active('HAR-LT'))for(const group of [voiceGroups[0],voiceGroups.at(-1)].filter((value):value is (typeof voiceGroups)[number]=>Boolean(value)))for(let index=0;index<group.notes.length-1;index+=1){const note=group.notes[index];if(notePc(note.pitch)===(tonic+COMPOSITION_CONFIG.leadingTonePcOffset)%COMPOSITION_CONFIG.pitchClassCount&&notePc(group.notes[index+1].pitch)!==tonic)violations.push({id:'HAR-LT',severity:'warning',bar:Math.floor(note.startTick/barTicks)+1,beat:1,voice:group.name,message:'外声の導音が主音へ解決していません。'})}
  if(active('HAR-FUNC'))for(let index=1;index<data.chords.length;index+=1){const before=chordFunction(data.chords[index-1].roman);const after=chordFunction(data.chords[index].roman);if(before==='D'&&after==='S')violations.push({id:'HAR-FUNC',severity:'info',bar:Math.floor(data.chords[index].startTick/barTicks)+1,beat:1,message:'この和音進行は様式上の慣習から外れることがあります。'})}
  return violations
}

export interface TutorHint {hintLevel:1|2|3|4;message:string;targetBars:number[];example?:{bars:number;notes:number[]}}
export function validateTutorHint(hint:TutorHint,usedLevels:number[],hasResubmitted:boolean):boolean {
  if(!Number.isInteger(hint.hintLevel)||hint.hintLevel<1||hint.hintLevel>4)return false
  if(Array.from({length:hint.hintLevel-1},(_,index)=>index+1).some((level)=>!usedLevels.includes(level)))return false
  if(hint.hintLevel===4&&(!usedLevels.includes(1)||!usedLevels.includes(2)||!usedLevels.includes(3)||!hasResubmitted))return false
  if(!Array.isArray(hint.targetBars)||hint.targetBars.length===0||hint.targetBars.length>LEARNING_CONFIG.tutor.maxTargetBars||hint.targetBars.some((bar)=>!Number.isInteger(bar)||bar<1)||new Set(hint.targetBars).size!==hint.targetBars.length)return false
  if(hint.hintLevel!==4&&hint.example)return false
  if(hint.hintLevel===4&&(!hint.example||!Number.isInteger(hint.example.bars)||hint.example.bars<1||hint.example.bars>COMPOSITION_CONFIG.hiddenTutorMaxExampleBars||hint.example.notes.length===0||hint.example.notes.length>LEARNING_CONFIG.tutor.maxExampleNotes||hint.example.notes.some((note)=>!Number.isInteger(note)||note<0||note>127)))return false
  return true
}
