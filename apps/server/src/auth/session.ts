import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { FastifyRequest } from 'fastify'
import type { ClassroomDatabase } from '../db/writer.ts'

const deriveKey = promisify(scrypt)
export const sessionSeconds = 8 * 60 * 60
type Role = 'teacher' | 'student'
export type Session = { role: Role; activity_id: string | null; group_id: string | null; teacher_id?: string | null; token_hash?: string }

export function cookieName(role: Role) {
  return `buzzer_${role}`
}

export function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export function createToken() {
  const token = randomBytes(32).toString('hex')
  return { token, hash: tokenHash(token), expires: Date.now() + sessionSeconds * 1000 }
}

let secureCookies = false

/** 雲端模式（HTTPS）時加上 Secure；本機 http 模式維持原樣。 */
export function configureCookies(options: { secure: boolean }) {
  secureCookies = options.secure
}

export function cookieSecure() {
  return secureCookies
}

export function cookie(role: Role, token: string) {
  return `${cookieName(role)}=${token}; HttpOnly; SameSite=Strict; Path=/${role}; Max-Age=${sessionSeconds}${secureCookies ? '; Secure' : ''}`
}

export function clearCookie(role: Role) {
  return `${cookieName(role)}=; HttpOnly; SameSite=Strict; Path=/${role}; Max-Age=0${secureCookies ? '; Secure' : ''}`
}

export async function getSession(db: ClassroomDatabase, request: FastifyRequest, role: Role) {
  const hash = requestTokenHash(request, role)
  if (!hash) return undefined
  const [session] = await db.execute<[Session | undefined]>([{
    sql: `SELECT role, activity_id, group_id, teacher_id, token_hash FROM session WHERE token_hash = ? AND role = ? AND expires_at > ? AND (role='student' OR EXISTS(SELECT 1 FROM teacher t WHERE t.id=teacher_id AND t.state='active')) AND (role<>'student' OR NOT EXISTS(SELECT 1 FROM activity_rules r WHERE r.activity_id=session.activity_id) OR EXISTS(SELECT 1 FROM student_session_guard g JOIN group_credential c ON c.activity_id=session.activity_id AND c.group_id=session.group_id WHERE g.token_hash=session.token_hash AND g.credential_revision=c.credential_revision))`,
    params: [hash, role, Date.now()],
    mode: 'get',
  }])
  return session
}

export async function verifyTeacher(
  auth: { username: string; passwordHash: string },
  username: string,
  password: string,
) {
  const match = /^scrypt:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(auth.passwordHash)
  if (!match || !auth.username) return false
  const derived = await deriveKey(password, Buffer.from(match[1], 'hex'), 64) as Buffer
  return timingSafeEqual(derived, Buffer.from(match[2], 'hex')) && username === auth.username
}

export function requestTokenHash(request: FastifyRequest, role: Role) {
 const token=request.headers.cookie?.split(';').map(p=>p.trim()).find(p=>p.startsWith(cookieName(role)+'='))?.slice(cookieName(role).length+1)
 return token && /^[a-f0-9]{64}$/.test(token)?tokenHash(token):undefined
}
