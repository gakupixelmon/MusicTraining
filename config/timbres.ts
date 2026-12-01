export type TimbreSource = 'synth' | 'sample' | 'userVoice'
export interface TimbreManifest { id: string; label: string; family: string; tier: number; minMidi: number; maxMidi: number; use: 'training'|'assessment'; source: TimbreSource; license: string; waveform: OscillatorType; harmonics?: number[]; formants?:{frequencies:number[];gains:number[]} }
export const TIMBRES: TimbreManifest[] = [
  { id:'piano', label:'ピアノ', family:'打鍵・減衰音', tier:1, minMidi:48, maxMidi:83, use:'training', source:'synth', license:'Web Audio synthesis' , waveform:'triangle', harmonics:[1,0.34,0.14,0.07] },
  { id:'marimba', label:'マリンバ', family:'打鍵・減衰音', tier:2, minMidi:48, maxMidi:83, use:'training', source:'synth', license:'Web Audio synthesis', waveform:'sine', harmonics:[1,0.45,0.22,0.08] },
  { id:'electricPiano', label:'エレクトリックピアノ', family:'打鍵・減衰音', tier:2, minMidi:48, maxMidi:83, use:'training', source:'synth', license:'Web Audio synthesis', waveform:'sine', harmonics:[1,0.18,0.12,0.04] },
  { id:'violin', label:'ヴァイオリン', family:'持続音', tier:3, minMidi:55, maxMidi:83, use:'training', source:'synth', license:'Web Audio synthesis', waveform:'sawtooth', harmonics:[1,0.4,0.22,0.1] },
  { id:'flute', label:'フルート', family:'持続音', tier:3, minMidi:60, maxMidi:83, use:'training', source:'synth', license:'Web Audio synthesis', waveform:'sine', harmonics:[1,0.12,0.04] },
  { id:'cello', label:'チェロ', family:'持続音', tier:4, minMidi:48, maxMidi:76, use:'training', source:'synth', license:'Web Audio synthesis', waveform:'sawtooth', harmonics:[1,0.24,0.12,0.08] },
  { id:'clarinet', label:'クラリネット', family:'持続音', tier:4, minMidi:50, maxMidi:83, use:'training', source:'synth', license:'Web Audio synthesis', waveform:'square', harmonics:[1,0.26,0.08] },
  { id:'voiceA', label:'合成音声 A', family:'声', tier:5, minMidi:57, maxMidi:79, use:'training', source:'synth', license:'Web Audio formant synthesis', waveform:'sawtooth', formants:{frequencies:[800,1200,2500],gains:[1,0.72,0.48]} },
  { id:'selfVoice', label:'自声', family:'声', tier:5, minMidi:57, maxMidi:79, use:'training', source:'userVoice', license:'本人録音・端末内保存', waveform:'sine' },
  { id:'guitar', label:'ギター', family:'撥弦・減衰音', tier:0, minMidi:48, maxMidi:83, use:'assessment', source:'synth', license:'Web Audio synthesis', waveform:'triangle', harmonics:[1,0.25,0.11] },
  { id:'sine', label:'正弦波', family:'合成音', tier:0, minMidi:48, maxMidi:83, use:'assessment', source:'synth', license:'Web Audio synthesis', waveform:'sine' },
  { id:'voiceB', label:'合成音声 B', family:'声', tier:0, minMidi:48, maxMidi:69, use:'assessment', source:'synth', license:'Web Audio formant synthesis', waveform:'sawtooth', formants:{frequencies:[500,850,2400],gains:[1,0.72,0.48]} },
]
export const TIMBRE_LADDER = [['piano'],['marimba','electricPiano'],['violin','flute'],['cello','clarinet'],['voiceA','selfVoice']] as const
