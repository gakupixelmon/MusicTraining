export const EXPECTATION_CONFIG = {
  maximumOrder: 3,
  interpolationWeights: { unigram: 0.15, bigram: 0.3, trigram: 0.55 },
  additiveSmoothing: 0.01,
  minimumProbability: 0.000001,
} as const
