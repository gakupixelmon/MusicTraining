import { lazy, Suspense, useEffect, useState } from 'react'
import { AP_CONFIG } from '../config/ap'
import { AWM_CONFIG } from '../config/awm'
import { createInitialApState } from './ap/trialGenerator'
import { COLOR_PALETTES, DEFAULT_KEYBOARD_MAP, PITCH_NAMES } from '../config/colors'
import { ONBOARDING_CONFIG } from '../config/onboarding'
import { APP_CONFIG } from '../config/runtime'
import { db } from './db/database'
import { apProgress } from './ap/progression'
import { useAppStore, type AppPage } from './state/store'
import { downloadExports } from './export/exporter'
import { getAudioContext, latencyWarning, scheduleNote, setReferencePitchHz, unlockAudio } from './audio/audioEngine'
import { configHash } from './lib/configHash'
import type { ApTrial } from './domain/types'

const ApTrainer=lazy(()=>import('./features/ap/ApTrainer').then((module)=>({default:module.ApTrainer})))
const VoiceStudio=lazy(()=>import('./features/voice/VoiceStudio').then((module)=>({default:module.VoiceStudio})))
const LearningHome=lazy(()=>import('./features/learn/LearningHome').then((module)=>({default:module.LearningHome})))
const ComposerStudio=lazy(()=>import('./features/compose/ComposerStudio').then((module)=>({default:module.ComposerStudio})))

const navItems:[AppPage,string,string][]=[['home','ホーム','⌂'],['learn','作曲を学ぶ','◌'],['compose','作曲する','♫'],['ap','絶対音感','◎'],['voice','声で練習','◖'],['insights','学習の記録','↗']]
function PageHeading({page}:{page:AppPage}){const title=navItems.find(([id])=>id===page)?.[1]??' oto';return <header className="topbar"><div className="breadcrumb"><span>oto</span><i>/</i><strong>{title}</strong></div><div className="top-actions"><span className="offline-dot"/><span>この端末に保存</span><button className="avatar" aria-label="設定を開く">S</button></div></header>}

function Onboarding({onComplete}:{onComplete:()=>void}){
  const {profile,updateProfile,setApState}=useAppStore()
  const [experience,setExperience]=useState('')
  const [startAge,setStartAge]=useState('')
  const [instrument,setInstrument]=useState('')
  const [colored,setColored]=useState('')
  const [awmIndex,setAwmIndex]=useState(0)
  const [awmCorrect,setAwmCorrect]=useState(0)
  const [awmTrial,setAwmTrial]=useState<{same:boolean;answered:boolean}>()
  const [awmCanAnswer,setAwmCanAnswer]=useState(false)
  const [awmRunning,setAwmRunning]=useState(false)
  const [awmScore,setAwmScore]=useState<number>()
  const [awmError,setAwmError]=useState('')
  const startAwm=async(index=0,correctSoFar=0)=>{
    await unlockAudio()
    setAwmError('')
    const segment=Math.max(1,Math.floor(AWM_CONFIG.trialCount/AWM_CONFIG.sequenceLengths.length))
    const length=AWM_CONFIG.sequenceLengths[Math.min(AWM_CONFIG.sequenceLengths.length-1,Math.floor(index/segment))]
    const first=Array.from({length},()=>AWM_CONFIG.sequenceStartMidi+AWM_CONFIG.sequenceScaleSemitones[Math.floor(Math.random()*AWM_CONFIG.sequenceScaleSemitones.length)])
    const same=index%2===0
    const second=[...first]
    if(!same){const alteredIndex=1+Math.floor(Math.random()*Math.max(1,length-1));const direction=Math.random()<0.5?-1:1;second[alteredIndex]+=direction*AWM_CONFIG.differentNoteOffsetSemitones}
    const context=getAudioContext()
    const onset=context.currentTime+AWM_CONFIG.startAheadSeconds
    const slot=(AWM_CONFIG.noteDurationMs+AWM_CONFIG.gapMs)/1000
    first.forEach((midi,noteIndex)=>scheduleNote(midi,AWM_CONFIG.timbreId,AWM_CONFIG.noteDurationMs,undefined,onset+noteIndex*slot))
    const secondOnset=onset+first.length*slot+AWM_CONFIG.pairGapMs/1000
    second.forEach((midi,noteIndex)=>scheduleNote(midi,AWM_CONFIG.timbreId,AWM_CONFIG.noteDurationMs,undefined,secondOnset+noteIndex*slot))
    setAwmIndex(index)
    setAwmCorrect(correctSoFar)
    setAwmTrial({same,answered:false})
    setAwmRunning(true)
    setAwmCanAnswer(false)
    const readyMs=(secondOnset+second.length*slot-context.currentTime)*1000
    window.setTimeout(()=>setAwmCanAnswer(true),Math.max(0,readyMs))
  }
  const answerAwm=(answer:number)=>{
    if(!awmTrial||awmTrial.answered||!awmCanAnswer)return
    const correct=answer===(awmTrial.same?0:1)
    const totalCorrect=awmCorrect+(correct?1:0)
    setAwmCorrect(totalCorrect)
    setAwmTrial({...awmTrial,answered:true})
    setAwmCanAnswer(false)
    if(awmIndex+1===AWM_CONFIG.trialCount){setAwmScore(totalCorrect/AWM_CONFIG.trialCount);setAwmRunning(false)}
  }
  const finish=async()=>{
    if(!profile)return
    const aptitudeGroup=awmScore!==undefined&&awmScore>AWM_CONFIG.highAptitudeAccuracy?'high':'standard'
    await updateProfile({onboarding:{...profile.onboarding,experienceYears:experience===''?null:Number(experience),startAge:startAge===''?null:Number(startAge),mainInstrument:instrument,colorAssociation:colored===''?null:colored==='yes',awmScore:awmScore??null,aptitudeGroup,completed:true},settings:{...profile.settings,colorPalette:profile.settings.colorPalette??'synesthete'}})
    await setApState(createInitialApState(aptitudeGroup))
    onComplete()
  }
  const labelForAwm=awmIndex+1
  return <div className="onboarding-screen"><div className="onboard-brand">oto<span>♫</span></div><div className="onboard-card"><div className="onboard-left"><div className="eyebrow">音楽の学びを、あなたのペースで。</div><h1>聴いて、考えて、<br/><em>つくる。</em></h1><p>聴音から作曲まで。覚えるだけではなく、自分の音楽をつくる力を育てます。</p><div className="onboard-art"><div className="orbit one"/><div className="orbit two"/><div className="orbit three"/><div className="art-note">♪</div><span className="art-dot dot-a"/><span className="art-dot dot-b"/><span className="art-dot dot-c"/></div></div><div className="onboard-form"><div className="eyebrow">はじめの設定</div><h2>あなたのことを教えてください</h2><p>回答はこの端末に保存され、学び方の初期設定に使います。すべて任意です。</p><label>音楽経験<select value={experience} onChange={(event)=>setExperience(event.target.value)}><option value="">選択しない</option><option value="0">これから学ぶ</option><option value="1">1年未満</option><option value="3">1〜3年</option><option value="5">4〜6年</option><option value="10">7年以上</option></select></label><label>音楽を始めた年齢<input type="number" min={ONBOARDING_CONFIG.startAgeMinimum} max={ONBOARDING_CONFIG.startAgeMaximum} value={startAge} onChange={(event)=>setStartAge(event.target.value)} placeholder="任意"/></label><label>主な楽器<input value={instrument} onChange={(event)=>setInstrument(event.target.value)} placeholder="例：ピアノ、ギター"/></label><label>音や音名に色を感じますか？<select value={colored} onChange={(event)=>setColored(event.target.value)}><option value="">回答しない</option><option value="yes">感じる</option><option value="no">感じない</option></select></label><section className="awm-check"><strong>聴覚ワーキングメモリ測定 · 任意</strong><p>{awmScore===undefined?'音列を聞き比べる8問のミニ課題です。未実施なら標準カリキュラムで始めます。':`結果 ${Math.round(awmScore*100)}% · ${awmScore>AWM_CONFIG.highAptitudeAccuracy?'音色を混ぜる初期設定':'標準の初期設定'}`}</p>{!awmRunning&&!awmTrial&&<button className="text-button" onClick={()=>void startAwm().catch(()=>setAwmError('音声を再生できません。操作後にもう一度お試しください。'))}>音列テストを始める <span>▶</span></button>}{awmRunning&&awmTrial&&<><span className="awm-progress">{labelForAwm} / {AWM_CONFIG.trialCount}</span><p>2つの音列は同じですか？</p><div className="awm-actions"><button disabled={!awmCanAnswer||awmTrial.answered} onClick={()=>answerAwm(0)}>同じ</button><button disabled={!awmCanAnswer||awmTrial.answered} onClick={()=>answerAwm(1)}>違う</button></div>{awmTrial.answered&&<button className="text-button" onClick={()=>void startAwm(awmIndex+1,awmCorrect).catch(()=>setAwmError('音声を再生できません。もう一度お試しください。'))}>次の音列 <span>→</span></button>}</>}{awmScore!==undefined&&<button className="text-button" onClick={()=>{setAwmScore(undefined);setAwmTrial(undefined);setAwmCorrect(0);setAwmIndex(0)}}>測定をやり直す</button>}{awmError&&<small className="error-text">{awmError}</small>}</section><div className="expectation-copy"><strong>学習の目安</strong><p>成人の研究では訓練で多くの人が向上しましたが、全12音で高精度に達したのは一部の人です（例：43名中6名）。習得した音の数と精度の伸びを進捗として表示します。</p></div><button className="primary-button" onClick={()=>void finish()}>学びを始める <span>→</span></button><small>ヘッドホンを使い、音量は快適な範囲に調整してください。</small></div></div><div className="onboard-foot">オフラインでも学習できます <span>·</span> いつでも記録を書き出せます</div></div>
}

function HomePage({setPage}:{setPage:(page:AppPage)=>void}){
  const {recentTrials,apState}=useAppStore();const [todayNote,setTodayNote]=useState('');const progress=apProgress(recentTrials)
  const hour=new Date().getHours();const greeting=hour<11?'おはようございます':hour<17?'こんにちは':'こんばんは'
  return <div className="home-page"><section className="welcome-row"><div><div className="eyebrow">{new Date().toLocaleDateString('ja-JP',{month:'long',day:'numeric',weekday:'long'})}</div><h1>{greeting}、今日もひとつ音を。</h1><p>聴いて、つくる。自分のペースで進めましょう。</p></div><button className="primary-button" onClick={()=>setPage('learn')}>今日の学習を始める <span>→</span></button></section><div className="home-grid"><section className="panel daily-card"><div className="side-title"><div><div className="eyebrow">今日のプラン</div><h2>短い練習を、毎日の習慣に。</h2></div><span className="duration-chip">{APP_CONFIG.dailyPlanMinutes} MIN</span></div><div className="home-plan-list"><div><span className="plan-index">01</span><div><strong>期限の来た復習</strong><small>記憶を呼び戻して、定着させる</small></div><span>◷</span></div><div><span className="plan-index">02</span><div><strong>聴音と作曲</strong><small>聴いたことを、自分の音にする</small></div><span>♫</span></div><div><span className="plan-index">03</span><div><strong>今日のふりかえり</strong><small>できるようになったことを言葉にする</small></div><span>↗</span></div></div><button className="text-button" onClick={()=>setPage('learn')}>学習プランを開く <span>→</span></button></section><section className="panel ap-dashboard-card"><div className="ap-dashboard-top"><div><div className="eyebrow">任意 · 絶対音感トレーニング</div><h2>{apState?.activeSet.length??3}<small> / 12 音</small></h2><p>{apState?.stage==='MAINT'?'12音の維持トレーニング中':`${apState?.stage??'INTRO'} · 今日の練習 ${progress.count} 試行`}</p></div><div className="mini-chroma">{Array.from({length:12},(_,pc)=><i className={apState?.activeSet.includes(pc as never)?'on':''} key={pc}/>)}</div></div><div className="accuracy-track"><i style={{width:`${Math.round(progress.accuracy*100)}%`}}/></div><div className="ap-dashboard-footer"><span>累計の正答率 <strong>{Math.round(progress.accuracy*100)}%</strong></span><button className="secondary-button" onClick={()=>setPage('ap')}>続ける <span>→</span></button></div></section><section className="panel skill-callout"><div className="skill-illustration"><span>♪</span><i>♫</i><b>♩</b></div><div><div className="eyebrow">今日のスキル</div><h3>旋律のかたちをつくる</h3><p>短い動機をくり返して、少しだけ変化させる。作曲の入口を試してみましょう。</p><button className="text-button" onClick={()=>setPage('compose')}>スケッチをつくる <span>→</span></button></div></section><section className="panel quick-grid"><button onClick={()=>setPage('voice')}><span className="quick-icon">◖</span><strong>声で練習</strong><small>自声録音とピッチマッチ</small><span className="quick-arrow">↗</span></button><button onClick={()=>setPage('insights')}><span className="quick-icon">⌁</span><strong>学習の記録</strong><small>ここまでの進歩を確認</small><span className="quick-arrow">↗</span></button></section><section className="panel reflection-home"><div className="eyebrow">今日のふりかえり</div><h3>今日できるようになったこと</h3><div className="reflection-input"><input value={todayNote} onChange={(event)=>setTodayNote(event.target.value)} placeholder="気づいたことを一文だけ残す"/><button className="icon-button" onClick={async()=>{if(todayNote){const now=new Date().toISOString();const hash=await configHash();await db.attempts.put({id:crypto.randomUUID(),itemId:'daily-reflection',ts:now,score:1,durationMs:0,hintLevelMax:0,aiUsed:false,configHash:hash,appVersion:APP_CONFIG.appVersion,submission:{note:todayNote}})}setTodayNote('')}}>記録 <span>→</span></button></div></section></div><div className="home-bottom-note"><span>♪</span><p>できるようになったことに、ひとつずつ気づく。</p><small>OTO · COMPOSITION LEARNING</small></div></div>
}

function SettingsPage(){
  const {profile,updateProfile}=useAppStore()
  const [status,setStatus]=useState('')
  if(!profile)return null
  const settings=profile.settings
  const setSetting=async(key:string,value:unknown)=>updateProfile({settings:{...settings,[key]:value}})
  const customColors=Array.isArray(settings.customColors)&&settings.customColors.length===PITCH_NAMES.length&&settings.customColors.every((value)=>typeof value==='string')?[...settings.customColors as string[]]:[...COLOR_PALETTES.synesthete]
  const keyboardMap=Array.isArray(settings.keyboardMap)?[...settings.keyboardMap as string[]]:[...DEFAULT_KEYBOARD_MAP]
  const palette=settings.colorPalette==='cvdSafe'?COLOR_PALETTES.cvdSafe:settings.colorPalette==='custom'?customColors:COLOR_PALETTES.synesthete
  return <div className="settings-page"><div className="page-intro"><div className="eyebrow">設定とプライバシー</div><h2>自分の学び方を整える。</h2><p>音の提示、表示、データを調整します。音源や録音は端末内で扱います。</p></div><div className="settings-grid">
    <section className="panel settings-card"><div className="eyebrow">音と表記</div><label>基準ピッチ A4<input type="number" min={ONBOARDING_CONFIG.a4HzMinimum} max={ONBOARDING_CONFIG.a4HzMaximum} value={Number(settings.a4Hz??AP_CONFIG.referencePitchHz)} onChange={(event)=>void setSetting('a4Hz',Number(event.target.value))}/></label><label>音名表記<select value={String(settings.notation??'fixed-do')} onChange={(event)=>void setSetting('notation',event.target.value)}><option value="fixed-do">固定ド（ドレミ）</option><option value="english">英音名（C D E）</option><option value="haniho">日本音名（ハニホ）</option></select></label><label>色パレット<select value={String(settings.colorPalette??'synesthete')} onChange={(event)=>void setSetting('colorPalette',event.target.value)}><option value="synesthete">虹状パレット</option><option value="cvdSafe">色覚に配慮した配色</option><option value="custom">カスタム</option></select></label><div className="palette-preview">{palette.map((color,index)=><span key={index} style={{background:color}}/>)}</div>{settings.colorPalette==='custom'&&<div className="custom-color-grid">{PITCH_NAMES.map((name,index)=><label key={name}>{name}<input type="color" value={customColors[index]} onChange={(event)=>{const next=[...customColors];next[index]=event.target.value;void setSetting('customColors',next)}}/></label>)}</div>}<div className="keyboard-map"><strong>AP回答キー</strong><small>音名ごとのキーを変更できます。</small><div>{PITCH_NAMES.map((name,index)=><label key={name}>{name}<input aria-label={`${name}回答キー`} maxLength={1} value={keyboardMap[index]??''} onChange={(event)=>{const next=[...keyboardMap];next[index]=event.target.value.toLowerCase().slice(-1);void setSetting('keyboardMap',next)}}/></label>)}</div></div><label className="toggle-setting"><span>音名の色の手がかり<small>訓練ボタンに色を表示します。評価は常に無彩色です。</small></span><input type="checkbox" checked={Boolean(settings.apColorCue??AP_CONFIG.colorCue)} onChange={(event)=>void setSetting('apColorCue',event.target.checked)}/></label><label className="toggle-setting"><span>自声を音色ラダーに加える<small>検証済みの録音がある場合に有効です。</small></span><input type="checkbox" checked={Boolean(settings.selfVoiceTimbre)} onChange={(event)=>void setSetting('selfVoiceTimbre',event.target.checked)}/></label><label className="toggle-setting"><span>評価テストに正弦波を追加<small>評価専用の音色を36試行追加します。</small></span><input type="checkbox" checked={Boolean(settings.includeSineAssessment)} onChange={(event)=>void setSetting('includeSineAssessment',event.target.checked)}/></label></section>
    <section className="panel settings-card"><div className="eyebrow">学習プラン</div><label>1日の学習時間<select value={String(settings.dailyMinutes??APP_CONFIG.dailyPlanMinutes)} onChange={(event)=>void setSetting('dailyMinutes',Number(event.target.value))}>{ONBOARDING_CONFIG.dailyMinuteOptions.map((minutes)=><option key={minutes} value={minutes}>{minutes}分</option>)}</select></label><label>1日のAPセッション<select value={String(settings.apSessionsPerDay??4)} onChange={(event)=>void setSetting('apSessionsPerDay',Number(event.target.value))}>{ONBOARDING_CONFIG.apSessionsPerDayOptions.map((count)=><option key={count} value={count}>{count}回</option>)}</select></label><label className="toggle-setting"><span>研究用データ収集に同意<small>同意してもデータは自動送信されません。</small></span><input type="checkbox" checked={profile.researchConsent} onChange={(event)=>void updateProfile({researchConsent:event.target.checked})}/></label><label className="toggle-setting"><span>子どもモード<small>倫理・法令の確認が完了するまで無効です。</small></span><input type="checkbox" disabled checked={false} onChange={()=>undefined}/></label><button className="latency-button" onClick={async()=>{try{const warning=await latencyWarning();setStatus(warning?'出力遅延が大きい環境です。有線ヘッドホンをおすすめします。':'音声の遅延は基準内です。')}catch{setStatus('音声を再生できません。操作後にもう一度お試しください。')}}}>音声遅延を確認する <span>→</span></button>{status&&<p className="settings-status">{status}</p>}</section>
    <section className="panel settings-card export-card"><div className="eyebrow">データとプライバシー</div><h3>学習データを書き出す</h3><p>すべてのログを JSON と CSV で書き出します。研究用の既定エクスポートには音声ファイルを含めません。</p><button className="primary-button" onClick={()=>void downloadExports()}>JSON と CSV を書き出す <span>↗</span></button><div className="privacy-note"><span>◉</span><p>マイク音声は端末内で処理します。自声サンプルは声の練習から個別に削除できます。</p></div><small>oto · v{APP_CONFIG.appVersion}</small></section>
  </div></div>
}

function InsightsPage(){
  const {recentTrials,apState,voiceSamples}=useAppStore();const [trials,setTrials]=useState<ApTrial[]>([]);const [assessment,setAssessment]=useState<Record<string,unknown>>();const [assessmentKind,setAssessmentKind]=useState("");const progress=apProgress(recentTrials)
  useEffect(()=>{void Promise.all([db.apTrials.toArray(),db.assessments.orderBy('ts').reverse().first()]).then(([rows,latest])=>{setTrials(rows.filter((row)=>row.mode==='train'));setAssessment(latest?.metrics);setAssessmentKind(latest?.kind??'')})},[recentTrials.length])
  const byPitch=Array.from({length:12},(_,pc)=>{const rows=trials.filter((trial)=>trial.pc===pc&&trial.correct!==null);return {pc,count:rows.length,accuracy:rows.length?rows.filter((trial)=>trial.correct).length/rows.length:0}})
  const byTimbre=[...new Set(trials.map((trial)=>trial.timbreId))].map((id)=>{const rows=trials.filter((trial)=>trial.timbreId===id&&trial.correct!==null);return {id,label:id,accuracy:rows.length?rows.filter((trial)=>trial.correct).length/rows.length:0,count:rows.length}})
  const assessmentAccuracy=typeof assessment?.accuracy==='number'?Math.round(assessment.accuracy*100):null;const assessmentBadge=assessment?.apLevelBadge===true;const assessmentKindLabel=({baseline:'訓練前',periodic:'定期評価',post:'8週終了',fu30:'30日後',fu90:'90日後'} as Record<string,string>)[assessmentKind]??'評価未実施'
  return <div className="insights-page"><div className="page-intro"><div className="eyebrow">あなたの学びの記録</div><h2>小さな変化を、見えるかたちに。</h2><p>正答率は練習状況を表す記述的な指標です。学んだことの一部も、成果として記録します。</p></div><div className="insights-grid"><section className="panel insight-feature"><div className="side-title"><div><div className="eyebrow">絶対音感 · クロマ別</div><h3>音名ごとの練習状況</h3></div><span className="soft-chip">{apState?.activeSet.length??0} 音が解放</span></div><div className="pitch-progress-grid">{byPitch.map(({pc,count,accuracy})=><div key={pc} className={apState?.activeSet.includes(pc as never)?'active':''}><span>{['ド','ド♯','レ','レ♯','ミ','ファ','ファ♯','ソ','ソ♯','ラ','ラ♯','シ'][pc]}</span><div><i style={{width:`${accuracy*100}%`}}/></div><small>{count?`${Math.round(accuracy*100)}%`:'未学習'}</small></div>)}</div><div className="progress-summary"><strong>{progress.count}</strong><span>訓練試行</span><strong>{Math.round(progress.accuracy*100)}%</strong><span>累計正答率</span><strong>{progress.days}</strong><span>練習日</span></div></section><section className="panel insight-assessment"><div className="eyebrow">評価テスト · 無彩色</div><div className="assessment-score">{assessmentAccuracy===null?'—':`${assessmentAccuracy}%`}</div><h3>評価専用の音色で確認 {assessmentBadge&&<span className="ap-badge">AP水準</span>}</h3><p>評価用ギターなど、練習には使わない音色で音名判断を見ます。自声録音と歌唱セッションのあと30分以上空けて実施してください。</p><span className="soft-chip">{assessmentKindLabel} · {Number(assessment?.total??0)} 試行</span>{typeof assessment?.medianRtMs==="number"&&<p className="assessment-rt">中央反応時間 {Math.round(assessment.medianRtMs)} ms</p>}{assessment?.possibleHeightReliance===true&&<p className="assessment-warning">高さに頼った判断の可能性があります。音色別・オクターブ別も確認しましょう。</p>}</section><section className="panel insight-timbres"><div className="eyebrow">音色ごとの習熟度</div><h3>聞き慣れた音と、新しい音</h3>{byTimbre.length?byTimbre.map((row)=><div className="progress-item" key={row.id}><div><strong>{row.label}</strong><small>{row.count} 試行</small></div><div className="progress-track"><i style={{width:`${row.accuracy*100}%`}}/></div><b>{Math.round(row.accuracy*100)}%</b></div>):<p className="muted-copy">練習を始めると、音色別の記録が表示されます。</p>}<div className="insight-footer"><span>自声サンプル</span><strong>{voiceSamples.length} テイク</strong></div></section><section className="panel insight-note"><div className="quote-mark">↗</div><div><div className="eyebrow">学習の振り返り</div><h3>学習量と精度の両方を見ます。</h3><p>高い正答率だけでなく、反応の速さ、音域や音色への広がりも確認できるようにしていきます。</p></div></section></div></div>
}

export function App(){
  const {page,setPage,initialize,initialized,profile}=useAppStore();const [onboarding,setOnboarding]=useState(false)
  useEffect(()=>{void initialize().then(()=>{const current=useAppStore.getState().profile;setOnboarding(!Boolean(current?.onboarding.completed))})},[initialize])
  useEffect(()=>{setReferencePitchHz(Number(profile?.settings.a4Hz??AP_CONFIG.referencePitchHz))},[profile?.settings.a4Hz])
  useEffect(()=>{if('serviceWorker'in navigator)void navigator.serviceWorker.register('/sw.js')},[])
  if(!initialized||!profile)return <div className="loading-screen"><div className="brand-mark">oto<span>♫</span></div><p>学びの場所を準備しています…</p></div>
  if(onboarding)return <Onboarding onComplete={()=>{setOnboarding(false);setPage('learn')}}/>
  return <div className="app-shell"><aside className="sidebar"><button className="brand" onClick={()=>setPage('home')}><span className="brand-icon">oto</span><small>COMPOSITION<br/>LEARNING</small></button><div className="sidebar-label">学びのメニュー</div><nav>{navItems.map(([id,label,icon])=><button className={page===id?'active':''} key={id} onClick={()=>setPage(id)}><span>{icon}</span>{label}{id==='ap'&&<i className="optional-dot"/>}</button>)}</nav><div className="sidebar-spacer"/><div className="weekly-card"><div className="week-rings"><i/><i/><i/><i/><i/><i/><i/></div><strong>続けることが、力になる。</strong><small>今日の学習を記録しましょう</small><button onClick={()=>setPage('learn')}>プランを見る <span>→</span></button></div><button className="settings-link" onClick={()=>setPage('settings')}><span>⚙</span>設定</button><div className="sidebar-profile"><div className="avatar">S</div><div><strong>学習者</strong><small>この端末に保存</small></div><span>⌄</span></div></aside><main className="main-area"><PageHeading page={page}/><div className={`page-content page-${page}`}><Suspense fallback={<section className="panel">この学習画面を準備しています…</section>}>{page==='home'?<HomePage setPage={setPage}/>:page==='ap'?<ApTrainer/>:page==='voice'?<VoiceStudio/>:page==='learn'?<LearningHome/>:page==='compose'?<ComposerStudio/>:page==='insights'?<InsightsPage/>:<SettingsPage/>}</Suspense></div></main></div>
}
