import { useEffect, useRef, useState } from 'react'
import { LEARNING_CONFIG } from '../../../config/learning'
import { APP_CONFIG } from '../../../config/runtime'
import { CHECKPOINT_CONFIG } from '../../../config/checkpoint'
import { EAR_CONFIG } from '../../../config/ear'
import { db, type FadingProgressRecord, type ItemRecord, type KcMasteryRecord, type SrsCardRecord } from '../../db/database'
import { advanceFading, SKILL_GRAPH, unlockedNodes, validateSkillGraph, type FadingStage } from '../../learning/curriculum'
import { newFsrsCard, scheduleCard, Rating } from '../../learning/fsrs'
import { eloProbability, updateElo } from '../../learning/elo'
import { configHash } from '../../lib/configHash'
import { getAudioContext, scheduleNote, unlockAudio } from '../../audio/audioEngine'
import { useAppStore } from '../../state/store'
import seedItemsRaw from '../../../content/items.json'

interface SeedItem { id: string; type: string; kcIds: string[]; eloDifficulty: number; question: string; answer: string }
type EarType = 'thirds' | 'triads' | 'scales' | 'cadences'
const seedItems = seedItemsRaw as SeedItem[]
const EAR_QUESTIONS: Record<EarType, { prompt: string; choices: string[] }> = {
  thirds: { prompt: '2音を聴いて、短三度と長三度のどちらか選びましょう。', choices: ['短三度', '長三度'] },
  triads: { prompt: '和音を聴いて、短三和音と長三和音を選びましょう。', choices: ['短三和音', '長三和音'] },
  scales: { prompt: '音階を聴いて、自然短調と長調のどちらかを選びましょう。', choices: ['自然短調', '長調'] },
  cadences: { prompt: '和音進行の終わりを聴き、半終止と完全終止を選びましょう。', choices: ['半終止', '完全終止'] },
}

function contentOf(item: ItemRecord) { return item.content as { question: string; answer: string } }
function asCard(record: SrsCardRecord | undefined) { return record?.card as ReturnType<typeof newFsrsCard> | undefined }
function isDue(card: ReturnType<typeof newFsrsCard> | undefined, now = new Date()) { return !card || new Date(card.due).getTime() <= now.getTime() }
const fadingOrder:FadingStage[]=['worked','completion25','completion50','completion75','constraint']
function stageForItem(item:ItemRecord,progress:FadingProgressRecord[]):FadingStage {return item.kcIds.map((kcId)=>progress.find((row)=>row.kcId===kcId)?.stage??'worked').sort((a,b)=>fadingOrder.indexOf(a)-fadingOrder.indexOf(b))[0]??'worked'}
function completionPrompt(answer:string,stage:FadingStage):string {
  const fraction=stage==='completion25'?0.25:stage==='completion50'?0.5:stage==='completion75'?0.75:0
  if(!fraction)return answer
  const characters=Array.from(answer);const blankCount=Math.max(1,Math.ceil(characters.length*fraction));const start=Math.floor((characters.length-blankCount)/2)
  return `${characters.slice(0,start).join('')}［　　　　　］${characters.slice(start+blankCount).join('')}`
}
function playEarStimulus(type: EarType, answer: number, onset: number): void {
  const noteMs = EAR_CONFIG.noteDurationMs
  const gapSeconds = (noteMs + EAR_CONFIG.gapMs) / 1000
  const playChord = (notes: number[], at: number) => notes.forEach((midi) => scheduleNote(midi, EAR_CONFIG.earSampleTimbre, EAR_CONFIG.chordDurationMs, undefined, at))
  const root = EAR_CONFIG.firstMidi
  if (type === 'thirds') {
    const interval = answer === 1 ? EAR_CONFIG.intervalSemitones.majorThird : EAR_CONFIG.intervalSemitones.minorThird
    scheduleNote(root, EAR_CONFIG.earSampleTimbre, noteMs, undefined, onset)
    scheduleNote(root + interval, EAR_CONFIG.earSampleTimbre, noteMs, undefined, onset + gapSeconds)
  } else if (type === 'triads') {
    const third = answer === 1 ? EAR_CONFIG.triadSemitones.majorThird : EAR_CONFIG.triadSemitones.minorThird
    playChord([root, root + third, root + EAR_CONFIG.triadSemitones.fifth], onset)
  } else if (type === 'scales') {
    const scale = answer === 1 ? EAR_CONFIG.majorScaleSemitones : EAR_CONFIG.minorScaleSemitones
    scale.forEach((semitones, index) => scheduleNote(root + semitones, EAR_CONFIG.earSampleTimbre, noteMs, undefined, onset + index * gapSeconds))
  } else {
    const tonic = [root, root + EAR_CONFIG.triadSemitones.majorThird, root + EAR_CONFIG.triadSemitones.fifth]
    const dominantRoot = root + EAR_CONFIG.dominantOffset
    const dominant = [dominantRoot, dominantRoot + EAR_CONFIG.dominantThirdOffset, dominantRoot + EAR_CONFIG.triadSemitones.fifth]
    playChord(tonic, onset)
    playChord(dominant, onset + EAR_CONFIG.cadenceChordGapMs / 1000)
    playChord(answer === 1 ? tonic : dominant, onset + 2 * EAR_CONFIG.cadenceChordGapMs / 1000)
  }
}

export function LearningHome() {
  const [items, setItems] = useState<ItemRecord[]>([])
  const [current, setCurrent] = useState<ItemRecord>()
  const [revealed, setRevealed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [mastery, setMastery] = useState<KcMasteryRecord[]>([])
  const [fadingProgress, setFadingProgress] = useState<FadingProgressRecord[]>([])
  const [responseText, setResponseText] = useState('')
  const [dailyStep, setDailyStep] = useState(0)
  const [reviewsDue, setReviewsDue] = useState(0)
  const [cardStartedAt, setCardStartedAt] = useState(Date.now())
  const [checkpointNodeId, setCheckpointNodeId] = useState('')
  const [checkpointText, setCheckpointText] = useState('')
  const [rubric, setRubric] = useState<boolean[]>(Array.from({ length: CHECKPOINT_CONFIG.rubricItems.length }, () => false))
  const [earQuestion, setEarQuestion] = useState<{ type: EarType; correct: number; choices: string[]; prompt: string }>()
  const [earAnswer, setEarAnswer] = useState<number>()
  const [earResolved, setEarResolved] = useState<boolean>()
  const [earCanAnswer, setEarCanAnswer] = useState(false)
  const earStartedAt = useRef<number>(0)
  const earReadyAt = useRef<number>(0)
  const setPage=useAppStore((state)=>state.setPage)

  useEffect(() => { void load() }, [])
  useEffect(() => { setCardStartedAt(Date.now()) }, [current?.id])
  useEffect(() => { if(current)sessionStorage.setItem('oto-learning-current-item',current.id) }, [current?.id])
  useEffect(() => { sessionStorage.setItem('oto-learning-response',responseText) }, [responseText])

  const load = async () => {
    const issues = validateSkillGraph(SKILL_GRAPH)
    if (issues.length) { setMessage(`カリキュラムに問題があります: ${issues.join(' / ')}`); return }
    await db.skillNodes.bulkPut(SKILL_GRAPH.nodes)
    const records: ItemRecord[] = seedItems.map((item) => ({ id: item.id, type: item.type, kcIds: item.kcIds, eloDifficulty: item.eloDifficulty, content: { question: item.question, answer: item.answer } }))
    await db.items.bulkPut(records)
    const allMastery = await db.mastery.toArray()
    const progressRows=await db.fadingProgress.toArray()
    setMastery(allMastery)
    setFadingProgress(progressRows)
    setItems(records)
    const stored = await db.cards.toArray()
    setReviewsDue(stored.filter((entry) => isDue(asCard(entry))).length)
    const openIds = new Set(unlockedNodes(SKILL_GRAPH.nodes, allMastery).map((node) => node.id))
    const eligible = records.filter((item) => item.kcIds.every((kcId) => openIds.has(SKILL_GRAPH.kcs.find((kc) => kc.id === kcId)?.nodeId ?? '')))
    const firstDue = stored.find((entry) => isDue(asCard(entry)) && eligible.some((item) => item.id === entry.itemId))
    const fresh = eligible.find((item) => item.type === 'card' && !stored.some((entry) => entry.itemId === item.id))
    const pendingId=sessionStorage.getItem('oto-learning-current-item')
    const pending=eligible.find((item)=>item.id===pendingId)
    setCurrent(pending??(firstDue ? eligible.find((item) => item.id === firstDue.itemId) : fresh ?? eligible[0]))
    setResponseText(sessionStorage.getItem('oto-learning-response')??'')
  }

  const rate = async (ratingKey: 'Again' | 'Hard' | 'Good' | 'Easy') => {
    if (!current || busy || !revealed || !responseText.trim()) return
    setBusy(true)
    try {
      const now = new Date()
      const currentMastery = Object.fromEntries(mastery.map((record) => [record.kcId, record]))
      const score = LEARNING_CONFIG.reviewRatingScores[ratingKey.toLowerCase() as keyof typeof LEARNING_CONFIG.reviewRatingScores]
      const nextFading=current.kcIds.map((kcId)=>{const prior=fadingProgress.find((row)=>row.kcId===kcId);const moved=advanceFading(prior?.stage??'worked',score,prior?.lowCount??0);return {kcId,...moved,attempts:(prior?.attempts??0)+1,updatedAt:now.toISOString()}})
      await db.fadingProgress.bulkPut(nextFading)
      setFadingProgress((previous)=>[...previous.filter((row)=>!current.kcIds.includes(row.kcId)),...nextFading])
      const update = updateElo(current, currentMastery, score)
      const existing = await db.cards.get(current.id)
      const card = asCard(existing) ?? newFsrsCard(now)
      const rating = ({ Again: Rating.Again, Hard: Rating.Hard, Good: Rating.Good, Easy: Rating.Easy } as const)[ratingKey]
      const scheduled = scheduleCard(card, rating, now)
      const hash = await configHash()
      await db.cards.put({ id: current.id, itemId: current.id, card: scheduled.card, updatedAt: now.toISOString() })
      await db.reviews.put({ id: crypto.randomUUID(), cardId: current.id, ts: now.toISOString(), rating, reviewLog: scheduled.log, configHash: hash, appVersion: APP_CONFIG.appVersion })
      await db.items.put({ ...current, eloDifficulty: update.difficulty })
      await db.attempts.put({ id: crypto.randomUUID(), itemId: current.id, ts: now.toISOString(), score, durationMs: Math.max(0, now.getTime() - cardStartedAt), hintLevelMax: 0, aiUsed: false, configHash: hash, appVersion: APP_CONFIG.appVersion, submission: { rating: ratingKey, response: responseText, fadingStage: stageForItem(current,fadingProgress) } })
      const nextMastery = current.kcIds.map((kcId) => ({ kcId, theta: update.thetaByKc[kcId], checkpointPassed: currentMastery[kcId]?.checkpointPassed ?? false, lastPracticed: now.toISOString(), updateCount: (currentMastery[kcId]?.updateCount ?? 0) + 1 }))
      await db.mastery.bulkPut(nextMastery)
      const combinedMastery = [...mastery.filter((record) => !current.kcIds.includes(record.kcId)), ...nextMastery]
      setMastery(combinedMastery)
      const stored = await db.cards.toArray()
      setReviewsDue(stored.filter((entry) => isDue(asCard(entry))).length)
      const openIds = new Set(unlockedNodes(SKILL_GRAPH.nodes, combinedMastery).map((node) => node.id))
      const candidates = items.filter((item) => item.id !== current.id && item.kcIds.every((kcId) => openIds.has(SKILL_GRAPH.kcs.find((kc) => kc.id === kcId)?.nodeId ?? '')))
      const selected = candidates.map((item) => ({ item, probability: eloProbability(item.kcIds.reduce((sum, kcId) => sum + (update.thetaByKc[kcId] ?? currentMastery[kcId]?.theta ?? 0), 0) / item.kcIds.length, item.eloDifficulty) }))
        .filter((entry) => entry.probability >= LEARNING_CONFIG.elo.preferredProbability.min && entry.probability <= LEARNING_CONFIG.elo.preferredProbability.max)
        .sort((a, b) => a.probability - b.probability)[0]?.item
      setCurrent(selected ?? candidates.find((item) => !stored.some((entry) => entry.itemId === item.id)) ?? candidates[0])
      setDailyStep((step) => Math.max(step, 1))
      setRevealed(false)
      setResponseText('')
      sessionStorage.removeItem('oto-learning-response')
      setMessage(`${ratingKey === 'Again' ? 'もう一度復習しましょう' : ratingKey === 'Hard' ? '少し間隔を空けて再確認します' : '復習を記録しました'} · 次回 ${new Date(scheduled.card.due).toLocaleDateString('ja-JP')}`)
    } finally { setBusy(false) }
  }

  const startEar = async () => {
    await unlockAudio()
    const types = Object.keys(EAR_QUESTIONS) as EarType[]
    const type = types[Math.floor(Math.random() * Math.min(EAR_CONFIG.categories, types.length))]
    const correct = Math.floor(Math.random() * EAR_CONFIG.answerChoices)
    const details = EAR_QUESTIONS[type]
    setEarQuestion({ type, correct, ...details })
    setEarAnswer(undefined)
    setEarResolved(undefined)
    setEarCanAnswer(false)
    setDailyStep((step) => Math.max(step, 2))
    const onset = getAudioContext().currentTime + EAR_CONFIG.startAheadSeconds
    playEarStimulus(type, correct, onset)
    earStartedAt.current = performance.now() + EAR_CONFIG.startAheadSeconds * 1000
    const lengthMs=type==='thirds'?2*(EAR_CONFIG.noteDurationMs+EAR_CONFIG.gapMs):type==='triads'?EAR_CONFIG.chordDurationMs:type==='scales'?EAR_CONFIG.majorScaleSemitones.length*(EAR_CONFIG.noteDurationMs+EAR_CONFIG.gapMs):2*EAR_CONFIG.cadenceChordGapMs+EAR_CONFIG.chordDurationMs
    earReadyAt.current=performance.now()+EAR_CONFIG.startAheadSeconds*1000+lengthMs
    window.setTimeout(()=>{if(performance.now()>=earReadyAt.current)setEarCanAnswer(true)},EAR_CONFIG.startAheadSeconds*1000+lengthMs)
    setMessage('音が鳴ったら、答えを選んでください。')
  }

  const submitEar = async (index: number) => {
    if (!earQuestion || earResolved !== undefined || !earCanAnswer) return
    const correct = index === earQuestion.correct
    setEarAnswer(index)
    setEarResolved(correct)
    const hash = await configHash()
    const now = new Date()
    await db.attempts.put({ id: crypto.randomUUID(), itemId: `ear.${earQuestion.type}`, ts: now.toISOString(), score: correct ? 1 : 0, durationMs: Math.max(0, Math.round(performance.now() - earStartedAt.current)), hintLevelMax: 0, aiUsed: false, configHash: hash, appVersion: APP_CONFIG.appVersion, submission: { response: index, correct } })
    setEarCanAnswer(false)
    if (!correct) {
      const onset = getAudioContext().currentTime + EAR_CONFIG.startAheadSeconds
      playEarStimulus(earQuestion.type, index, onset)
      playEarStimulus(earQuestion.type, earQuestion.correct, onset + EAR_CONFIG.contrastReplayGapMs / 1000)
    }
    setMessage(correct ? 'よく聴き取れました。' : '選んだ答えと正解を続けて聴き比べてみましょう。')
  }

  const beginCheckpoint = (nodeId: string) => {
    setCheckpointNodeId(nodeId)
    setCheckpointText('')
    setRubric(Array.from({ length: CHECKPOINT_CONFIG.rubricItems.length }, () => false))
    setMessage('AIなしチェックポイントです。自分の言葉で書き、ルーブリックを確認します。')
  }

  const submitCheckpoint = async () => {
    const node = SKILL_GRAPH.nodes.find((entry) => entry.id === checkpointNodeId)
    if (!node || !checkpointText.trim() || busy) return
    setBusy(true)
    try {
      const score = rubric.filter(Boolean).length / rubric.length
      const relevant = items.filter((item) => item.kcIds.some((kcId) => node.kcIds.includes(kcId)))
      const masteryByKc = Object.fromEntries(mastery.map((entry) => [entry.kcId, entry]))
      const probabilities = node.kcIds.map((kcId) => {
        const difficulties = relevant.filter((item) => item.kcIds.includes(kcId)).map((item) => item.eloDifficulty).sort((a, b) => a - b)
        const medianDifficulty = difficulties.length ? difficulties[Math.floor(difficulties.length / 2)] : 0
        return eloProbability(masteryByKc[kcId]?.theta ?? 0, medianDifficulty)
      })
      const thetaMet = probabilities.length > 0 && probabilities.every((probability) => probability >= CHECKPOINT_CONFIG.thetaPrediction)
      const passed = score >= CHECKPOINT_CONFIG.minimumRubricScore && thetaMet
      const now = new Date()
      const hash = await configHash()
      const itemId = relevant[0]?.id ?? `checkpoint.${node.id}`
      await db.attempts.put({ id: crypto.randomUUID(), itemId, ts: now.toISOString(), score, durationMs: 0, hintLevelMax: 0, aiUsed: false, configHash: hash, appVersion: APP_CONFIG.appVersion, submission: { checkpointNodeId, nodeResponse: checkpointText, rubric, thetaMet, probabilities } })
      const updates = node.kcIds.map((kcId) => ({ kcId, theta: masteryByKc[kcId]?.theta ?? 0, checkpointPassed: Boolean(masteryByKc[kcId]?.checkpointPassed) || passed, lastPracticed: now.toISOString(), updateCount: masteryByKc[kcId]?.updateCount ?? 0 }))
      await db.mastery.bulkPut(updates)
      setMastery((previous) => [...previous.filter((entry) => !node.kcIds.includes(entry.kcId)), ...updates])
      setCheckpointNodeId('')
      setMessage(passed ? 'チェックポイントを通過しました。前提スキルに続くノードが解放されます。' : `チェック ${Math.round(score * 100)}% · 能力条件 ${thetaMet ? '達成' : '未達'}。復習してからもう一度試せます。`)
    } finally { setBusy(false) }
  }

  const finishDay = async () => {
    const input = document.getElementById('reflection') as HTMLTextAreaElement | null
    const note = input?.value.trim() ?? ''
    if (note) {
      const hash = await configHash()
      await db.attempts.put({ id: crypto.randomUUID(), itemId: 'daily-reflection', ts: new Date().toISOString(), score: 1, durationMs: 0, hintLevelMax: 0, aiUsed: false, configHash: hash, appVersion: APP_CONFIG.appVersion, submission: { note } })
    }
    setDailyStep(5)
    setMessage(note ? '今日の振り返りを記録しました。' : '今日の学習プランを完了しました。')
  }

  const masteredNodes = SKILL_GRAPH.nodes.filter((node) => node.kcIds.every((kcId) => mastery.some((record) => record.kcId === kcId && record.checkpointPassed)))
  const progress = items.length ? Math.round(masteredNodes.length / SKILL_GRAPH.nodes.length * 100) : 0
  const dueItems = items.filter((item) => item.type === 'card')
  const currentFadingStage=current?stageForItem(current,fadingProgress):undefined
  const stageLabels:Record<FadingStage,string>={worked:'模範例',completion25:'穴埋め 25%',completion50:'穴埋め 50%',completion75:'穴埋め 75%',constraint:'制約作曲'}
  const stageNeedsRecall=currentFadingStage!=='worked'
  const openNodes = unlockedNodes(SKILL_GRAPH.nodes, mastery)
  const trackNames = [['T0', '基礎'], ['T1', '旋律'], ['T2', '和声'], ['T3', '統合'], ['T4', '形式'], ['T5', 'テクスチャ'], ['E', '聴音']]
  const checkpointItem = items.find((item) => item.kcIds.some((kcId) => SKILL_GRAPH.nodes.find((node) => node.id === checkpointNodeId)?.kcIds.includes(kcId)))

  return <div className="learn-layout">
    <section className="panel learn-main">
      <div className="panel-heading"><div><div className="eyebrow">作曲の学習 · 今日のプラン</div><h2>少しずつ、つくれることを増やす。</h2></div><span className="soft-chip">{LEARNING_CONFIG.dailyMinutes}分プラン</span></div>
      <p className="panel-intro">前回の復習から始め、聴音と作曲を組み合わせた毎日の学習です。</p>
      <div className="daily-plan">{[['01', '期限の来た復習', `${reviewsDue} 枚 · 上限 ${LEARNING_CONFIG.reviewCapMinutes} 分`], ['02', 'インターリーブ聴音', `${LEARNING_CONFIG.earMinutes.min}–${LEARNING_CONFIG.earMinutes.max} 分 · 音程・和音をまぜる`], ['03', '新しい知識要素', `${openNodes.length} ノードが学習可能`], ['04', '作曲課題', '既習スキルで制約作曲と比較判断'], ['05', '振り返り', '今日できるようになったことを書く']].map(([number, title, detail], index) => <div className={`plan-row ${dailyStep >= index + 1 ? 'complete' : ''}`} key={number}><span className="plan-number">{number}</span><div><strong>{title}</strong><small>{detail}</small></div><span className="plan-check">{dailyStep >= index + 1 ? '✓' : index === 0 && reviewsDue ? '●' : '○'}</span></div>)}</div>
      <div className="srs-card"><div className="eyebrow">学習の段階 · {currentFadingStage?stageLabels[currentFadingStage]:'準備中'} · FSRS-6</div>{current ? <><div className="card-kc">{current.kcIds.map((kcId) => SKILL_GRAPH.kcs.find((kc) => kc.id === kcId)?.description ?? kcId).join(' · ')}</div><h3>{contentOf(current).question}</h3>{currentFadingStage==='constraint'&&<p className="muted-copy">この考え方を使った短い旋律を作り、保存してから学習に戻りましょう。</p>}<label className="fading-response">{currentFadingStage==='worked'?'模範例から気づいたこと':stageNeedsRecall?'空欄を補って、自分の答えを書く':'作曲で試したこと'}<textarea value={responseText} onChange={(event)=>setResponseText(event.target.value)} placeholder="考えたことを自分の言葉で入力"/></label>{currentFadingStage==='constraint'&&<button className="text-button" onClick={()=>setPage('compose')}>作曲スタジオを開く <span>→</span></button>}{revealed&&<div className="answer-reveal"><p>{currentFadingStage==='worked'?contentOf(current).answer:completionPrompt(contentOf(current).answer,currentFadingStage??'worked')}</p></div>}<button className="show-answer" disabled={busy||(!responseText.trim()&&stageNeedsRecall)} onClick={()=>setRevealed(true)}>{revealed?'答えを確認しました':currentFadingStage==='worked'?'模範例を見る':'解答を確認する'} <span>⌄</span></button>{revealed&&<div className="rating-row">{(['Again', 'Hard', 'Good', 'Easy'] as const).map((key) => <button className={`rating-${key.toLowerCase()}`} key={key} disabled={busy||!responseText.trim()} onClick={() => void rate(key)}><strong>{key === 'Again' ? 'もう一度' : key === 'Hard' ? '難しい' : key === 'Good' ? 'できた' : '簡単'}</strong><small>{key}</small></button>)}</div>}</> : <div className="empty-state">カードを準備しています。</div>}</div>
      {message && <p className="learn-message" role="status">{message}</p>}
      <div className="ear-card"><div className="ear-icon">♫</div><div><div className="eyebrow">聴音 · インターリーブ練習</div><h3>{earQuestion?.prompt ?? '音程・和音・音階を聴き分けましょう。'}</h3><p>同じ種類の答えを続けず、似たカテゴリを交ぜて聴き分けます。</p>{earQuestion && <div className="ear-choices">{earQuestion.choices.map((choice, index) => <button key={choice} className={earResolved !== undefined && index === earAnswer ? (earResolved ? 'correct' : 'incorrect') : ''} disabled={!earCanAnswer || earResolved !== undefined} onClick={() => void submitEar(index)}>{choice}</button>)}</div>}</div><button className="secondary-button" onClick={() => void startEar()}>聴音を始める <span>→</span></button></div>
      {dailyStep >= 2 && <div className="daily-reflection"><label htmlFor="reflection">今日できるようになったこと</label><textarea id="reflection" placeholder="例：終止直前の導音に気づけるようになった"/><button className="text-button" onClick={() => void finishDay()}>記録する <span>→</span></button></div>}
      {checkpointNodeId && <section className="checkpoint-panel"><div className="eyebrow">AIなしチェックポイント</div><h3>{SKILL_GRAPH.nodes.find((node) => node.id === checkpointNodeId)?.title}</h3><p>{checkpointItem ? contentOf(checkpointItem).question : 'このスキルで学んだことを説明してください。'}</p><textarea value={checkpointText} onChange={(event) => setCheckpointText(event.target.value)} placeholder="考え方と根拠を自分の言葉で書いてください。"/><fieldset><legend>自己評価ルーブリック</legend>{CHECKPOINT_CONFIG.rubricItems.map((label, index) => <label className="check-label" key={label}><input type="checkbox" checked={rubric[index]} onChange={(event) => setRubric((previous) => previous.map((value, itemIndex) => itemIndex === index ? event.target.checked : value))}/>{label}</label>)}</fieldset><div className="checkpoint-actions"><button className="text-button" onClick={() => setCheckpointNodeId('')}>閉じる</button><button className="primary-button" disabled={busy || !checkpointText.trim()} onClick={() => void submitCheckpoint()}>チェックを提出する <span>→</span></button></div></section>}
    </section>
    <aside className="learn-side">
      <section className="panel small-panel"><div className="side-title"><div><div className="eyebrow">スキルグラフ</div><h3>カリキュラムの進み具合</h3></div><strong className="progress-percent">{progress}%</strong></div><div className="progress-track"><i style={{ width: `${progress}%` }}/></div><div className="track-list">{trackNames.map(([id, name]) => <div key={id}><span>{id}</span><strong>{name}</strong><small>{id === 'T0' ? '基礎' : id === 'T1' ? '旋律' : id === 'T2' ? '和声' : '準備中'}</small></div>)}</div></section>
      <section className="panel small-panel"><div className="eyebrow">解放されているノード</div><h3>{openNodes.length} 件の新しい学び</h3>{openNodes.slice(0, 5).map((node) => <div className="open-node" key={node.id}><span>◇</span><div><strong>{node.title}</strong><small>{node.track} · {node.kcIds.length} 知識要素</small></div><button className="text-button" onClick={() => beginCheckpoint(node.id)}>確認</button></div>)}</section>
      <section className="panel small-panel"><div className="eyebrow">復習カードの間隔</div><div className="srs-stat"><strong>{reviewsDue}</strong><span>今日期限</span><strong>{dueItems.length}</strong><span>カード合計</span></div><p className="muted-copy">復習間隔は学習の結果に合わせて FSRS が調整します。</p></section>
      <section className="panel note-card"><div className="quote-mark">⌁</div><p>ヒントを見る前に、自分で答えを思い出す時間をつくります。記憶から取り出す練習が、長期の保持を助けます。</p><span>学習原則 · 想起練習</span></section>
    </aside>
  </div>
}
