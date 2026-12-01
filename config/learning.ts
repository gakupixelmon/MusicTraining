export const LEARNING_CONFIG = {
  dailyMinutes: 30,
  reviewCapMinutes: 10,
  earMinutes: { min: 5, max: 8 },
  fading: { advanceScore: 0.8, regressScore: 0.6, regressConsecutive: 2, completionBlanks: [0.25, 0.5, 0.75] },
  fsrs: { desiredRetention: 0.9, enableFuzz: true, version: 6 },
  srsScoreThresholds: { again:0.6, good:0.8, easy:0.95 },
  reviewRatingScores:{ again:0.4, hard:0.7, good:0.9, easy:1 },
  elo: { baseK: 0.8, decay: 0.05, preferredProbability: { min: 0.8, max: 0.85 }, masteryProbability: 0.85, checkpointScore: 0.8 },
  tutor: { maxExampleBars: 1, maxExampleNotes: 16, maxTargetBars: 4, overrelianceGap: 0.2, l4RequiresResubmission: true },
} as const
