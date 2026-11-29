'use client';
export const dynamic='force-dynamic';
import { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import AuthSplit from '@/components/ui/AuthSplit';
import PemilihBahasa from '@/components/PemilihBahasa';
import { useBahasa } from '@/lib/i18n/BahasaProvider';

// Reset password (KZ-021: dibungkus AuthSplit). Tingkah laku pengesahan
// token dan kemaskini kata laluan tidak berubah. Semua teks UI melalui
// useBahasa() (KZ-040).
function ResetInner(){
  const router = useRouter();
  const { t } = useBahasa();
  const [ready,setReady]=useState(false);
  const [password,setPassword]=useState(''); const [busy,setBusy]=useState(false); const [err,setErr]=useState(''); const [done,setDone]=useState(false);
  const params = useSearchParams();
  // Jenis OTP dan langganan ditaip daripada tandatangan supaya tiada `any`.
  type JenisOtp = Extract<Parameters<typeof supabase.auth.verifyOtp>[0], { token_hash?: unknown }>["type"];
  type Langganan = ReturnType<typeof supabase.auth.onAuthStateChange>["data"]["subscription"];
  useEffect(()=>{
    let unsub: Langganan | undefined;
    (async()=>{
      try{
        const th=params.get('token_hash');
        const code=params.get('code');
        const type=(params.get('type')||'recovery') as JenisOtp;
        if(th){const r=await supabase.auth.verifyOtp({token_hash:th,type});if(r.error){setErr(t('auth.linkInvalid'));return;}setReady(true);return;}
        if(code){const r=await supabase.auth.exchangeCodeForSession(code);if(r.error){setErr(t('auth.linkInvalid'));return;}setReady(true);return;}
        if(typeof window!=='undefined'&&window.location.hash.includes('access_token')){const sub=supabase.auth.onAuthStateChange((e)=>{if(e==='PASSWORD_RECOVERY'||e==='SIGNED_IN')setReady(true);});unsub=sub.data.subscription;const s=await supabase.auth.getSession();if(s.data.session)setReady(true);return;}
        const s=await supabase.auth.getSession();if(s.data.session){setReady(true);return;}
        setErr(t('auth.noResetToken'));
      }catch(e){setErr(e instanceof Error? e.message : t('auth.validationFailed'));}
    })();
    return ()=>{if(unsub)unsub.unsubscribe();};
    // Sengaja tanpa `t`: tukar bahasa memanggil router.refresh() dan tidak boleh
    // mengesahkan semula token yang sudah digunakan (kzsec R1).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[params]);
  async function submit(e: React.FormEvent){ e.preventDefault(); setBusy(true); setErr('');
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false); if (error){ setErr(error.message); return; } setDone(true);
    setTimeout(()=> router.replace('/login'), 2500);
  }
  return (<AuthSplit penjuru={<PemilihBahasa />}>
    <div className="w-full max-w-[380px]">
      <div className="text-center mb-8">
        <h1 className="text-[20px] font-bold tracking-tight text-ink">{t('auth.setNewPassword')}</h1>
      </div>
      {done?
        <div className="bg-white rounded-[14px] border border-hairline p-6 space-y-3 shadow-card">
          <h2 className="text-[16px] font-bold text-ink">{t('auth.passwordUpdated')}</h2>
          <p className="text-sm text-ink-muted">{t('auth.redirectingToSignIn')}</p>
        </div>
        :
        <form onSubmit={submit} className="bg-white rounded-[14px] border border-hairline p-6 space-y-4 shadow-card">
          {!ready && <p className="text-sm text-[#8A6100] bg-[#FEF6E7] rounded-[14px] px-3.5 py-2.5">{t('auth.validatingResetLink')}</p>}
          <div>
            <label className="block text-sm font-medium text-ink mb-1.5" htmlFor="password">{t('auth.newPassword')}</label>
            <input id="password" type="password" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} required className="input" placeholder={t('auth.newPasswordPlaceholder')}/>
          </div>
          {err&&<p className="text-sm text-kz-down">{err}</p>}
          <button disabled={busy||!ready} className="btn-primary w-full disabled:opacity-60">{busy?t('auth.saving'):t('auth.updatePassword')}</button>
          <p className="text-sm text-center text-ink-muted"><Link href="/forgot-password" className="text-brand-purple font-medium">{t('auth.requestNewLink')}</Link></p>
        </form>}
    </div>
  </AuthSplit>);
}

export default function Reset(){ const { t } = useBahasa(); return <Suspense fallback={<AuthSplit penjuru={<PemilihBahasa />}><div className="w-full max-w-[380px] text-center text-sm text-ink-muted">{t('common.loadingDots')}</div></AuthSplit>}><ResetInner/></Suspense>; }