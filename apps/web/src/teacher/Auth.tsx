import { useState, useRef, type FormEvent } from 'react';
import { post, errorMessage } from '../api/request';
export type Teacher = {
    id: string;
    displayName: string;
    username: string;
};
export function Auth({ onSignedIn }: {
    onSignedIn: (teacher: Teacher) => void;
}) {
    const [register, setRegister] = useState(false), [account, setAccount] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
    const running = useRef(false);
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (running.current)
            return;
        const element = event.currentTarget, form = new FormData(element);
        const username = String(form.get('username') ?? ''), password = String(form.get('password') ?? '');
        setAccount(username);
        setError('');
        setNotice('');
        const displayName = String(form.get('displayName') ?? '').trim(), confirmPassword = String(form.get('confirmPassword') ?? '');
        if (!/^[A-Za-z0-9_]{3,32}$/.test(username) || Array.from(password).length < 8 || Array.from(password).length > 128) {
            setError('帳號需 3 至 32 個英數字或底線，密碼需 8 至 128 字');
            element.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(i => i.value = '');
            return;
        }
        if (register && (!displayName || Array.from(displayName).length > 40 || /[\p{Cc}]/u.test(displayName) || password !== confirmPassword)) {
            setError('請填寫 1 至 40 字的姓名，並確認兩次密碼相同');
            element.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(i => i.value = '');
            return;
        }
        running.current = true;
        setBusy(true);
        try {
            if (register) {
                await post('/teacher/register', { displayName, username, password, confirmPassword });
                setRegister(false);
                setNotice('註冊成功，請登入');
            }
            else {
                const result = await post<{
                    teacher: Teacher;
                }>('/teacher/login', { username, password });
                onSignedIn(result.teacher);
            }
        }
        catch (e) {
            setError(errorMessage(e));
        }
        finally {
            element.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(i => i.value = '');
            setBusy(false);
            running.current = false;
        }
    }
    return <div className="teacher-auth">
  <div className="auth-tabs" aria-label="老師身分"><button type="button" className={!register ? '' : 'secondary'} disabled={busy} onClick={() => { setRegister(false); setError(''); setNotice(''); }}>登入帳號</button><button type="button" className={register ? '' : 'secondary'} disabled={busy} onClick={() => { setRegister(true); setError(''); setNotice(''); }}>建立帳號</button></div>
  <form key={String(register)} onSubmit={submit} noValidate>
   <h2>{register ? '建立老師帳號' : '老師登入'}</h2>
   <p className="muted">{register ? '在此電腦建立老師身分，註冊後登入即可準備課堂。' : '登入後可建立課堂活動，或繼續自己的活動。'}</p>
   {register && <label>姓名<input name="displayName" autoComplete="name"/><small>去除前後空白後 1 至 40 字</small></label>}
   <label>帳號<input name="username" defaultValue={account} autoComplete="username"/><small>3 至 32 個英數字或底線，不分大小寫</small></label>
   <label>密碼<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'}/><small>8 至 128 字，保留輸入的空白</small></label>
   {register && <label>確認密碼<input name="confirmPassword" type="password" autoComplete="new-password"/></label>}
   <button disabled={busy}>{busy ? '處理中…' : register ? '註冊' : '登入'}</button>
  </form>
  {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
 </div>;
}
