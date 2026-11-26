import {studentCourseSummary} from './student-course-summary.ts'
import { randomInt, randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import { domainError } from '../activity/rules.ts'
import { uuid, textName } from '../auth/validation.ts'
import { historySession, type HistorySession } from '../identity/membership.ts'
import { createWithPolicy } from '../activity/create-policy.ts'
import { deleteActivity } from '../activity/activity-delete.ts'

type Role = 'teacher' | 'student'
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Course group names match regardless of width, case and surrounding spaces. */
export function groupKey(name: string) { return name.normalize('NFKC').trim().toLowerCase() }

function account(db: Database.Database, d: Record<string, unknown>, role: Role): HistorySession {
  const session = historySession(db, d.historyHash, role, Number(d.now ?? Date.now()))
  if (!session) return domainError('ACCOUNT_LOGIN_REQUIRED')
  return session
}
const granted = (db: Database.Database, identityId: string) => Boolean(db.prepare('SELECT 1 FROM teacher_grant WHERE identity_id=?').get(identityId))
const isStaff = (db: Database.Database, identityId: string) => Boolean(db.prepare('SELECT 1 FROM course_staff WHERE identity_id=?').get(identityId))

/** The teacher row behind a Google teaching account; created on first use, without a password (Google sign-in only). */
function teacherRow(db: Database.Database, session: HistorySession) {
  const linked = db.prepare("SELECT t.id FROM teacher_identity ti JOIN teacher t ON t.id=ti.teacher_id WHERE ti.identity_id=? AND t.state='active'").get(session.identityId) as { id: string } | undefined
  if (linked) return linked.id
  const id = randomUUID(), now = Date.now(), username = `google_${session.identityId.replace(/-/g, '').slice(0, 24)}`
  db.prepare("INSERT INTO teacher(id,display_name,username_normalized,username_display,credential_source,password_hash,state,created_at) VALUES (?,?,?,?,'environment',NULL,'active',?)").run(id, (session.displayName ?? 'Google 老師').slice(0, 40), username, username, now)
  db.prepare('INSERT INTO teacher_identity VALUES (?,?,?)').run(id, session.identityId, now)
  return id
}

function courseRole(db: Database.Database, courseId: string, identityId: string): 'owner' | 'ta' | 'student' | undefined {
  const course = db.prepare('SELECT owner_identity_id FROM course WHERE id=?').get(courseId) as { owner_identity_id: string } | undefined
  if (!course) return undefined
  if (course.owner_identity_id === identityId) return 'owner'
  if (db.prepare('SELECT 1 FROM course_staff WHERE course_id=? AND identity_id=?').get(courseId, identityId)) return 'ta'
  if (db.prepare('SELECT 1 FROM course_membership WHERE course_id=? AND identity_id=? AND left_at IS NULL').get(courseId, identityId)) return 'student'
  return undefined
}
function requireOwner(db: Database.Database, courseId: unknown, session: HistorySession) {
  if (typeof courseId !== 'string' || courseRole(db, courseId, session.identityId) !== 'owner') return domainError('NOT_FOUND')
  return courseId
}

/** Course leaderboard: every registered group, published wager + speed summed over the course's activities, negatives kept. */
export function courseLeaderboard(db: Database.Database, courseId: string) {
  const rows = db.prepare(`SELECT cg.id AS groupId,cg.name AS groupName,
    COALESCE((SELECT SUM(s.wager_score+s.speed_score) FROM score_component_state s JOIN activity a ON a.id=s.activity_id
      JOIN unit_membership m ON m.activity_id=s.activity_id AND m.question_no=s.question_no
      JOIN published_unit_state p ON p.activity_id=m.activity_id AND p.unit_id=m.unit_id
      WHERE a.course_id=cg.course_id AND s.group_id=cg.id),0) AS totalScore
    FROM course_group cg WHERE cg.course_id=? ORDER BY totalScore DESC,cg.name,cg.id`).all(courseId) as { groupId: string; groupName: string; totalScore: number }[]
  return rows.map(row => ({ ...row, rank: rows.filter(other => other.totalScore > row.totalScore).length + 1 }))
}

function newCourseCode(db: Database.Database) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = Array.from({ length: 10 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
    if (!db.prepare('SELECT 1 FROM course WHERE code=?').get(code)) return code
  }
  return domainError('CODE_UNAVAILABLE')
}

export function courseOperation(db: Database.Database, kind: string, d: Record<string, unknown>): unknown {
  return db.transaction(() => {
    const role = d.role as Role
    if (role !== 'teacher' && role !== 'student') return domainError('INVALID_INPUT')
    const session = account(db, d, role), now = Number(d.now ?? Date.now())
    // Site administrators: Google account UIDs (sub) listed in ADMIN_GOOGLE_SUBS; the list itself never reaches the browser.
    const admin = Array.isArray(d.adminSubs) && d.adminSubs.includes(session.sub)
    if (kind === 'home') {
      if (role === 'student') return {
        uid: session.sub, displayName: session.displayName,
        groups: db.prepare(`SELECT c.id AS courseId,c.name AS courseName,c.code AS courseCode,g.id AS groupId,g.name AS groupName,m.membership_id AS membershipId FROM course_membership m
          JOIN course c ON c.id=m.course_id JOIN course_group g ON g.course_id=m.course_id AND g.id=m.group_id WHERE m.identity_id=? AND m.left_at IS NULL ORDER BY c.name`).all(session.identityId),
      }
      return {
        uid: session.sub, displayName: session.displayName, admin, teacher: granted(db, session.identityId),
        courses: db.prepare(`SELECT id AS courseId,name,code,'owner' AS role FROM course WHERE owner_identity_id=? UNION ALL
          SELECT c.id,c.name,c.code,'ta' FROM course_staff s JOIN course c ON c.id=s.course_id WHERE s.identity_id=? ORDER BY name`).all(session.identityId, session.identityId),
      }
    }
    if (kind === 'course-detail') {
      const courseId = String(d.courseId ?? ''), mine = courseRole(db, courseId, session.identityId)
      if (!mine || (role === 'student') !== (mine === 'student')) return domainError('NOT_FOUND')
      const course = db.prepare('SELECT id,name,code FROM course WHERE id=?').get(courseId) as { id: string; name: string; code: string }
      const activities = db.prepare('SELECT id AS activityId,name,activity_code AS activityCode,phase FROM activity WHERE course_id=? ORDER BY rowid DESC').all(courseId)
      const leaderboard = courseLeaderboard(db, courseId)
      if (mine === 'student') {
        // OpenSpec parity: a teaching account (granted teacher, administrator, or any course's owner or assistant) cannot read the course leaderboard as a student.
        const teaching = admin || granted(db, session.identityId) || isStaff(db, session.identityId) || Boolean(db.prepare('SELECT 1 FROM course WHERE owner_identity_id=?').get(session.identityId))
        const member = db.prepare('SELECT m.membership_id AS membershipId,g.id AS groupId,g.name AS groupName FROM course_membership m JOIN course_group g ON g.course_id=m.course_id AND g.id=m.group_id WHERE m.course_id=? AND m.identity_id=? AND m.left_at IS NULL').get(courseId, session.identityId) as {membershipId:string;groupId:string;groupName:string} | undefined
        if(!member)return domainError('NOT_FOUND')
        const mySummary=studentCourseSummary(db,courseId,member.groupId,member.membershipId)
        return { course, role: mine, myGroup: member, activities, leaderboard: teaching ? null : leaderboard, mySummary }
      }
      return {
        course, role: mine, activities, leaderboard,
        groups: db.prepare('SELECT g.id,g.name,(SELECT COUNT(*) FROM course_membership m WHERE m.course_id=g.course_id AND m.group_id=g.id AND m.left_at IS NULL) AS memberCount FROM course_group g WHERE g.course_id=? ORDER BY g.name').all(courseId),
        staff: db.prepare('SELECT i.sub AS uid,i.display_name AS displayName FROM course_staff s JOIN google_identity i ON i.id=s.identity_id WHERE s.course_id=? ORDER BY s.added_at').all(courseId),
      }
    }
    if (role === 'teacher') {
      if (kind === 'grant-teacher') {
        if (!admin) return domainError('ADMIN_REQUIRED')
        const target = db.prepare('SELECT id FROM google_identity WHERE sub=?').get(String(d.uid ?? '')) as { id: string } | undefined
        if (!target) return domainError('ACCOUNT_UNKNOWN')
        db.prepare('INSERT INTO teacher_grant VALUES (?,?,?) ON CONFLICT DO NOTHING').run(target.id, session.sub, now)
        return { granted: true, uid: d.uid }
      }
      if (kind === 'teacher-session') {
        if (!granted(db, session.identityId) && !isStaff(db, session.identityId)) return domainError('TEACHER_GRANT_REQUIRED')
        if (typeof d.tokenHash !== 'string' || typeof d.expires !== 'number') return domainError('INVALID_INPUT')
        const teacherId = teacherRow(db, session)
        db.prepare("INSERT INTO session(token_hash,role,expires_at,teacher_id) VALUES (?,'teacher',?,?)").run(d.tokenHash, d.expires, teacherId)
        return { teacherId }
      }
      if (kind === 'course-create') {
        if (!granted(db, session.identityId)) return domainError('TEACHER_GRANT_REQUIRED')
        const name = textName(d.name, 80)
        if (!name) return domainError('INVALID_INPUT')
        const id = randomUUID(), code = newCourseCode(db)
        db.prepare('INSERT INTO course VALUES (?,?,?,?,?,?)').run(id, code, name, session.identityId, teacherRow(db, session), now)
        return { courseId: id, name, code }
      }
      if (kind === 'course-add-ta' || kind === 'course-remove-ta') {
        const courseId = requireOwner(db, d.courseId, session)
        const target = db.prepare('SELECT id FROM google_identity WHERE sub=?').get(String(d.uid ?? '')) as { id: string } | undefined
        if (!target) return domainError('ACCOUNT_UNKNOWN')
        if (target.id === session.identityId) return domainError('INVALID_INPUT')
        if (kind === 'course-add-ta') db.prepare('INSERT INTO course_staff VALUES (?,?,\'ta\',?) ON CONFLICT DO NOTHING').run(courseId, target.id, now)
        else db.prepare('DELETE FROM course_staff WHERE course_id=? AND identity_id=?').run(courseId, target.id)
        return { ok: true }
      }
      if (kind === 'course-group-reset') {
        const courseId = requireOwner(db, d.courseId, session)
        if (typeof d.newHash !== 'string' || !/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(d.newHash)) return domainError('INVALID_INPUT')
        const changed = db.prepare('UPDATE course_group SET scrypt_hash=?,credential_revision=credential_revision+1,updated_at=? WHERE course_id=? AND id=?').run(d.newHash, now, courseId, String(d.groupId ?? '')).changes
        if (!changed) return domainError('NOT_FOUND')
        return { reset: true }
      }
      if (kind === 'course-activity-create') {
        const courseId = requireOwner(db, d.courseId, session)
        const actor = d.actor as { teacher_id?: string; token_hash?: string } | undefined
        if (!actor?.teacher_id || actor.teacher_id !== teacherRow(db, session)) return domainError('LOGIN_REQUIRED')
        return createWithPolicy(db, { actor, body: { name: d.name, requestId: d.requestId } }, courseId)
      }
      if (kind === 'course-delete') {
        const courseId = requireOwner(db, d.courseId, session)
        if (d.confirmed !== true) return domainError('CONFIRM_REQUIRED')
        const actor = d.actor as { teacher_id?: string; token_hash?: string } | undefined
        for (const activity of db.prepare('SELECT id,name FROM activity WHERE course_id=?').all(courseId) as { id: string; name: string }[]) deleteActivity(db, { id: activity.id, requestId: randomUUID(), confirmed: true, actor, time: now })
        db.prepare('DELETE FROM course_session WHERE membership_id IN (SELECT membership_id FROM course_membership WHERE course_id=?)').run(courseId)
        for (const table of ['course_membership', 'course_group', 'course_staff']) db.prepare(`DELETE FROM ${table} WHERE course_id=?`).run(courseId)
        db.prepare('DELETE FROM course WHERE id=?').run(courseId)
        return { deleted: true }
      }
      return domainError('NOT_FOUND')
    }
    // Student account operations.
    if (kind === 'group-create' || kind === 'group-join') {
      const course = db.prepare('SELECT id FROM course WHERE code=?').get(String(d.courseCode ?? '').trim().toUpperCase()) as { id: string } | undefined
      if (!course) return domainError('COURSE_NOT_FOUND')
      if (db.prepare('SELECT 1 FROM course_membership WHERE course_id=? AND identity_id=? AND left_at IS NULL').get(course.id, session.identityId)) return domainError('ALREADY_IN_GROUP')
      const name = textName(d.groupName, 40)
      if (!name) return domainError('INVALID_INPUT')
      const existing = db.prepare('SELECT id,credential_revision FROM course_group WHERE course_id=? AND name_key=?').get(course.id, groupKey(name)) as { id: string; credential_revision: number } | undefined
      let groupId: string
      if (kind === 'group-create') {
        if (existing) return domainError('GROUP_EXISTS')
        if (typeof d.newHash !== 'string' || !/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(d.newHash)) return domainError('INVALID_INPUT')
        groupId = randomUUID()
        db.prepare('INSERT INTO course_group VALUES (?,?,?,?,?,1,?,?)').run(course.id, groupId, name, groupKey(name), d.newHash, now, now)
      } else {
        if (!existing) return domainError('GROUP_NOT_FOUND')
        if (d.verifiedGroupId !== existing.id || d.verifiedRevision !== existing.credential_revision) return domainError('GROUP_PASSWORD_INCORRECT')
        groupId = existing.id
      }
      const membershipId = randomUUID()
      db.prepare('INSERT INTO course_membership VALUES (?,?,?,?,?,NULL)').run(membershipId, course.id, groupId, session.identityId, now)
      return { courseId: course.id, groupId, groupName: name, membershipId }
    }
    if (kind === 'group-leave') {
      if (!uuid(d.membershipId)) return domainError('INVALID_INPUT')
      // Only the exact current membership: a retried or stale request cannot remove a newer one.
      const changed = db.prepare('UPDATE course_membership SET left_at=? WHERE membership_id=? AND course_id=? AND identity_id=? AND left_at IS NULL').run(now, d.membershipId, String(d.courseId ?? ''), session.identityId).changes
      if (!changed) return domainError('NOT_FOUND')
      db.prepare('DELETE FROM session WHERE token_hash IN (SELECT token_hash FROM course_session WHERE membership_id=?)').run(d.membershipId)
      return { left: true }
    }
    if (kind === 'enter-activity') {
      const activity = db.prepare('SELECT id,course_id,phase FROM activity WHERE id=?').get(String(d.activityId ?? '')) as { id: string; course_id: string | null; phase: string } | undefined
      if (!activity?.course_id) return domainError('NOT_FOUND')
      const member = db.prepare('SELECT m.membership_id,g.id,g.name,g.name_key,g.scrypt_hash FROM course_membership m JOIN course_group g ON g.course_id=m.course_id AND g.id=m.group_id WHERE m.course_id=? AND m.identity_id=? AND m.left_at IS NULL').get(activity.course_id, session.identityId) as { membership_id: string; id: string; name: string; name_key: string; scrypt_hash: string } | undefined
      if (!member) return domainError('NOT_FOUND')
      if (typeof d.tokenHash !== 'string' || typeof d.expires !== 'number') return domainError('INVALID_INPUT')
      // The course group is this activity's group: same id in every activity of the course.
      if (!db.prepare('SELECT 1 FROM activity_group WHERE activity_id=? AND id=?').get(activity.id, member.id)) {
        if (activity.phase === 'results') return domainError('JOIN_CLOSED')
        db.prepare('INSERT INTO activity_group VALUES (?,?,?,?)').run(activity.id, member.id, member.name, member.name_key)
        db.prepare('INSERT INTO group_credential VALUES (?,?,?,1,?,?,NULL)').run(activity.id, member.id, member.scrypt_hash, now, now)
        db.prepare('UPDATE activity_rules SET public_version=public_version+1 WHERE activity_id=? AND public_scores_enabled=1').run(activity.id)
      }
      const revision = (db.prepare('SELECT credential_revision AS r FROM group_credential WHERE activity_id=? AND group_id=?').get(activity.id, member.id) as { r: number }).r
      db.prepare("INSERT INTO session(token_hash,role,expires_at,activity_id,group_id) VALUES (?,'student',?,?,?)").run(d.tokenHash, d.expires, activity.id, member.id)
      const localGeneration = randomUUID()
      db.prepare('INSERT INTO student_session_guard VALUES (?,?,?)').run(d.tokenHash, revision, localGeneration)
      db.prepare('INSERT INTO course_session VALUES (?,?,?)').run(d.tokenHash, session.identityId, member.membership_id)
      // Course activities appear in the account's history automatically.
      db.prepare('INSERT INTO identity_membership VALUES (?,?,?,?,?,?,NULL) ON CONFLICT(identity_id,activity_id,group_id) DO NOTHING').run(randomUUID(), session.identityId, activity.id, member.id, now, revision)
      return { activityId: activity.id, groupId: member.id, groupName: member.name, localGeneration, rulesVersion: 'classroom-v1', mode: 'scoring-priority' }
    }
    return domainError('NOT_FOUND')
  }).immediate()
}
