import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, result) => error ? reject(error) : resolve(result)));
export async function hashPassword(password: string) {
    const salt = randomBytes(16);
    const hash = await derive(password, salt) as Buffer;
    return `scrypt:${salt.toString('hex')}:${hash.toString('hex')}`;
}
export async function checkPassword(password: string, hash: string) {
    const match = /^scrypt:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(hash);
    const salt = Buffer.from(match?.[1] ?? '00'.repeat(16), 'hex');
    const actual = await derive(password, salt) as Buffer;
    const expected = Buffer.from(match?.[2] ?? '00'.repeat(64), 'hex');
    return timingSafeEqual(actual, expected) && Boolean(match);
}
