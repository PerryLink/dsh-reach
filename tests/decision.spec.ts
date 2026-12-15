import { describe, expect, it } from 'vitest'
import { chunkText } from '../src/channel.ts'
import { isDecisionShaped, parseDecisionReply, parseNaturalDecision, shortToken, verifyDecisionAuth } from '../src/decision.ts'

describe('channel chunking', () => {
  it('splits long text on newlines while keeping every prefixed chunk within the limit', () => {
    const limit = 12
    const chunks = chunkText('a'.repeat(10) + '\n' + 'b'.repeat(10), limit)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks[0]).toMatch(/^\(1\/\d+\) /)
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(limit)
  })
  it('never splits surrogate pairs and still respects the prefixed limit', () => {
    const text = 'a' + '😀'.repeat(5)
    const chunks = chunkText(text, 8)
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(8)
      expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(chunk)).toBe(false)
    }
    expect(chunks.map(chunk => chunk.replace(/^\(\d+\/\d+\) /, '')).join('')).toBe(text)
  })
  it('returns the whole text when short', () => {
    expect(chunkText('short', 100)).toEqual(['short'])
  })
})

describe('decision parsing', () => {
  it('derives stable short tokens', () => {
    expect(shortToken('12345678-90ab-cdef-1234-567890abcdef')).toBe('#123456')
  })
  it('parses numbered approval replies', () => {
    expect(parseDecisionReply('P1=1')).toEqual({ kind: 'by-number', number: 1, question: false, value: '1' })
  })
  it('parses numbered question replies', () => {
    expect(parseDecisionReply('P2=Q1=2')).toEqual({ kind: 'by-number', number: 2, question: true, value: '2' })
  })
  it('parses token replies', () => {
    expect(parseDecisionReply('#ab12cd=2')).toEqual({ kind: 'by-token', token: '#ab12cd', value: '2' })
  })
  it('parses bare replies', () => {
    expect(parseDecisionReply('1')).toEqual({ kind: 'bare', value: '1' })
  })
  it('parses rp/rq', () => {
    expect(parseDecisionReply('/rp')).toEqual({ kind: 'rp' })
    expect(parseDecisionReply('/rq')).toEqual({ kind: 'rq' })
  })
  it('returns undefined for plain chat text', () => {
    expect(parseDecisionReply('帮我看看这个任务')).toBeUndefined()
  })
  it('parses a bare reply that carries the configured auth code', () => {
    expect(parseDecisionReply('1:xyz', 'xyz')).toEqual({ kind: 'bare', value: '1' })
    expect(parseDecisionReply('1', 'xyz')).toBeUndefined()
  })
})

describe('decision auth gate', () => {
  it('strips a matching code and rejects a missing/wrong one', () => {
    expect(verifyDecisionAuth('1:xyz', 'xyz')).toEqual({ ok: true, text: '1' })
    expect(verifyDecisionAuth('P1=1:xyz', 'xyz')).toEqual({ ok: true, text: 'P1=1' })
    expect(verifyDecisionAuth('/rp:xyz', 'xyz')).toEqual({ ok: true, text: '/rp' })
    expect(verifyDecisionAuth('1', 'xyz').ok).toBe(false)
    expect(verifyDecisionAuth('1:wrong', 'xyz').ok).toBe(false)
  })

  it('is a no-op when no auth code is configured', () => {
    expect(verifyDecisionAuth('1', '')).toEqual({ ok: true, text: '1' })
  })

  it('recognises every decision shape, with or without a code suffix', () => {
    for (const line of ['1', '2', '/rp', '/rq', 'P1=1', '#ab12cd=2', '批准', '全部拒绝', '1:xyz', '/rp:xyz']) {
      expect(isDecisionShaped(line), line).toBe(true)
    }
    expect(isDecisionShaped('帮我看看这个任务')).toBe(false)
  })

  it('parses the natural-language table', () => {
    expect(parseNaturalDecision('全部拒绝')).toEqual({ kind: 'reject-all' })
    expect(parseNaturalDecision('批准第2张')).toEqual({ kind: 'numbered', number: 2, approve: true })
    expect(parseNaturalDecision('拒绝3')).toEqual({ kind: 'numbered', number: 3, approve: false })
    expect(parseNaturalDecision('同意')).toEqual({ kind: 'approve-single' })
    expect(parseNaturalDecision('hello')).toBeUndefined()
  })
})
