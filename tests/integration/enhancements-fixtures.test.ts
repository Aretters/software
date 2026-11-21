import { expect, test } from 'vitest'
import { enhancementFixture, imageCase } from '../fixtures/enhancements/scenarios'
import { legacyDatabase } from '../fixtures/enhancements/legacy'

test('006 fixture uses isolated databases, two teachers and five independent groups with two devices', () => {
  const a = enhancementFixture(), b = enhancementFixture()
  try {
    expect(a.db.prepare('SELECT COUNT(*) AS n FROM teacher').get()).toEqual({ n: 2 })
    expect(a.db.prepare('SELECT COUNT(*) AS n FROM activity_group').get()).toEqual({ n: 5 })
    expect(a.db.prepare('SELECT COUNT(*) AS n FROM session').get()).toEqual({ n: 10 })
    a.db.prepare("UPDATE activity SET name='只改第一份'").run()
    expect(b.db.prepare('SELECT name FROM activity').get()).toEqual({ name: '隔離測試' })
    expect(imageCase.map(row => row.total)).toEqual([-3, 4, 4, 2, 3])
    expect(a.db.pragma('foreign_key_check')).toEqual([])
  } finally { a.close(); b.close() }
})

test('historical 001–004 fixtures keep their exact migration boundaries', () => {
  for (const version of [1, 2, 3, 4] as const) {
    const db = legacyDatabase(version)
    try { expect(db.prepare('SELECT COUNT(*) AS n FROM schema_migration').get()).toEqual({ n: version }) }
    finally { db.close() }
  }
})

test('fake Sheet can delay read/write and preserves non-target values and types', async () => {
  const f = enhancementFixture()
  try {
    f.sheet.pause()
    let complete = false
    const write = f.sheet.write([{ cell: 'B2', value: '=不是公式' }]).then(() => { complete = true })
    await Promise.resolve()
    expect(complete).toBe(false)
    f.sheet.resume(); await write
    expect(await f.sheet.read(['A1', 'B2', 'B3'])).toEqual(['原標題', '=不是公式', 7])
  } finally { f.close() }
})
