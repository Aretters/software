export class AuthBusy extends Error {
}
export class AuthLimits {
    private running = 0;
    private waiting: (() => void)[] = [];
    private sources = new Map<string, number>();
    private window = 0;
    allowed(ip: string) {
        const now = Date.now();
        if (now >= this.window) {
            this.window = now + 60000;
            this.sources.clear();
        }
        if (!this.sources.has(ip) && this.sources.size >= 2000)
            return false;
        const n = this.sources.get(ip) ?? 0;
        if (n >= 10)
            return false;
        this.sources.set(ip, n + 1);
        return true;
    }
    async compute<T>(fn: () => Promise<T>): Promise<T> {
        if (this.running >= 2) {
            if (this.waiting.length >= 8)
                throw new AuthBusy('嘗試次數過多，請稍後再試');
            await new Promise<void>(resolve => this.waiting.push(resolve));
        }
        else
            this.running++;
        try {
            return await fn();
        }
        finally {
            const next = this.waiting.shift();
            if (next)
                next();
            else
                this.running--;
        }
    }
}

/** Separate password pool so student guesses cannot exhaust teacher login work. */
export class GroupAuthLimits extends AuthLimits {
    private failures = new Map<string, { count: number; until: number }>();
    private failWindow = 0;
    private readonly clock: () => number;
    constructor(clock: () => number = Date.now) { super(); this.clock = clock; }
    canAttempt(ip: string, activity: string, group: string) {
        const now = this.clock();
        if (now >= this.failWindow) { this.failures.clear(); this.failWindow = now + 60_000; }
        const entry = this.failures.get(JSON.stringify([ip, activity, group]));
        return entry ? entry.count < 10 : this.failures.size < 2000;
    }
    failed(ip: string, activity: string, group: string) {
        if (!this.canAttempt(ip, activity, group)) return;
        const key = JSON.stringify([ip, activity, group]);
        const prior = this.failures.get(key);
        this.failures.set(key, { count: (prior?.count ?? 0) + 1, until: this.failWindow });
    }
}
