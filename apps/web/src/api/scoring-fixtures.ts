import type { View } from './useActivityView';
export const waiting: View = { mode: 'scoring-priority', phase: 'answer', questions: ['1'], rounds: [{ questionNo: '1', ordinal: 0, status: 'pending', revision: 0, openedAt: null, priorityUntil: null, closedAt: null }], totalScore: 0, submissions: [] };
export const priority: View = { ...waiting, currentRound: { questionNo: '1', ordinal: 0, status: 'open', revision: 1, openedAt: 10000, priorityUntil: 13000, closedAt: null, eligible: false } };
export const available: View = { ...priority, currentRound: { ...priority.currentRound!, priorityUntil: 10000, eligible: true } };
export const pending: View = { ...available, submissions: [{ questionNo: '1', answerText: '合成答案', wager: 3, status: 'pending', revision: 0, delta: 0 }] };
export const negative: View = { ...pending, totalScore: -3, submissions: [{ ...pending.submissions![0], status: 'incorrect', revision: 2, delta: -3 }], scoreEntries: [{ questionNo: '1', revision: 1, delta: 3, createdAt: 20000 }, { questionNo: '1', revision: 2, delta: -6, createdAt: 21000 }] };
export const legacy: View = { mode: 'legacy', phase: 'answer', questions: ['1'], submissions: [] };
