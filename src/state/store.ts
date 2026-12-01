import { create } from 'zustand'
import type { ApState, ApTrial, VoiceSample } from '../domain/types'
import { db, PROFILE_ID, type ProfileRecord } from '../db/database'
import { createInitialApState } from '../ap/trialGenerator'
import { DEFAULT_KEYBOARD_MAP } from '../../config/colors'
import { AP_CONFIG } from '../../config/ap'

export type AppPage='home'|'ap'|'voice'|'learn'|'compose'|'insights'|'settings'
interface AppState {
  page:AppPage; profile?:ProfileRecord; apState?:ApState; recentTrials:ApTrial[]; voiceSamples:VoiceSample[]; audioReady:boolean; initialized:boolean
  setPage:(page:AppPage)=>void; initialize:()=>Promise<void>; updateProfile:(patch:Partial<ProfileRecord>)=>Promise<void>; setApState:(state:ApState)=>Promise<void>; setAudioReady:(value:boolean)=>void; refreshVoiceSamples:()=>Promise<void>
}
export const useAppStore=create<AppState>((set,get)=>({
  page:'home',recentTrials:[],voiceSamples:[],audioReady:false,initialized:false,
  setPage:(page)=>set({page}),
  initialize:async()=>{
    if(get().initialized)return
    const profile=await db.profiles.get(PROFILE_ID)??{id:PROFILE_ID,settings:{a4Hz:AP_CONFIG.referencePitchHz,notation:'fixed-do',colorPalette:'synesthete',apColorCue:true,keyboardMap:[...DEFAULT_KEYBOARD_MAP],childMode:false},onboarding:{experienceYears:null,startAge:null,mainInstrument:'',colorAssociation:null,aptitudeGroup:'standard'},researchConsent:false,voiceRecordingConsent:false}
    await db.profiles.put(profile)
    const apState=await db.apStates.get('ap-state')??createInitialApState('standard');await db.apStates.put(apState)
    const recentTrials=await db.apTrials.orderBy('ts').reverse().limit(300).toArray();const voiceSamples=await db.voiceSamples.filter((sample)=>sample.verified).toArray()
    set({profile,apState,recentTrials:recentTrials.reverse(),voiceSamples,initialized:true})
  },
  updateProfile:async(patch)=>{const current=get().profile;if(!current)return;const updated={...current,...patch};await db.profiles.put(updated);set({profile:updated})},
  setApState:async(apState)=>{await db.apStates.put(apState);set({apState})},
  setAudioReady:(audioReady)=>set({audioReady}),
  refreshVoiceSamples:async()=>set({voiceSamples:await db.voiceSamples.filter((sample)=>sample.verified).toArray()}),
}))
