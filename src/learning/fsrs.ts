import { createEmptyCard, fsrs, generatorParameters, Rating } from 'ts-fsrs'
import { LEARNING_CONFIG } from '../../config/learning'
export { Rating }

export const fsrsScheduler=fsrs(generatorParameters({request_retention:LEARNING_CONFIG.fsrs.desiredRetention,enable_fuzz:LEARNING_CONFIG.fsrs.enableFuzz}))
export function newFsrsCard(now=new Date()){return createEmptyCard(now)}
export function scheduleCard(card:ReturnType<typeof createEmptyCard>,rating:Rating,now=new Date()) {
  const options=fsrsScheduler.repeat(card,now);return options[rating]
}
export function scoreToRating(score:number):Rating {
  if(score<LEARNING_CONFIG.srsScoreThresholds.again)return Rating.Again
  if(score<LEARNING_CONFIG.srsScoreThresholds.good)return Rating.Hard
  if(score<LEARNING_CONFIG.srsScoreThresholds.easy)return Rating.Good
  return Rating.Easy
}
