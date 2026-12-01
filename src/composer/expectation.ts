import { EXPECTATION_CONFIG } from '../../config/expectation'

export interface ChordObservation { roman: string }
export interface ExpectationPoint { index: number; chord: string; probability: number; informationContent: number; entropy: number }
export interface LicensedChordCorpus { unigram: Record<string, number>; bigram: Record<string, Record<string, number>>; trigram: Record<string, Record<string, number>>; license: string }

function normalized(counts: Record<string, number> | undefined): Record<string, number> | undefined {
  if (!counts) return undefined
  const vocabulary = Object.keys(counts)
  if (!vocabulary.length) return undefined
  const total = Object.values(counts).reduce((sum, count) => sum + Math.max(0, count), 0) + EXPECTATION_CONFIG.additiveSmoothing * vocabulary.length
  if (!total) return undefined
  return Object.fromEntries(vocabulary.map((symbol) => [symbol, (Math.max(0, counts[symbol]) + EXPECTATION_CONFIG.additiveSmoothing) / total]))
}

export function analyzeChordExpectation(sequence: ChordObservation[], licensedCorpus: LicensedChordCorpus | undefined): ExpectationPoint[] | undefined {
  if (!licensedCorpus?.license.trim()) return undefined
  const weights = [EXPECTATION_CONFIG.interpolationWeights.trigram, EXPECTATION_CONFIG.interpolationWeights.bigram, EXPECTATION_CONFIG.interpolationWeights.unigram]
  return sequence.map((entry, index) => {
    const prior = sequence.slice(0, index).map((item) => item.roman)
    const contexts = [prior.slice(-2).join('|'), prior.slice(-1).join('|')]
    const distributions = [normalized(licensedCorpus.trigram[contexts[0]] ?? licensedCorpus.trigram['*']), normalized(licensedCorpus.bigram[contexts[1]] ?? licensedCorpus.bigram['*']), normalized(licensedCorpus.unigram)]
    const available = distributions.flatMap((distribution, order) => distribution ? [{ distribution, weight: weights[order] }] : [])
    if (!available.length) return { index, chord: entry.roman, probability: 0, informationContent: -Math.log2(EXPECTATION_CONFIG.minimumProbability), entropy: 0 }
    const totalWeight = available.reduce((sum, row) => sum + row.weight, 0)
    const vocabulary = [...new Set(available.flatMap((row) => Object.keys(row.distribution)))]
    const distribution = Object.fromEntries(vocabulary.map((symbol) => [symbol, available.reduce((sum, row) => sum + row.weight * (row.distribution[symbol] ?? 0), 0) / totalWeight]))
    const probability = Math.max(EXPECTATION_CONFIG.minimumProbability, distribution[entry.roman] ?? 0)
    const entropy = -Object.values(distribution).reduce((sum, value) => sum + (value ? value * Math.log2(value) : 0), 0)
    return { index, chord: entry.roman, probability, informationContent: -Math.log2(probability), entropy }
  })
}
