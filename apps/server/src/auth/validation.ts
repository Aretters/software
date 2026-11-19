export function record(value: unknown, keys: string[]) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return undefined;
    const body = value as Record<string, unknown>;
    return Object.keys(body).some(key => !keys.includes(key)) ? undefined : body;
}
export function textName(value: unknown, max: number) {
    if (typeof value !== 'string')
        return undefined;
    const name = value.trim();
    return !name || Array.from(name).length > max || /[\p{Cc}]/u.test(name) ? undefined : name;
}
export function username(value: unknown) { return typeof value === 'string' && /^[A-Za-z0-9_]{3,32}$/.test(value) ? value.toLowerCase() : undefined; }
export function passwordValid(value: unknown): value is string { return typeof value === 'string' && Array.from(value).length >= 8 && Array.from(value).length <= 128; }
export const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
