import { useEffect, useState } from 'react';
export type Submission = {
    wagerScore?:number;speedScore?:number;pendingSpeedReason?:string|null;
    questionNo: string;
    answerText: string;
    receivedAt?: number;
    wager?: number | null;
    status?: 'pending' | 'correct' | 'incorrect';
    revision?: number;
    delta?: number;
};
export type Result = {
    questionNo: string;
    groupName: string | null;
    answerText: string | null;
    /** Classroom activities: formal result state and whether any group submitted. */
    state?: 'pending' | 'correct' | 'none';
    submitted?: boolean;
};
export type Round = {
    questionNo: string;
    ordinal: number;
    status: 'pending' | 'open' | 'closed';
    revision: number;
    openedAt: number | null;
    priorityUntil: number | null;
    closedAt: number | null;
    eligible?: boolean;
    eligibleGroups?: string[];
};
export type ScoreEntry = {
    questionNo: string;
    revision: number;
    delta: number;
    createdAt: number;
};
export type Unit={id:string;kind:string;ordinal:number;status:string;revision:number;openedAt:number|null;priorityUntil:number|null;questionNos:string[];eligible?:boolean;wagerEnabled?:boolean;deadlineAt?:number|null};
export type View = {
    rulesVersion?:string;rulesEdition?:1|2;viewerRole?:'owner'|'assistant';priorityEnabled?:boolean;syncAfterClose?:boolean;publicVersion?:number;openingMode?:string;publicScoresEnabled?:boolean;wagerScore?:number;speedScore?:number;
    exportStatus?:string;exportOperationId?:string|null;
    resolvedResults?:{questionNo:string;state:string;originalFirst:string|null;winner:string|null}[];
    activityRevision?:number;durationSeconds?:number|null;profile?:'base'|'extended';units?:Unit[];currentUnit?:Unit;deadlineAt?:number|null;resultRevision?:number;submissionVersions?:{questionNo:string;submissionRevision:number}[];
    mode?: 'legacy' | 'scoring-priority';
    totalScore?: number;
    scoreEntries?: ScoreEntry[];
    rounds?: Round[];
    currentRound?: Round;
    phase: 'prepare' | 'answer' | 'results';
    questions: string[];
    groups?: {
        wagerScore?:number;speedScore?:number;credentialRevision?:number;
        id: string;
        name: string;
        submissions: Submission[];
        totalScore?: number;
        missStreak?: number;
    }[];
    submissions?: Submission[];
    results?: Result[];
};
export function useActivityView(role: 'teacher' | 'student', id?: string) {
    const [view, setView] = useState<View>();
    const [error, setError] = useState('');
    const [timeSync, setTimeSync] = useState({ epoch: Date.now(), monotonic: performance.now() });
    const [unauthorized, setUnauthorized] = useState(false);
    useEffect(() => {
        setView(undefined);
        setError('');
        setUnauthorized(false);
        if (!id)
            return;
        const controller = new AbortController();
        let etag: string | null = null;
        let interval: ReturnType<typeof setTimeout> | undefined;
        let delay = 500;
        async function update() {
            try {
                const response = await fetch(`/${role}/activities/${id}/view`, {
                    headers: etag ? { 'If-None-Match': etag } : {},
                    cache: 'no-cache', signal: controller.signal,
                });
                if (controller.signal.aborted)
                    return;
                const epoch = Number(response.headers.get('X-Server-Time'));
                if (Number.isFinite(epoch) && epoch > 0)
                    setTimeSync({ epoch, monotonic: performance.now() });
                if (response.status !== 304) {
                    if (!response.ok) {
                        const problem = await response.json().catch(() => ({}));
                        if (response.status === 401 || response.status === 403 || response.status === 404) {
                            if (!controller.signal.aborted) {
                                setView(undefined);
                                setUnauthorized(true);
                                setError(problem.message ?? '請重新加入活動');
                            }
                            return;
                        }
                        throw new Error();
                    }
                    const next = await response.json() as View;
                    if (controller.signal.aborted)
                        return;
                    etag = response.headers.get('etag');
                    setView(next);
                }
                setError('');
                delay = 500;
            }
            catch {
                if (controller.signal.aborted)
                    return;
                setError('暫時無法更新活動，正在重試');
                delay = Math.min(delay * 2, 2000);
            }
            interval = setTimeout(() => { void update(); }, delay + Math.floor(Math.random() * 101) - 50);
        }
        void update();
        return () => { controller.abort(); clearTimeout(interval); };
    }, [role, id]);
    return { view, error, timeSync, unauthorized };
}
