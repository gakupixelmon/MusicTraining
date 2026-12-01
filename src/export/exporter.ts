import { db } from '../db/database'
import { APP_CONFIG } from '../../config/runtime'

export interface ExportPayload { exportedAt:string;schemaVersion:string;profile:unknown;apStates:unknown[];apTrials:unknown[];apSessions:unknown[];assessments:unknown[];voiceProfiles:unknown[];singTrials:unknown[];skillNodes:unknown[];items:unknown[];mastery:unknown[];fadingProgress:unknown[];cards:unknown[];reviews:unknown[];attempts:unknown[];compositions:unknown[];tutorLogs:unknown[];voiceSamples?:unknown[] }
export async function exportAll(includeVoice=false):Promise<ExportPayload>{
  const [profile,apStates,apTrials,apSessions,assessments,voiceProfiles,singTrials,skillNodes,items,mastery,fadingProgress,cards,reviews,attempts,compositions,tutorLogs,voiceSamples]=await Promise.all([db.profiles.toArray(),db.apStates.toArray(),db.apTrials.toArray(),db.apSessions.toArray(),db.assessments.toArray(),db.voiceProfiles.toArray(),db.singTrials.toArray(),db.skillNodes.toArray(),db.items.toArray(),db.mastery.toArray(),db.fadingProgress.toArray(),db.cards.toArray(),db.reviews.toArray(),db.attempts.toArray(),db.compositions.toArray(),db.tutorLogs.toArray(),includeVoice?db.voiceSamples.toArray():Promise.resolve([])])
  const payload:ExportPayload={exportedAt:new Date().toISOString(),schemaVersion:APP_CONFIG.appVersion,profile:profile.map(({id,...record})=>({...record,id:'local-profile'})),apStates,apTrials,apSessions,assessments,voiceProfiles,singTrials,skillNodes,items,mastery,fadingProgress,cards,reviews,attempts,compositions,tutorLogs}
  if(includeVoice)payload.voiceSamples=voiceSamples
  return payload
}
export function asCsv(payload:ExportPayload):string{
  const tables=Object.entries(payload).filter(([,value])=>Array.isArray(value)) as [string,unknown[]][];const header=['table','id','timestamp','data'];const rows=[header,...tables.flatMap(([table,records])=>records.map((value)=>{const record=value as Record<string,unknown>;const stamp=record.ts??record.updatedAt??record.createdAt??record.measuredAt??'';return [table,String(record.id??record.kcId??''),String(stamp),JSON.stringify(record)]}))]
  return rows.map((row)=>row.map((cell)=>`"${String(cell).replaceAll('"','""')}"`).join(',')).join('\r\n')
}
export function downloadFile(filename:string,content:BlobPart,type:string){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=filename;link.click();URL.revokeObjectURL(url)}
export async function downloadExports(){const data=await exportAll(false);downloadFile(`${APP_CONFIG.exportFilename}.json`,JSON.stringify(data,null,2),'application/json');downloadFile(`${APP_CONFIG.exportFilename}.csv`,asCsv(data),'text/csv;charset=utf-8')}
