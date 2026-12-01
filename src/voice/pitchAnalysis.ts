import { PitchDetector } from 'pitchy'
import { VOICE_CONFIG } from '../../config/voice'
import { median } from '../lib/metrics'

export interface PitchFrame { frequency: number; clarity: number; timeMs: number; cents: number }
export interface VoiceVerification { verified: boolean; medianCents: number; inTolFraction: number; frames: PitchFrame[]; durationMs: number }

export function analyzePitchSamples(samples: Float32Array, sampleRate: number, targetMidi: number): PitchVerificationResult {
  const detector=PitchDetector.forFloat32Array(samples.length); const [frequency,clarity]=detector.findPitch(samples,sampleRate)
  return { frequency,clarity,targetMidi }
}
export interface PitchVerificationResult { frequency:number; clarity:number; targetMidi:number }

export function verifyPitchFrames(frames: PitchFrame[], durationMs: number): VoiceVerification {
  const usable=frames.filter((frame)=>frame.timeMs>=VOICE_CONFIG.analysisStartOffsetMs&&Math.abs(frame.cents)<=VOICE_CONFIG.verifiedFrameCents)
  const analyzed=frames.filter((frame)=>frame.timeMs>=VOICE_CONFIG.analysisStartOffsetMs)
  const medianCents=median(analyzed.map((frame)=>frame.cents))
  const inTolFraction=analyzed.length?usable.length/analyzed.length:0
  return { verified:durationMs-VOICE_CONFIG.analysisStartOffsetMs>=VOICE_CONFIG.verificationMinimumMs&&Math.abs(medianCents)<=VOICE_CONFIG.verifiedMedianCents&&inTolFraction>=VOICE_CONFIG.verifiedFrameFraction,medianCents,inTolFraction,frames,durationMs }
}

export function buildPcmWav(samples: Float32Array, sampleRate: number): Blob {
  const bytesPerSample=2; const dataSize=samples.length*bytesPerSample; const buffer=new ArrayBuffer(44+dataSize); const view=new DataView(buffer)
  const writeText=(offset:number,text:string)=>[...text].forEach((character,index)=>view.setUint8(offset+index,character.charCodeAt(0)))
  writeText(0,'RIFF'); view.setUint32(4,36+dataSize,true); writeText(8,'WAVE'); writeText(12,'fmt '); view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true); view.setUint32(24,sampleRate,true); view.setUint32(28,sampleRate*bytesPerSample,true); view.setUint16(32,bytesPerSample,true); view.setUint16(34,bytesPerSample*8,true); writeText(36,'data'); view.setUint32(40,dataSize,true)
  for(let index=0;index<samples.length;index+=1){const clamped=Math.max(-1,Math.min(1,samples[index]));view.setInt16(44+index*bytesPerSample,clamped<0?clamped*32768:clamped*32767,true)}
  return new Blob([buffer],{type:'audio/wav'})
}
