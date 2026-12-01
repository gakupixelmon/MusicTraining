export const AP_CONFIG = {
  referencePitchHz: 440,
  trainingMidi: { min: 48, max: 83 },
  initialPitchClasses: [0, 4, 8],
  blockTrialsPerPitchClass: 4,
  maximumWeightedRepeats: 1.5,
  mixedNewTimbreWeight: 1.5,
  initialLabeledOctaves: [48, 60, 72],
  pitchDurationMs: 800,
  interTrialSilenceMs: { min: 300, max: 700 },
  maskDurationMs: { min: 1500, max: 2500 },
  mask: { baseFrequencyHz: 32.70, partialCount: 8, centerFrequencyHz: 261.63, sigmaOctaves: 1.5, stepMs: 125 },
  response: [
    { maxPitchClasses: 6, windowMs: 3500, targetMedianRtMs: 2800 },
    { maxPitchClasses: 9, windowMs: 3000, targetMedianRtMs: 2400 },
    { maxPitchClasses: 12, windowMs: 2500, targetMedianRtMs: 2000 },
  ],
  progression: { introOctaves: 3, introMaxTimbres: 2, fbTrials: 60, fbAccuracy: 0.9, perNoteAccuracy: 0.8, nfbTrials: 48, timbreBlockTrials: 20, timbreRecentTrials: 40, timbreAccuracy: 0.8, timbreGap: 0.1, mixedFallbackAccuracy: 0.7, timbreStepEvery: { standard: 2, high: 1 } },
  assessment: { octaves: [48, 60, 72], responseWindowMs: 2500, minPitchDistance: 13, pianoTimbre: 'piano', guitarTimbre: 'guitar' },
  latencyWarningMs: 100,
  colorCue: true,
  selfVoiceTimbre: false,
  monochromeBlockRate: { upToSix: 0, upToNine: 0.25, allTwelve: 0.5 },
  starterSessionTrials: 12,
  maxTakesPerNote: 3,
  simulationMaxTransitions: 500,
} as const

export const THEORY_CONFIG = { pitchClasses: 12, midiA4: 69, a4Hz: 440, centsPerOctave: 1200, defaultA4: 440 } as const
