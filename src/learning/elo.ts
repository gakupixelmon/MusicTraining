import { LEARNING_CONFIG } from '../../config/learning'
import type { KcMasteryRecord, ItemRecord } from '../db/database'

export interface EloUpdate { thetaByKc:Record<string,number>; difficulty:number; predicted:number; gain:number }
export function eloProbability(theta:number,difficulty:number):number {return 1/(1+Math.exp(-(theta-difficulty)))}
export function updateElo(item:Pick<ItemRecord,'kcIds'|'eloDifficulty'>,mastery:Record<string,KcMasteryRecord>,score:number):EloUpdate {
  if(!item.kcIds.length)throw new Error('Elo項目にはKCが必要です')
  const theta=item.kcIds.reduce((sum,id)=>sum+(mastery[id]?.theta??0),0)/item.kcIds.length
  const predicted=eloProbability(theta,item.eloDifficulty)
  const count=Math.max(...item.kcIds.map((id)=>mastery[id]?.updateCount??0))
  const gain=LEARNING_CONFIG.elo.baseK/(1+LEARNING_CONFIG.elo.decay*count);const error=Math.max(0,Math.min(1,score))-predicted
  const thetaByKc=Object.fromEntries(item.kcIds.map((id)=>[id,(mastery[id]?.theta??0)+gain*error]))
  return {thetaByKc,difficulty:item.eloDifficulty-gain*error,predicted,gain}
}
export function selectPracticeItem<T extends Pick<ItemRecord,'kcIds'|'eloDifficulty'>>(items:T[],thetaByKc:Record<string,number>):T|undefined {
  const {min,max}=LEARNING_CONFIG.elo.preferredProbability
  return items.map((item)=>{const theta=item.kcIds.reduce((sum,id)=>sum+(thetaByKc[id]??0),0)/(item.kcIds.length||1);const probability=eloProbability(theta,item.eloDifficulty);return {item,probability,distance:probability<min?min-probability:probability>max?probability-max:0}}).sort((a,b)=>a.distance-b.distance)[0]?.item
}
export function kcMastered(theta:number,medianDifficulty:number,checkpointScore:number):boolean {
  return eloProbability(theta,medianDifficulty)>=LEARNING_CONFIG.elo.masteryProbability&&checkpointScore>=LEARNING_CONFIG.elo.checkpointScore
}
