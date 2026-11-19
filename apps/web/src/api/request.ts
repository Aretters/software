async function send<T>(method: 'POST' | 'PUT', path: string, body: object): Promise<T> {
    const response = await fetch(path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        credentials: 'same-origin',
    });
    const result = await response.json().catch(() => undefined);
    if (!response.ok)
        throw new Error(typeof result?.message === 'string' ? result.message : '伺服器暫時無法處理，請稍後再試');
    return result as T;
}
export function errorMessage(error: unknown) {
    return error instanceof Error && error.message !== 'Failed to fetch' ? error.message : '無法連上服務，請確認網路後重試';
}
export async function get<T>(path: string): Promise<T> {
    const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
    const result = await response.json().catch(() => undefined);
    if (!response.ok)
        throw new Error(result?.message ?? '請重新登入或稍後重試');
    return result as T;
}
export const post = <T>(path: string, body: object) => send<T>('POST', path, body);
export const put = <T>(path: string, body: object) => send<T>('PUT', path, body);
