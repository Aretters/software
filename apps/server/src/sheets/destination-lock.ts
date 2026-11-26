import type Database from 'better-sqlite3'

const bad=(code:string):never=>{throw Error('DOMAIN:'+code)}
export function destination(db:Database.Database,id:string){
 const row=db.prepare('SELECT spreadsheet_id AS spreadsheetId,sheet_id AS sheetId FROM activity WHERE id=?').get(id) as {spreadsheetId:string|null;sheetId:number|null}|undefined
 if(!row)return bad('NOT_FOUND')
 if(!row.spreadsheetId||row.sheetId===null)return bad('MAPPING_REQUIRED')
 return {spreadsheetId:row.spreadsheetId,sheetId:row.sheetId}
}

/** Persistent barriers track both historical exporters. Never infer completion from elapsed time. */
export function syncDestinationBlockers(db:Database.Database){
 db.prepare(`DELETE FROM sheet_destination_blocker WHERE
  (source_kind='verified_export' AND EXISTS(SELECT 1 FROM verified_export e WHERE e.operation_id=source_id AND e.status IN ('success','failed'))) OR
  (source_kind='export_attempt' AND EXISTS(SELECT 1 FROM export_attempt e WHERE e.id=source_id AND e.status IN ('success','failed')))` ).run()
 for(const [kind,table,key] of [['verified_export','verified_export','operation_id'],['export_attempt','export_attempt','id']] as const){
  db.prepare(`INSERT INTO sheet_destination_blocker(spreadsheet_id,sheet_id,source_kind,source_id,reason)
   SELECT a.spreadsheet_id,a.sheet_id,?,e.${key},e.status FROM ${table} e JOIN activity a ON a.id=e.activity_id
   WHERE e.status IN ('pending','unknown') AND a.spreadsheet_id IS NOT NULL AND a.sheet_id IS NOT NULL
   ON CONFLICT(spreadsheet_id,sheet_id,source_kind,source_id) DO UPDATE SET reason=excluded.reason`).run(kind)
 }
}

/** Caller holds the writer transaction; reservation and operation claim share this boundary. */
export function assertDestinationAvailable(db:Database.Database,id:string){
 const target=destination(db,id)
 syncDestinationBlockers(db)
 const reservation=db.prepare('SELECT owner_activity_id FROM sheet_destination_reservation WHERE spreadsheet_id=? AND sheet_id=? AND released_at IS NULL').get(target.spreadsheetId,target.sheetId) as {owner_activity_id:string}|undefined
 if(reservation&&reservation.owner_activity_id!==id)return bad('DESTINATION_IN_USE')
 if(db.prepare('SELECT 1 FROM sheet_destination_blocker WHERE spreadsheet_id=? AND sheet_id=?').get(target.spreadsheetId,target.sheetId))return bad('DESTINATION_IN_USE')
 return target
}

export function reserveDestination(db:Database.Database,id:string,now=Date.now()){
 return db.transaction(()=>reserveDestinationNow(db,id,now)).immediate()
}

/** Same as reserveDestination for a caller that already holds the writer transaction (activity start). */
export function reserveDestinationNow(db:Database.Database,id:string,now=Date.now()){
  const t=assertDestinationAvailable(db,id)
  const old=db.prepare('SELECT owner_activity_id,reservation_revision,released_at FROM sheet_destination_reservation WHERE spreadsheet_id=? AND sheet_id=?').get(t.spreadsheetId,t.sheetId) as {owner_activity_id:string;reservation_revision:number;released_at:number|null}|undefined
  if(old&&old.released_at===null)return {reservationRevision:old.reservation_revision}
  const revision=(old?.reservation_revision??0)+1
  db.prepare(`INSERT INTO sheet_destination_reservation VALUES (?,?,?,?,?,NULL)
   ON CONFLICT(spreadsheet_id,sheet_id) DO UPDATE SET owner_activity_id=excluded.owner_activity_id,reservation_revision=excluded.reservation_revision,enabled_at=excluded.enabled_at,released_at=NULL`).run(t.spreadsheetId,t.sheetId,id,revision,now)
  return {reservationRevision:revision}
}

export function releaseDestination(db:Database.Database,id:string,expectedRevision:number,now=Date.now()){
 return db.transaction(()=>{
  const t=assertDestinationAvailable(db,id)
  const row=db.prepare('SELECT owner_activity_id,reservation_revision,released_at FROM sheet_destination_reservation WHERE spreadsheet_id=? AND sheet_id=?').get(t.spreadsheetId,t.sheetId) as {owner_activity_id:string;reservation_revision:number;released_at:number|null}|undefined
  if(!row||row.owner_activity_id!==id)return bad('DESTINATION_IN_USE')
  if(row.reservation_revision!==expectedRevision)return bad('VERSION_CONFLICT')
  if(row.released_at!==null)return {reservationRevision:row.reservation_revision,released:true}
  const a=db.prepare('SELECT phase FROM activity WHERE id=?').get(id) as {phase:string}
  // A paused selection remains disabled. Running or queued work must drain before explicit release.
  if(db.prepare("SELECT 1 FROM display_outbox WHERE activity_id=? AND state IN ('waiting','running')").get(id)||
   (a.phase!=='results'&&db.prepare("SELECT 1 FROM display_selection WHERE activity_id=? AND state<>'disabled'").get(id)))return bad('DISPLAY_NOT_DRAINED')
  db.prepare('UPDATE sheet_destination_reservation SET released_at=?,reservation_revision=reservation_revision+1 WHERE spreadsheet_id=? AND sheet_id=?').run(now,t.spreadsheetId,t.sheetId)
  return {reservationRevision:row.reservation_revision+1,released:true}
 }).immediate()
}
