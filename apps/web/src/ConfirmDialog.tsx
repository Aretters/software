/** Shared deletion confirmation (OpenSpec parity): a modal window, 取消 has the default focus, Escape or the backdrop cancels. */
export function ConfirmDialog({title,message,confirmText='確認刪除',busy=false,error,onConfirm,onCancel}:{title:string;message:string;confirmText?:string;busy?:boolean;error?:string;onConfirm:()=>void;onCancel:()=>void}){
  return <div className="confirm-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!busy)onCancel()}}>
    <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message" onKeyDown={e=>{if(e.key==='Escape'&&!busy)onCancel()}}>
      <h2 id="confirm-title">{title}</h2>
      <p id="confirm-message">{message}</p>
      {error&&<p role="alert">{error}</p>}
      <div className="confirm-actions">
        <button type="button" className="secondary" autoFocus onClick={onCancel} disabled={busy}>取消</button>
        <button type="button" className="danger" onClick={onConfirm} disabled={busy}>{busy?'處理中…':confirmText}</button>
      </div>
    </div>
  </div>
}
