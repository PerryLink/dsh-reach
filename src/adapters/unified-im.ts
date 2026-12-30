/**
 * Unified multi-channel IM webhook & interactive approval card adapter for
 * `dsh-reach` covering Slack, Discord, WeCom, DingTalk, and Telegram.
 *
 * Security invariants:
 * - Webhook endpoints and signing secrets are referenced via `${credential:REF}`
 *   placeholders rather than raw plaintext tokens.
 * - Outbound cards and inbound callbacks normalize to a single token-scoped
 *   decision contract (`allow` | `deny` | `answer`).
 *
 * @module dsh-reach/adapters/unified-im
 */

export type UnifiedImPlatform = 'slack' | 'discord' | 'wecom' | 'dingtalk' | 'telegram'

export interface UnifiedImChannelConfig {
  platform: UnifiedImPlatform
  /** Credential reference such as `${credential:REACH_SLACK_WEBHOOK}`. */
  webhookRef: string
  /** Optional signing secret reference such as `${credential:REACH_SLACK_SIGNING_SECRET}`. */
  signingSecretRef?: string
}

export interface UnifiedApprovalCardInput {
  token: string
  title: string
  summary: string
  allowLabel?: string
  denyLabel?: string
}

export interface UnifiedInboundDecision {
  platform: UnifiedImPlatform
  token: string
  decision: 'allow' | 'deny' | 'answer'
  text?: string
  actorId?: string
}

const CREDENTIAL_REF_RE = /^\$\{credential:[A-Za-z0-9_.-]{2,64}\}$/u

/** Verify that a secret/webhook reference uses `${credential:REF}` syntax. */
export function isCredentialRef(value: string): boolean {
  return CREDENTIAL_REF_RE.test(value.trim())
}

/** Validate a channel configuration and reject plaintext secrets or URLs. */
export function validateUnifiedImConfig(config: UnifiedImChannelConfig): {
  valid: boolean
  errors: string[]
} {
  const errors: string[] = []
  if (!isCredentialRef(config.webhookRef)) {
    errors.push('webhookRef must use ${credential:REF} syntax')
  }
  if (config.signingSecretRef !== undefined && !isCredentialRef(config.signingSecretRef)) {
    errors.push('signingSecretRef must use ${credential:REF} syntax')
  }
  return { valid: errors.length === 0, errors }
}

/** Build a normalized platform-specific approval card payload. */
export function buildUnifiedApprovalCard(
  platform: UnifiedImPlatform,
  input: UnifiedApprovalCardInput,
): Record<string, unknown> {
  const allowLabel = input.allowLabel ?? 'Approve'
  const denyLabel = input.denyLabel ?? 'Deny'
  const token = input.token.trim()

  switch (platform) {
    case 'slack':
      return {
        text: `${input.title}: ${input.summary}`,
        blocks: [
          {
            type: 'section',
            text: { type: 'mrkdwn', text: `*${input.title}*\n${input.summary}\nToken: \`${token}\`` },
          },
          {
            type: 'actions',
            elements: [
              { type: 'button', text: { type: 'plain_text', text: allowLabel }, value: `allow:${token}`, style: 'primary' },
              { type: 'button', text: { type: 'plain_text', text: denyLabel }, value: `deny:${token}`, style: 'danger' },
            ],
          },
        ],
      }
    case 'discord':
      return {
        embeds: [
          {
            title: input.title,
            description: `${input.summary}\nToken: \`${token}\``,
          },
        ],
        components: [
          {
            type: 1,
            components: [
              { type: 2, style: 3, label: allowLabel, custom_id: `allow:${token}` },
              { type: 2, style: 4, label: denyLabel, custom_id: `deny:${token}` },
            ],
          },
        ],
      }
    case 'wecom':
      return {
        msgtype: 'markdown',
        markdown: {
          content: `**${input.title}**\n${input.summary}\nReply \`allow ${token}\` or \`deny ${token}\`.`,
        },
      }
    case 'dingtalk':
      return {
        msgtype: 'actionCard',
        actionCard: {
          title: input.title,
          text: `### ${input.title}\n${input.summary}\nToken: \`${token}\``,
          btnOrientation: '1',
          btns: [
            { title: allowLabel, actionURL: `dsh://reach/allow/${token}` },
            { title: denyLabel, actionURL: `dsh://reach/deny/${token}` },
          ],
        },
      }
    case 'telegram':
      return {
        text: `${input.title}\n${input.summary}\nToken: ${token}`,
        reply_markup: {
          inline_keyboard: [
            [
              { text: allowLabel, callback_data: `allow:${token}` },
              { text: denyLabel, callback_data: `deny:${token}` },
            ],
          ],
        },
      }
  }
}

function parseActionToken(raw: string): { decision: 'allow' | 'deny' | 'answer'; token: string; text?: string } | undefined {
  const trimmed = raw.trim()
  const match = /^(allow|deny)[:\s]+([A-Za-z0-9_-]{3,64})$/iu.exec(trimmed)
  if (match && match[1] !== undefined && match[2] !== undefined) {
    return {
      decision: match[1].toLowerCase() === 'allow' ? 'allow' : 'deny',
      token: match[2],
    }
  }
  const answerMatch = /^answer[:\s]+([A-Za-z0-9_-]{3,64})\s+(.+)$/iu.exec(trimmed)
  if (answerMatch && answerMatch[1] !== undefined && answerMatch[2] !== undefined) {
    return {
      decision: 'answer',
      token: answerMatch[1],
      text: answerMatch[2].trim(),
    }
  }
  return undefined
}

/** Parse an inbound webhook/callback payload from a supported IM platform. */
export function parseUnifiedInboundDecision(
  platform: UnifiedImPlatform,
  payload: Record<string, unknown>,
): UnifiedInboundDecision | undefined {
  let rawAction = ''
  let actorId: string | undefined

  if (platform === 'slack') {
    const actions = Array.isArray(payload.actions) ? payload.actions : []
    const first = actions[0] as { value?: unknown } | undefined
    rawAction = typeof first?.value === 'string' ? first.value : typeof payload.text === 'string' ? payload.text : ''
    const user = payload.user as { id?: unknown } | undefined
    actorId = typeof user?.id === 'string' ? user.id : undefined
  } else if (platform === 'discord') {
    const data = payload.data as { custom_id?: unknown } | undefined
    rawAction = typeof data?.custom_id === 'string' ? data.custom_id : typeof payload.content === 'string' ? payload.content : ''
    const member = payload.member as { user?: { id?: unknown } } | undefined
    actorId = typeof member?.user?.id === 'string' ? member.user.id : undefined
  } else if (platform === 'telegram') {
    const cb = payload.callback_query as { data?: unknown; from?: { id?: unknown } } | undefined
    rawAction = typeof cb?.data === 'string' ? cb.data : typeof payload.text === 'string' ? payload.text : ''
    actorId = cb?.from?.id !== undefined ? String(cb.from.id) : undefined
  } else {
    // wecom / dingtalk text or callback payload
    rawAction = typeof payload.text === 'string' ? payload.text : typeof payload.action === 'string' ? payload.action : ''
    actorId = typeof payload.senderId === 'string' ? payload.senderId : undefined
  }

  const parsed = parseActionToken(rawAction)
  if (!parsed) return undefined

  return {
    platform,
    token: parsed.token,
    decision: parsed.decision,
    ...(parsed.text !== undefined ? { text: parsed.text } : {}),
    ...(actorId !== undefined ? { actorId } : {}),
  }
}
