import { THEORY_CONFIG } from '../../config/ap'

export function midiToFrequency(midi: number, a4Hz:number = THEORY_CONFIG.a4Hz): number { return a4Hz * 2 ** ((midi - THEORY_CONFIG.midiA4) / THEORY_CONFIG.pitchClasses) }
export function centsDeviation(frequency: number, targetFrequency: number): number { return THEORY_CONFIG.centsPerOctave * Math.log2(frequency / targetFrequency) }
export function positiveModulo(value: number, modulus: number): number { return ((value % modulus) + modulus) % modulus }
export function circularPitchClassError(correct: number, answer: number): number { const delta = positiveModulo(answer - correct, THEORY_CONFIG.pitchClasses); return Math.min(delta, THEORY_CONFIG.pitchClasses - delta) }
export function octaveEquivalentCents(frequency: number, targetMidi: number, a4Hz:number = THEORY_CONFIG.a4Hz): { cents: number; octaveOffset: number } {
  const measuredMidi = THEORY_CONFIG.midiA4 + THEORY_CONFIG.pitchClasses * Math.log2(frequency / a4Hz)
  const octaveOffset = Math.round((measuredMidi - targetMidi) / THEORY_CONFIG.pitchClasses)
  const semitoneError = positiveModulo(measuredMidi - targetMidi + THEORY_CONFIG.pitchClasses / 2, THEORY_CONFIG.pitchClasses) - THEORY_CONFIG.pitchClasses / 2
  return { cents: semitoneError * 100, octaveOffset }
}
export function median(values: number[]): number { if (!values.length) return Number.NaN; const sorted = [...values].sort((a,b)=>a-b); const middle = Math.floor(sorted.length/2); return sorted.length % 2 ? sorted[middle] : (sorted[middle-1]+sorted[middle])/2 }
