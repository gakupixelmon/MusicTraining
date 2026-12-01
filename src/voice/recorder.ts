import { VOICE_CONFIG } from '../../config/voice'
import { THEORY_CONFIG } from '../../config/ap'
import { AUDIO_CONFIG } from '../../config/audio'
import { midiToFrequency, centsDeviation, median } from '../lib/metrics'
import { buildPcmWav, verifyPitchFrames, type PitchFrame, type VoiceVerification } from './pitchAnalysis'

export interface RecordingTake { audio: Blob; verification: VoiceVerification }
export interface PitchCapture { stop(): Promise<Float32Array>; readonly sampleRate: number }

export async function beginVoiceCapture(onFrame?: (frame: PitchFrame) => void, targetMidi?: number,a4Hz=THEORY_CONFIG.a4Hz): Promise<PitchCapture> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('このブラウザーはマイク録音に対応していません。録音なしの学習は利用できます。')
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})
  const context=new AudioContext(); await context.audioWorklet.addModule('/pitch-capture-processor.js')
  const source=context.createMediaStreamSource(stream); const worklet=new AudioWorkletNode(context,'pitch-capture-processor'); const silent=context.createGain(); silent.gain.value=0
  source.connect(worklet); worklet.connect(silent); silent.connect(context.destination)
  const chunks:Float32Array[]=[]; let windowBuffer=new Float32Array(0); let totalSamples=0; let processedSamples=0; const detectorInputSize=VOICE_CONFIG.pitchWindowSamples
  const {PitchDetector}=await import('pitchy'); const detector=PitchDetector.forFloat32Array(detectorInputSize)
  worklet.port.onmessage=(event:MessageEvent<ArrayBuffer>)=>{
    const chunk=new Float32Array(event.data); chunks.push(chunk); totalSamples+=chunk.length
    const appended=new Float32Array(windowBuffer.length+chunk.length); appended.set(windowBuffer); appended.set(chunk,windowBuffer.length); windowBuffer=appended
    while(windowBuffer.length>=detectorInputSize){
      const [frequency,clarity]=detector.findPitch(windowBuffer.subarray(0,detectorInputSize),context.sampleRate);if(frequency>0&&clarity>=VOICE_CONFIG.minimumPitchClarity){const cents=targetMidi===undefined?0:centsDeviation(frequency,midiToFrequency(targetMidi,a4Hz));onFrame?.({frequency,clarity,timeMs:(processedSamples+detectorInputSize)/context.sampleRate*1000,cents})}
      const hop=VOICE_CONFIG.pitchHopSamples;windowBuffer=windowBuffer.slice(hop);processedSamples+=hop
    }
  }
  return {sampleRate:context.sampleRate,stop:async()=>{worklet.port.onmessage=null;source.disconnect();worklet.disconnect();silent.disconnect();stream.getTracks().forEach((track)=>track.stop());await context.close();const merged=new Float32Array(totalSamples);let writeOffset=0;for(const chunk of chunks){merged.set(chunk,writeOffset);writeOffset+=chunk.length}return merged}}
}

export async function recordVoiceTake(targetMidi:number, onFrame?:(frame:PitchFrame)=>void,a4Hz=THEORY_CONFIG.a4Hz):Promise<RecordingTake> {
  const guide=new AudioContext(); if(guide.state!=='running')await guide.resume(); const oscillator=guide.createOscillator(); const gain=guide.createGain(); oscillator.type='triangle';oscillator.frequency.value=midiToFrequency(targetMidi,a4Hz);gain.gain.value=AUDIO_CONFIG.voiceGuideGain;oscillator.connect(gain);gain.connect(guide.destination);const now=guide.currentTime;oscillator.start(now);oscillator.stop(now+VOICE_CONFIG.guideDurationMs/1000)
  await new Promise((resolve)=>setTimeout(resolve,VOICE_CONFIG.guideDurationMs+50));await guide.close()
  const capture=await beginVoiceCapture(onFrame,targetMidi,a4Hz);await new Promise((resolve)=>setTimeout(resolve,VOICE_CONFIG.recordingTargetMs));const samples=await capture.stop()
  const frames:PitchFrame[]=[];const stride=VOICE_CONFIG.pitchHopSamples;const windowSize=VOICE_CONFIG.pitchWindowSamples;const {PitchDetector}=await import('pitchy');const detector=PitchDetector.forFloat32Array(windowSize)
  for(let offset=0;offset+windowSize<=samples.length;offset+=stride){const [frequency,clarity]=detector.findPitch(samples.subarray(offset,offset+windowSize),capture.sampleRate);if(frequency>0&&clarity>=VOICE_CONFIG.minimumPitchClarity){const cents=centsDeviation(frequency,midiToFrequency(targetMidi,a4Hz));frames.push({frequency,clarity,timeMs:offset/capture.sampleRate*1000,cents})}}
  const verification=verifyPitchFrames(frames,samples.length/capture.sampleRate*1000)
  if(!verification.verified)return {audio:new Blob(),verification}
  const first=samples.findIndex((value)=>Math.abs(value)>VOICE_CONFIG.silenceThreshold);let last=samples.length-1;while(last>first&&Math.abs(samples[last])<=VOICE_CONFIG.silenceThreshold)last-=1
  const trimmed=samples.slice(Math.max(0,first),last+1);const fadeLength=Math.max(1,Math.round(capture.sampleRate*VOICE_CONFIG.fadeMs/1000));let peak=0;trimmed.forEach((value)=>{peak=Math.max(peak,Math.abs(value))});const factor=peak?VOICE_CONFIG.normalizationPeak/peak:1
  for(let index=0;index<trimmed.length;index+=1){const fade=Math.min(1,index/fadeLength,(trimmed.length-index-1)/fadeLength);trimmed[index]*=Math.max(0,fade)*factor}
  return {audio:buildPcmWav(trimmed,capture.sampleRate),verification:{...verification,durationMs:trimmed.length/capture.sampleRate*1000}}
}

export function summarizePitchFrames(frames:PitchFrame[]):number {return median(frames.map((frame)=>frame.cents))}
