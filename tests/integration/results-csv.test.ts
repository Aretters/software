import {test,expect} from 'vitest';
import {bonusBaseline} from '../fixtures/bonus/scenarios';
import {applyMigrations} from '../../apps/server/src/db/migrations';
import {resultsSnapshot} from '../../apps/server/src/activity/results-resolver';
import {csvCell,resultsCsv} from '../../apps/server/src/exports/csv';
test('CSV preserves Unicode, RFC4180 quoting, BOM, CRLF and raw order',()=>{const db=bonusBaseline();try{applyMigrations(db);const csv=resultsCsv(resultsSnapshot(db,'a','t')!);expect(csv.charCodeAt(0)).toBe(0xfeff);expect(csv).toContain('第一組');expect(csv).toContain(`"'=SUM(1,2)"`);expect(csv).toContain('\r\n');expect(db.prepare('SELECT answer_text FROM submission ORDER BY receipt_seq LIMIT 1').get()).toEqual({answer_text:'=SUM(1,2)'});expect(csvCell('a,"b"\nc')).toBe('"a,""b""\nc"')}finally{db.close()}});
test.each(['=SUM(1,2)',' +1','\t-1','@SUM(A1)','\n=1'])('untrusted text formula escaped: %s',text=>{expect(csvCell(text)).toContain("'")});
test('numeric negative scores and empty CSV remain valid',()=>{expect(csvCell(-3)).toBe('-3');expect(csvCell('普通中文')).toBe('普通中文');expect(csvCell('')).toBe('')});
