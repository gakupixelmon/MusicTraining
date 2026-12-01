import { AP_CONFIG, THEORY_CONFIG } from '../../config/ap'
import { AUDIO_CONFIG } from '../../config/audio'
import { TIMBRES, type TimbreManifest } from '../../config/timbres'
import { midiToFrequency } from '../lib/metrics'
import { currentOutputTimestamp, contextTimeToPerformanceMs } from './timing'

export interface ScheduledNote { onsetContextTime: number; onsetPerformanceMs: number; endContextTime: number }
let audioContext: AudioContext | undefined
const voiceSampleBuffers=new Map<string,AudioBuffer>()
let referencePitchHz:number=THEORY_CONFIG.a4Hz
export function setReferencePitchHz(value:number):void{referencePitchHz=value}
export function getAudioContext(): AudioContext {
  if (!audioContext) audioContext = new AudioContext({ latencyHint: AUDIO_CONFIG.latencyHint })
  return audioContext
}
export async function unlockAudio(): Promise<void> { const context = getAudioContext(); if (context.state !== 'running') await context.resume() }
export async function registerVoiceSample(sampleId:string,wav:Blob):Promise<void>{if(voiceSampleBuffers.has(sampleId))return;const context=getAudioContext();const buffer=await context.decodeAudioData(await wav.arrayBuffer());voiceSampleBuffers.set(sampleId,buffer)}
export function unregisterVoiceSample(sampleId:string):void{voiceSampleBuffers.delete(sampleId)}

function voiceSignal(context: AudioContext, midi: number, when: number, durationSeconds: number, manifest: TimbreManifest, gainValue: number): void {
  const frequency = midiToFrequency(midi, referencePitchHz)
  const envelope = context.createGain(); envelope.gain.setValueAtTime(AUDIO_CONFIG.minimumGain, when); envelope.gain.exponentialRampToValueAtTime(gainValue, when + AUDIO_CONFIG.noteAttackSeconds); envelope.gain.setTargetAtTime(AUDIO_CONFIG.minimumGain, when + durationSeconds * AUDIO_CONFIG.noteReleaseStartFraction, Math.max(AUDIO_CONFIG.minimumReleaseSeconds, durationSeconds * AUDIO_CONFIG.noteReleaseFraction)); envelope.connect(context.destination)
  if (manifest.id === 'voiceA' || manifest.id === 'voiceB') {
    const oscillator = context.createOscillator(); oscillator.type = 'sawtooth'; oscillator.frequency.setValueAtTime(frequency, when)
    const vibrato=context.createOscillator();const vibratoDepth=context.createGain();vibrato.frequency.value=AUDIO_CONFIG.voiceVibratoHz;vibratoDepth.gain.value=frequency*(2**(AUDIO_CONFIG.voiceVibratoCents/1200)-1);vibrato.connect(vibratoDepth);vibratoDepth.connect(oscillator.frequency);vibrato.start(when);vibrato.stop(when+durationSeconds+AUDIO_CONFIG.oscillatorTailSeconds)
    const pulse = context.createGain(); pulse.gain.value = AUDIO_CONFIG.voiceGain; oscillator.connect(pulse)
    for (const [index, center] of (manifest.formants?.frequencies??[]).entries()) { const filter = context.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = center; filter.Q.value = AUDIO_CONFIG.formantQ; const gain = context.createGain(); gain.gain.value = manifest.formants?.gains[index]??AUDIO_CONFIG.formantGains[index]; pulse.connect(filter); filter.connect(gain); gain.connect(envelope) }
    oscillator.start(when); oscillator.stop(when + durationSeconds + AUDIO_CONFIG.oscillatorTailSeconds); return
  }
  const harmonics = manifest.harmonics ?? [1]
  harmonics.forEach((amplitude,index) => { const oscillator = context.createOscillator(); oscillator.type = manifest.waveform; oscillator.frequency.setValueAtTime(frequency * (index + 1), when); const partial = context.createGain(); partial.gain.value = amplitude / harmonics.length; oscillator.connect(partial); partial.connect(envelope); oscillator.start(when); oscillator.stop(when + durationSeconds + AUDIO_CONFIG.oscillatorTailSeconds) })
}
export function scheduleNote(midi: number, timbreId: string, durationMs:number = AP_CONFIG.pitchDurationMs, gain = 0.22, at?: number, sampleId?:string): ScheduledNote {
  const context = getAudioContext(); const manifest = TIMBRES.find((entry) => entry.id === timbreId) ?? TIMBRES[0]; const onset = at ?? context.currentTime + AUDIO_CONFIG.initialBufferMs/1000; const durationSeconds = durationMs / 1000
  const stamp = currentOutputTimestamp(context);const buffer=sampleId?voiceSampleBuffers.get(sampleId):undefined
  if(timbreId==='selfVoice'&&buffer){const source=context.createBufferSource();source.buffer=buffer;const envelope=context.createGain();envelope.gain.setValueAtTime(gain,onset);source.connect(envelope);envelope.connect(context.destination);source.start(onset,0,Math.min(buffer.duration,durationSeconds))}
  else voiceSignal(context,midi,onset,durationSeconds,manifest,gain)
  return { onsetContextTime: onset, onsetPerformanceMs: contextTimeToPerformanceMs(onset,stamp), endContextTime: onset + durationSeconds }
}

export function scheduleShepardMask(startChromaticStep: number, durationMs: number): number {
  const context = getAudioContext(); const segmentMs = AP_CONFIG.mask.stepMs; const count = Math.max(1, Math.floor(durationMs / segmentMs)); const segmentSeconds = segmentMs / 1000; const start = context.currentTime + 0.04
  for (let segment=0;segment<count;segment+=1) {
    const onset = start + segment * segmentSeconds; const step = (startChromaticStep - segment) % THEORY_CONFIG.pitchClasses
    for (let partial=0;partial<AP_CONFIG.mask.partialCount;partial+=1) {
      const frequency = AP_CONFIG.mask.baseFrequencyHz * 2 ** (partial + step / THEORY_CONFIG.pitchClasses)
      const logDistance = Math.log2(frequency / AP_CONFIG.mask.centerFrequencyHz); const amplitude = Math.exp(-(logDistance ** 2)/(2 * AP_CONFIG.mask.sigmaOctaves ** 2))
      const oscillator = context.createOscillator(); const gain = context.createGain(); oscillator.type = 'sine'; oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(AUDIO_CONFIG.minimumGain,onset); gain.gain.linearRampToValueAtTime(Math.max(AUDIO_CONFIG.minimumGain,amplitude*AUDIO_CONFIG.maskAmplitude),onset+AUDIO_CONFIG.maskFadeSeconds); gain.gain.setValueAtTime(Math.max(AUDIO_CONFIG.minimumGain,amplitude*AUDIO_CONFIG.maskAmplitude),onset+segmentSeconds*AUDIO_CONFIG.maskSustainFraction); gain.gain.linearRampToValueAtTime(AUDIO_CONFIG.minimumGain,onset+segmentSeconds)
      oscillator.connect(gain); gain.connect(context.destination); oscillator.start(onset); oscillator.stop(onset+segmentSeconds+AUDIO_CONFIG.maskTailSeconds)
    }
  }
  return start + count*segmentSeconds
}
export function playLabelledReference(midi: number, timbreId: string, durationMs?: number, sampleId?:string): ScheduledNote { return scheduleNote(midi,timbreId,durationMs,AUDIO_CONFIG.voiceGainLevel,undefined,sampleId) }
export async function latencyWarning(): Promise<boolean> { await unlockAudio(); const context = getAudioContext(); return (context.outputLatency ?? 0) * 1000 > AP_CONFIG.latencyWarningMs }
