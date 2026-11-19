import Fastify, { type FastifyInstance } from 'fastify'

type Bindings = {
  teacherPort: number
  studentPort: number
  studentHost: string
}
type Role = 'teacher' | 'student'

function makeEntry(role: Role, host: string, port: number) {
  const app = Fastify({
    logger: false,
    bodyLimit: 4096,
    requestTimeout: 5000,
    connectionTimeout: 5000,
    maxRequestsPerSocket: 500,
  })
  const address = host.includes(':') ? `[${host}]` : host
  const authority = `${address}:${port}`
  app.addHook('onRequest', async (request, reply) => {
    const sendError = (status: number, code: string, message: string) =>
      reply.code(status).send({ code, message, requestId: request.id })
    if (request.headers.host !== authority) {
      return sendError(403, 'INVALID_HOST', '請使用活動提供的網址')
    }
    const path = request.url.split('?')[0]
    if (path === (role === 'teacher' ? '/student' : '/teacher') ||
        path.startsWith(role === 'teacher' ? '/student/' : '/teacher/')) {
      return sendError(403, 'WRONG_ENTRY', '請使用對應角色的入口')
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      if (request.headers.origin !== `http://${authority}`) {
        return sendError(403, 'INVALID_ORIGIN', '請從活動頁面送出')
      }
      if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) {
        return sendError(415, 'JSON_REQUIRED', '請使用 JSON 格式送出')
      }
    }
  })
  app.setErrorHandler((error, request, reply) => {
    const code = (error as { statusCode?: unknown } | null)?.statusCode
    const status = typeof code === 'number' && code >= 400 && code < 500 ? code : 500
    const message = status === 413 ? '輸入資料太大' : status === 500 ? '伺服器處理失敗' : '輸入內容格式不正確'
    reply.code(status).send({ code: `HTTP_${status}`, message, requestId: request.id })
  })
  return app
}

/**
 * 雲端模式：單一 Fastify 同時服務 /teacher* 與 /student*，HTTPS 由前端（Azure）終止。
 * 回傳的 teacher 與 student 指向同一個 instance，既有路由註冊函式不需修改。
 */
export function createCloudEntry(config: { origin: URL; port: number }, register?: (entries: {
  teacher: FastifyInstance
  student: FastifyInstance
}) => void) {
  const app = Fastify({
    logger: false,
    bodyLimit: 4096,
    requestTimeout: 5000,
    connectionTimeout: 5000,
    maxRequestsPerSocket: 500,
    trustProxy: true,
  })
  const { host, origin } = config.origin
  app.addHook('onRequest', async (request, reply) => {
    const sendError = (status: number, code: string, message: string) =>
      reply.code(status).send({ code, message, requestId: request.id })
    const path = request.url.split('?')[0]
    // 健康檢查可能使用平台內部 Host，回應不含任何資料。
    if (path === '/healthz' && request.method === 'GET') return
    if (request.headers.host !== host) return sendError(403, 'INVALID_HOST', '請使用活動提供的網址')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      if (request.headers.origin !== origin) return sendError(403, 'INVALID_ORIGIN', '請從活動頁面送出')
      if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) {
        return sendError(415, 'JSON_REQUIRED', '請使用 JSON 格式送出')
      }
    }
  })
  app.setErrorHandler((error, request, reply) => {
    const code = (error as { statusCode?: unknown } | null)?.statusCode
    const status = typeof code === 'number' && code >= 400 && code < 500 ? code : 500
    const message = status === 413 ? '輸入資料太大' : status === 500 ? '伺服器處理失敗' : '輸入內容格式不正確'
    reply.code(status).send({ code: `HTTP_${status}`, message, requestId: request.id })
  })
  app.get('/healthz', async () => ({ ok: true }))
  register?.({ teacher: app, student: app })
  return {
    teacher: app,
    student: app,
    async listen() { await app.listen({ host: '0.0.0.0', port: config.port }) },
    async close() { await app.close() },
  }
}

export function createEntries(config: Bindings, register?: (entries: {
  teacher: FastifyInstance
  student: FastifyInstance
}) => void) {
  const teacherHost = '127.0.0.1'
  const teacher = makeEntry('teacher', teacherHost, config.teacherPort)
  const student = makeEntry('student', config.studentHost, config.studentPort)
  register?.({ teacher, student })
  return {
    teacher,
    student,
    async listen() {
      try {
        await teacher.listen({ host: teacherHost, port: config.teacherPort })
        await student.listen({ host: config.studentHost, port: config.studentPort })
      } catch (error) {
        await Promise.allSettled([teacher.close(), student.close()])
        throw error
      }
    },
    async close() {
      await Promise.all([teacher.close(), student.close()])
    },
  }
}
