export const activityFixtures = {
  teacher: {
    prepare: { phase: 'prepare', activityCode: '123456', questions: ['1', '2'], groups: [] },
    answer: {
      phase: 'answer',
      questions: ['1', '2'],
      groups: [{ id: 'group-a', name: '第一組', submissions: [{ questionNo: '1', answerText: '甲', receivedAt: 1 }] }],
    },
    results: { phase: 'results', results: [{ questionNo: '1', groupName: '第一組', answerText: '甲' }, { questionNo: '2', groupName: null, answerText: null }] },
  },
  student: {
    prepare: { phase: 'prepare', groupName: '第一組', questions: ['1', '2'], submissions: [] },
    answer: { phase: 'answer', groupName: '第一組', questions: ['1', '2'], submissions: [{ questionNo: '1', answerText: '甲' }] },
    results: { phase: 'results', groupName: '第一組', results: [{ questionNo: '1', groupName: '第一組', answerText: '甲' }, { questionNo: '2', groupName: null, answerText: null }] },
  },
  submitted: { questionNo: '1', accepted: true },
  errors: {
    invalid: { code: 'INVALID_INPUT', message: '請檢查輸入內容', requestId: 'test-invalid' },
    duplicate: { code: 'ALREADY_ANSWERED', message: '本組已作答', requestId: 'test-duplicate' },
    busy: { code: 'BUSY', message: '目前作答人數較多，請稍後再試', requestId: 'test-busy' },
  },
} as const
