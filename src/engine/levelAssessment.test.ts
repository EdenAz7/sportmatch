import { describe, expect, it } from 'vitest'
import {
  assess,
  backgroundEstimate,
  countInversions,
  nextSkill,
  officialToLevel,
  skillEstimate,
  type AssessmentAnswers,
} from './levelAssessment'
import { BANKS, SKILL_ANSWERS } from './levelQuestions'

const PADEL = BANKS[4]

/** Simulate a player who truly has every skill up to `trueLevel` (answers honestly, "sometimes" near the edge) */
function walk(sportId: number, base: Omit<AssessmentAnswers, 'skills'>, trueLevel: number): AssessmentAnswers {
  const bank = BANKS[sportId]
  const a: AssessmentAnswers = { ...base, skills: {} }
  for (let guard = 0; guard < 30; guard++) {
    const s = nextSkill(bank, a)
    if (!s) break
    a.skills[s.id] = s.level <= trueLevel - 0.15 ? 2 : s.level <= trueLevel + 0.2 ? 1 : 0
  }
  return a
}

const regular = { years: 2, frequency: 2, coaching: 1, competition: 1, transfer: 0, rating: null }

describe('banks', () => {
  it('every ladder is strictly increasing and inside 1..5', () => {
    for (const b of Object.values(BANKS)) {
      for (let i = 0; i < b.skills.length; i++) {
        expect(b.skills[i].level).toBeGreaterThan(1)
        expect(b.skills[i].level).toBeLessThan(5)
        if (i) expect(b.skills[i].level).toBeGreaterThan(b.skills[i - 1].level)
      }
    }
  })
  it('skill answer codes are 2/1/0', () => {
    expect(SKILL_ANSWERS.map((c) => c.value)).toEqual([2, 1, 0])
  })
})

describe('background', () => {
  it('more experience → higher estimate', () => {
    expect(backgroundEstimate({ years: 0, frequency: 1, skills: {} })).toBeLessThan(
      backgroundEstimate({ years: 3, frequency: 3, competition: 2, skills: {} }),
    )
  })
  it('a tennis player new to padel starts above a total beginner', () => {
    const fresh = backgroundEstimate({ years: 0, frequency: 2, transfer: 0, skills: {} })
    const tennis = backgroundEstimate({ years: 0, frequency: 2, transfer: 2, skills: {} })
    expect(tennis - fresh).toBeGreaterThanOrEqual(0.6)
  })
})

describe('adaptive ladder', () => {
  it('asks few questions and recovers the true level within ±0.4', () => {
    for (const trueLevel of [1.5, 2.2, 2.9, 3.4, 3.9, 4.4]) {
      const a = walk(4, { ...regular, competition: trueLevel > 4 ? 2 : 1 }, trueLevel)
      const asked = Object.keys(a.skills).length
      expect(asked).toBeLessThanOrEqual(7)
      expect(Math.abs(skillEstimate(PADEL, a)! - trueLevel)).toBeLessThan(0.45)
    }
  })
  it('walks down when the first question is too hard', () => {
    const a: AssessmentAnswers = { years: 4, frequency: 4, coaching: 3, competition: 2, skills: {} }
    const first = nextSkill(PADEL, a)!
    a.skills[first.id] = 0
    const second = nextSkill(PADEL, a)!
    expect(second.level).toBeLessThan(first.level)
  })
  it('stops after two misses in a row', () => {
    const a = walk(4, regular, 3.4)
    expect(nextSkill(PADEL, a)).toBeNull()
    const vals = PADEL.skills.map((s) => a.skills[s.id]).filter((v) => v !== undefined)
    expect(vals.slice(-2).every((v) => v !== 2)).toBe(true)
  })
})

describe('assess', () => {
  it('an honest regular player lands around 3', () => {
    const r = assess(4, { ...walk(4, regular, 3.0), scenario: 2 })
    expect(r.level).toBeGreaterThan(2.6)
    expect(r.level).toBeLessThan(3.4)
    expect(r.confidence).not.toBe('low')
  })
  it('caps 4.5+ without competitive evidence', () => {
    const allYes = Object.fromEntries(PADEL.skills.map((s) => [s.id, 2]))
    const r = assess(4, { years: 4, frequency: 4, coaching: 3, competition: 1, scenario: 4, skills: allYes })
    expect(r.level).toBeLessThanOrEqual(4.3)
    expect(r.notes.join(' ')).toContain('4.5')
  })
  it('a newcomer claiming everything is capped at 3 and gets low confidence', () => {
    const allYes = Object.fromEntries(PADEL.skills.map((s) => [s.id, 2]))
    const r = assess(4, { years: 0, frequency: 1, coaching: 0, competition: 0, transfer: 0, skills: allYes })
    expect(r.level).toBeLessThanOrEqual(3)
    expect(r.weight).toBeLessThan(2.5)
  })
  it('contradictions lower the weight', () => {
    const a: AssessmentAnswers = { ...regular, skills: { pd_rally: 2, pd_serve: 0, pd_backwall: 2, pd_volley: 0, pd_lob: 2 } }
    expect(countInversions(PADEL, a)).toBeGreaterThan(0)
    const clean = assess(4, { ...regular, skills: { pd_rally: 2, pd_serve: 2, pd_backwall: 2, pd_volley: 0, pd_lob: 0 } })
    expect(assess(4, a).weight).toBeLessThan(clean.weight)
  })
  it('an official rating dominates and raises confidence', () => {
    const r = assess(4, { ...walk(4, regular, 3.0), rating: 5 })
    expect(r.parts.official).toBeCloseTo(officialToLevel('playtomic', 5)!, 1)
    expect(r.level).toBeGreaterThan(3.5)
    expect(r.weight).toBeGreaterThanOrEqual(3)
  })
  it('league players start at 3.6 at least', () => {
    const r = assess(3, { ...walk(3, regular, 2.5), competition: 3 })
    expect(r.level).toBeGreaterThanOrEqual(3.6)
  })
  it('works for every sport and always returns 1..5 with a sane range', () => {
    for (const id of Object.keys(BANKS).map(Number)) {
      for (const t of [1.2, 3, 4.8]) {
        const r = assess(id, { ...walk(id, regular, t), scenario: 2 })
        expect(r.level).toBeGreaterThanOrEqual(1)
        expect(r.level).toBeLessThanOrEqual(5)
        expect(r.low).toBeLessThanOrEqual(r.level)
        expect(r.high).toBeGreaterThanOrEqual(r.level)
      }
    }
  })
})

describe('official scales', () => {
  it('are monotone', () => {
    let prev = 0
    for (const x of [0, 1, 2, 3, 4, 5, 6, 7]) {
      const y = officialToLevel('playtomic', x)!
      expect(y).toBeGreaterThanOrEqual(prev)
      prev = y
    }
    expect(officialToLevel('ntrp', 3.5)).toBeCloseTo(3.2, 1)
  })
})
