export const AWM_CONFIG = {
  trialCount: 8,
  sequenceLengths: [3, 4, 5, 6],
  sequenceStartMidi: 60,
  sequenceScaleSemitones: [0, 2, 4, 5, 7, 9, 11],
  noteDurationMs: 230,
  gapMs: 100,
  pairGapMs: 450,
  startAheadSeconds: 0.15,
  differentNoteOffsetSemitones: 2,
  highAptitudeAccuracy: 0.7,
  timbreId: 'piano',
} as const
