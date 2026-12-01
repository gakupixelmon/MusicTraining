import graph from '../../content/skill-graph.json'
import type { SkillNodeRecord, KcMasteryRecord } from '../db/database'
import { LEARNING_CONFIG } from '../../config/learning'

export interface SkillGraph { nodes:SkillNodeRecord[]; kcs:{id:string;nodeId:string;description:string;styles:string[]}[] }
export const SKILL_GRAPH=graph as SkillGraph
export function validateSkillGraph(input:SkillGraph):string[] {
  const errors:string[]=[];const ids=new Set(input.nodes.map((node)=>node.id));const visiting=new Set<string>();const visited=new Set<string>();const byId=new Map(input.nodes.map((node)=>[node.id,node]))
  for(const node of input.nodes)for(const prerequisite of node.prerequisites)if(!ids.has(prerequisite))errors.push(`${node.id}: missing prerequisite ${prerequisite}`)
  const visit=(id:string)=>{if(visiting.has(id)){errors.push(`cycle at ${id}`);return}if(visited.has(id))return;visiting.add(id);byId.get(id)?.prerequisites.forEach(visit);visiting.delete(id);visited.add(id)}
  input.nodes.forEach((node)=>visit(node.id));return [...new Set(errors)]
}
export function unlockedNodes(nodes:SkillNodeRecord[],mastery:KcMasteryRecord[]):SkillNodeRecord[] {
  const masteredKcs=new Set(mastery.filter((entry)=>entry.checkpointPassed).map((entry)=>entry.kcId));const masteredNodes=new Set(nodes.filter((node)=>node.kcIds.every((kcId)=>masteredKcs.has(kcId))).map((node)=>node.id))
  return nodes.filter((node)=>!masteredNodes.has(node.id)&&node.prerequisites.every((id)=>masteredNodes.has(id)))
}
export type FadingStage='worked'|'completion25'|'completion50'|'completion75'|'constraint'
const stages:FadingStage[]=['worked','completion25','completion50','completion75','constraint']
export function advanceFading(stage:FadingStage,score:number,consecutiveLow:number):{stage:FadingStage;lowCount:number} {
  const index=stages.indexOf(stage);if(score>=LEARNING_CONFIG.fading.advanceScore)return {stage:stages[Math.min(stages.length-1,index+1)],lowCount:0}
  if(score<LEARNING_CONFIG.fading.regressScore){const lowCount=consecutiveLow+1;return lowCount>=LEARNING_CONFIG.fading.regressConsecutive?{stage:stages[Math.max(0,index-1)],lowCount:0}:{stage,lowCount}}
  return {stage,lowCount:0}
}
