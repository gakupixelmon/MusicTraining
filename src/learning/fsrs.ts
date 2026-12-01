import { createEmptyCard, fsrs, generatorParameters, Rating } from 'ts-fsrs'
import type { Card, Grade } from 'ts-fsrs'
import { LEARNING_CONFIG } from '../../config/learning'
export { Rating }

export const fsrsScheduler=fsrs(generatorParameters({request_retention:LEARNING_CONFIG.fsrs.desiredRetention,enable_fuzz:LEARNING_CONFIG.fsrs.enableFuzz}))
export function newFsrsCard(now=new Date()):Card{return createEmptyCard(now)}
export function scheduleCard(card:Card,rating:Grade,now=new Date()) {
  const options=fsrsScheduler.repeat(card,now);return options[rating]
}
export function scoreToRating(score:number):Rating {
  if(score<LEARNING_CONFIG.srsScoreThresholds.again)return Rating.Again
  if(score<LEARNING_CONFIG.srsScoreThresholds.good)return Rating.Hard
  if(score<LEARNING_CONFIG.srsScoreThresholds.easy)return Rating.Good
  return Rating.Easy
}
