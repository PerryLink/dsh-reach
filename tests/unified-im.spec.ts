import { describe, expect, it } from 'vitest'
import {
  buildUnifiedApprovalCard,
  isCredentialRef,
  parseUnifiedInboundDecision,
  validateUnifiedImConfig,
  type UnifiedImPlatform,
} from '../src/adapters/unified-im.ts'

describe('unified-im adapter (Wave 5D)', () => {
  it('enforces ${credential:REF} syntax and rejects plaintext secrets', () => {
    expect(isCredentialRef('${credential:REACH_SLACK_WEBHOOK}')).toBe(true)
    expect(isCredentialRef('plain-secret-value')).toBe(false)

    const ok = validateUnifiedImConfig({
      platform: 'slack',
      webhookRef: '${credential:REACH_SLACK_WEBHOOK}',
      signingSecretRef: '${credential:REACH_SLACK_SECRET}',
    })
    expect(ok.valid).toBe(true)
    expect(ok.errors).toEqual([])

    const bad = validateUnifiedImConfig({
      platform: 'discord',
      webhookRef: 'raw-webhook-url',
      signingSecretRef: 'raw-signing-key',
    })
    expect(bad.valid).toBe(false)
    expect(bad.errors.length).toBe(2)
  })

  it('builds normalized approval cards across all five IM platforms', () => {
    const platforms: UnifiedImPlatform[] = ['slack', 'discord', 'wecom', 'dingtalk', 'telegram']
    for (const platform of platforms) {
      const card = buildUnifiedApprovalCard(platform, {
        token: 'tok_9876',
        title: 'Run database migration',
        summary: 'Apply schema v12 to staging',
      })
      const serialized = JSON.stringify(card)
      expect(serialized).toContain('tok_9876')
      expect(serialized).toContain('Run database migration')
    }
  })

  it('parses inbound allow/deny/answer callbacks across platforms', () => {
    expect(parseUnifiedInboundDecision('slack', {
      actions: [{ value: 'allow:tok_1001' }],
      user: { id: 'U123' },
    })).toEqual({
      platform: 'slack',
      token: 'tok_1001',
      decision: 'allow',
      actorId: 'U123',
    })

    expect(parseUnifiedInboundDecision('discord', {
      data: { custom_id: 'deny:tok_1002' },
      member: { user: { id: 'D456' } },
    })).toEqual({
      platform: 'discord',
      token: 'tok_1002',
      decision: 'deny',
      actorId: 'D456',
    })

    expect(parseUnifiedInboundDecision('telegram', {
      callback_query: { data: 'allow:tok_1003', from: { id: 789 } },
    })).toEqual({
      platform: 'telegram',
      token: 'tok_1003',
      decision: 'allow',
      actorId: '789',
    })

    expect(parseUnifiedInboundDecision('wecom', {
      text: 'answer tok_1004 use staging cluster',
      senderId: 'W001',
    })).toEqual({
      platform: 'wecom',
      token: 'tok_1004',
      decision: 'answer',
      text: 'use staging cluster',
      actorId: 'W001',
    })

    expect(parseUnifiedInboundDecision('dingtalk', { text: 'unrecognized message' })).toBeUndefined()
  })
})
