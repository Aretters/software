import { createHmac } from 'node:crypto'

export const teachingLimits = Object.freeze({
  authRunning: 2, authWaiting: 8, failedGuessesPerMinute: 10, guessSources: 2000,
  oidcIntents: 200, oidcIntentMs: 600_000, outboxWaitingActivities: 32, externalRunning: 1,
  ordinaryBodyBytes: 4096, editorBodyBytes: 32768, batchBodyBytes: 131072,
})

/** Only return a signing function, never the environment secret in a DTO or an error. */
export function operationIntentSigner(env: NodeJS.ProcessEnv = process.env) {
  const key = env.OPERATION_INTENT_KEY
  if (!key || !key.trim() || Buffer.byteLength(key, 'utf8') < 32) throw new Error('請設定至少32 bytes的 OPERATION_INTENT_KEY 後啟用組密碼管理')
  return (canonicalIntent: string) => createHmac('sha256', key).update(canonicalIntent).digest('hex')
}
