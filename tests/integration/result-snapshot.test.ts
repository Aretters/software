import {test,expect} from 'vitest';
import {bonusBaseline} from '../fixtures/bonus/scenarios';
import {applyMigrations} from '../../apps/server/src/db/migrations';
import {resultsSnapshot} from '../../apps/server/src/activity/results-resolver';
test('base snapshot retains raw winner and ledger within one versioned read',()=>{const db=bonusBaseline();try{applyMigrations(db);const s=resultsSnapshot(db,'a','t');expect(s?.questions[0].winner?.groupId).toBe('g1');expect(s?.questions[0].originalFirst?.groupId).toBe('g1');expect(s?.groups.find(g=>g.id==='g2')?.totalScore).toBe(3);expect(s?.resultRevision).toBe(0);expect(s?.questions[0].submissionRevision).toBe(2);expect(resultsSnapshot(db,'a','other')).toBeUndefined()}finally{db.close()}});
test('snapshot rejects malformed ids and does not invent answers for empty questions',()=>{const db=bonusBaseline();try{applyMigrations(db);expect(()=>resultsSnapshot(db,'a;drop','t')).toThrow(/INVALID/);expect(resultsSnapshot(db,'a','t')?.questions[2].winner).toBeNull()}finally{db.close()}});
