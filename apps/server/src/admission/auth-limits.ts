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
