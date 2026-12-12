// Մուտք առանց գրանցման. էլ. փոստ + գաղտնաբառ → հեռախոսի 6 թվանշանով կոդ (Google Authenticator, TOTP)։
// Առաջին մուտքին՝ QR կոդ՝ հավելվածում ավելացնելու համար։ Բազան ադմինի տվյալները տալիս է միայն aal2-ով։
import { useEffect, useState } from 'react';

import { supabase } from './lib/supabase';

type Step = 'loading' | 'password' | 'code' | 'enroll';

export async function isAdminReady() {
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== 'aal2') return false;
  const { data } = await supabase.from('platform_admins').select('user_id').maybeSingle();
  return !!data;
}

export function Login({ onIn }: { onIn: () => void }) {
  const [step, setStep] = useState<Step>('loading');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [code, setCode] = useState('');
  const [factor, setFactor] = useState<string | null>(null);
  const [qr, setQr] = useState<{ svg: string; secret: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // գաղտնաբառից հետո՝ կոդ, իսկ եթե դեռ չկա՝ QR
  const next = async () => {
    const { data: f } = await supabase.auth.mfa.listFactors();
    const totp = f?.totp?.find((x) => x.status === 'verified');
    if (totp) { setFactor(totp.id); setStep('code'); return; }
    for (const x of f?.all ?? []) if (x.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: x.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Մատակարար Ադմին' });
    if (error || !data) { setErr(error?.message ?? 'Սխալ'); return; }
    setFactor(data.id); setQr({ svg: data.totp.qr_code, secret: data.totp.secret }); setStep('enroll');
  };

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) { setStep('password'); return; }
      if (await isAdminReady()) onIn(); else await next();
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = async () => {
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pass });
    if (error) setErr(error.message === 'Invalid login credentials' ? 'Էլ. փոստը կամ գաղտնաբառը սխալ է' : error.message);
    else await next();
    setBusy(false);
  };

  const verify = async () => {
    if (!factor) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor, code });
    if (error) { setErr('Կոդը սխալ է կամ ժամկետն անցել է'); setBusy(false); return; }
    if (await isAdminReady()) onIn();
    else { await supabase.auth.signOut(); setErr('Այս հաշիվը ադմին չէ'); setStep('password'); }
    setBusy(false);
  };

  const back = async () => { await supabase.auth.signOut(); setStep('password'); setCode(''); setQr(null); };

  return (
    <div className="login">
      <div className="card">
        <h2 style={{ margin: 0 }}>🛡 Մատակարար Ադմին</h2>
        {step === 'loading' ? <div className="muted">Բեռնվում է…</div> : null}
        {step === 'password' ? (
          <form className="grid" onSubmit={(e) => { e.preventDefault(); signIn(); }}>
            <div className="muted small">Միայն ադմինիստրացիայի համար</div>
            <label>Էլ. փոստ<input className="in" style={{ width: '100%' }} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label>Գաղտնաբառ<input className="in" style={{ width: '100%' }} type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
            <button className="btn ok" disabled={busy || !email.includes('@') || !pass}>Շարունակել</button>
            <div className="muted small">Հաշիվ չունե՞ք. դիմեք ղեկավարին</div>
          </form>
        ) : null}
        {step === 'enroll' && qr ? (
          <div className="grid">
            <div className="small">📱 Առաջին մուտք. բացեք <b>Google Authenticator</b>-ը, սեղմեք «+» և սկանավորեք կոդը.</div>
            <img src={qr.svg} alt="QR կոդ" style={{ width: 200, height: 200, margin: '0 auto', background: '#fff', borderRadius: 8 }} />
            <div className="muted small" style={{ wordBreak: 'break-all' }}>Կամ գրեք ձեռքով՝ <b>{qr.secret}</b></div>
          </div>
        ) : null}
        {step === 'code' || step === 'enroll' ? (
          <form className="grid" onSubmit={(e) => { e.preventDefault(); verify(); }}>
            <div className="small">📱 Հեռախոսի կոդը (6 թվանշան)</div>
            <input className="in code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            <button className="btn ok" disabled={busy || code.length !== 6}>Մուտք</button>
            <button type="button" className="btn" onClick={back}>← Այլ հաշիվ</button>
          </form>
        ) : null}
        {err ? <div style={{ color: 'var(--red)' }}>{err}</div> : null}
      </div>
    </div>
  );
}
