import { Worker } from 'node:worker_threads';
type BindValue = string | number | null;
export type Statement = {
    sql: string;
    params?: BindValue[];
    mode?: 'run' | 'get' | 'all';
    expectChanges?: number;
};
type Reply = {
    id: number;
    result?: unknown[];
    error?: string;
};
export class ClassroomDatabase {
    private readonly worker: Worker;
    private readonly pending = new Map<number, {
        resolve: (result: unknown[]) => void;
        reject: (error: Error) => void;
    }>();
    private nextId = 0;
    private stopped = false;
    private stopMessage = '資料庫工作程序已停止';
    /** exclusive：雲端網路檔案系統上避免 WAL 共享記憶體檔，單一程序獨占資料庫。 */
    constructor(path: string, options: { exclusive?: boolean } = {}) {
        if (/^(?:[\\/]{2}|file:)/i.test(path)) {
            throw new Error('資料庫須使用本機路徑');
        }
        this.worker = new Worker(new URL('./worker.ts', import.meta.url), { workerData: { path, exclusive: options.exclusive === true } });
        this.worker.on('message', ({ id, result, error }: Reply) => {
            const request = this.pending.get(id);
            if (!request)
                return;
            this.pending.delete(id);
            if (error)
                request.reject(new Error(error));
            else
                request.resolve(result ?? []);
        });
        this.worker.on('error', (error) => {
            if (error instanceof Error && error.message.includes('資料庫遷移版本不符'))
                this.stopMessage = '資料庫遷移版本不符，請恢復正確版本';
            this.failPending();
        });
        this.worker.on('exit', () => this.failPending());
    }
    private failPending() {
        this.stopped = true;
        for (const request of this.pending.values())
            request.reject(new Error(this.stopMessage));
        this.pending.clear();
    }
    execute<T extends unknown[] = unknown[]>(statements: Statement[], transaction = false): Promise<T> {
        if (this.stopped)
            return Promise.reject(new Error(this.stopMessage));
        const id = ++this.nextId;
        return new Promise<T>((resolve, reject) => {
            this.pending.set(id, { resolve: (result) => resolve(result as T), reject });
            try {
                this.worker.postMessage({ id, statements, transaction });
            }
            catch {
                this.pending.delete(id);
                reject(new Error('無法排程資料庫操作'));
            }
        });
    }
    operation<T>(operation: string, payload: Record<string, unknown>): Promise<T> {
        if (this.stopped)
            return Promise.reject(new Error(this.stopMessage));
        const id = ++this.nextId;
        return new Promise<T>((resolve, reject) => {
            this.pending.set(id, { resolve: result => resolve(result[0] as T), reject });
            try {
                this.worker.postMessage({ id, operation, payload });
            }
            catch {
                this.pending.delete(id);
                reject(new Error('無法排程資料庫操作'));
            }
        });
    }
    async close() {
        if (this.stopped) {
            await this.worker.terminate();
            return;
        }
        const exited = new Promise<void>(resolve => this.worker.once('exit', () => resolve()));
        try {
            await this.operation('__close', {});
            await exited;
        }
        finally {
            this.failPending();
        }
    }
}
