import { isIP } from 'node:net'

export type LocalDeployment = {
  mode: 'local'
  teacherPort: number
  studentPort: number
  studentHost: string
}
export type CloudDeployment = {
  mode: 'cloud'
  origin: URL
  port: number
}
export type DeploymentConfig = LocalDeployment | CloudDeployment
type Env = Record<string, string | undefined>

function port(env: Env, name: string, fallback: number, min = 1024) {
  const value = Number(env[name] ?? fallback)
  if (!Number.isInteger(value) || value < min || value > 65535) throw new Error(`${name} 必須是 ${min} 至 65535 的連接埠`)
  return value
}

function publicOrigin(raw: string) {
  let origin: URL
  try { origin = new URL(raw) }
  catch { throw new Error('PUBLIC_ORIGIN 必須是完整網址，例如 https://my-buzzer.azurewebsites.net') }
  if (origin.protocol !== 'https:') throw new Error('PUBLIC_ORIGIN 必須使用 https://')
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash || raw.trim().replace(/\/$/, '') !== origin.origin) {
    throw new Error('PUBLIC_ORIGIN 只能包含 https://主機名稱，不可有路徑、查詢字串或帳密')
  }
  return origin
}

/** 未設定 PUBLIC_ORIGIN 時維持原本的本機雙入口模式。 */
export function readDeployment(env: Env = process.env): DeploymentConfig {
  const raw = env.PUBLIC_ORIGIN?.trim()
  if (raw) {
    // Azure App Service 透過 PORT（或 WEBSITES_PORT）告知要監聽的連接埠。
    const name = env.PORT ? 'PORT' : 'WEBSITES_PORT'
    return { mode: 'cloud', origin: publicOrigin(raw), port: port(env, name, 8080, 1) }
  }
  const studentHost = env.STUDENT_HOST ?? '127.0.0.1'
  if (!isIP(studentHost) || studentHost === '0.0.0.0' || studentHost === '::') {
    throw new Error('STUDENT_HOST 必須是明確的本機或教室區網 IP')
  }
  return {
    mode: 'local',
    teacherPort: port(env, 'TEACHER_PORT', 4173),
    studentPort: port(env, 'STUDENT_PORT', 4174),
    studentHost,
  }
}
