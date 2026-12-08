'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { terjemah } from '@/lib/i18n';

export type Keadaan = 'ready' | 'revoked' | 'failed';
const BUTANG = 'rounded-lg bg-[#047857] px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60';

function Hantar() {
  const { pending } = useFormStatus();
  return (
    <button className={BUTANG} type="submit" name="confirm" value="true" disabled={pending}>
      {terjemah('ms', 'transkrip.revoke')}
    </button>
  );
}

export function BorangTarikBalik({ action }: { action: (state: Keadaan, form: FormData) => Promise<Keadaan> }) {
  const [confirm, setConfirm] = useState(false);
  const [state, formAction] = useFormState(action, 'ready');
  if (state === 'revoked') {
    return <p role="status" className="mt-5 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{terjemah('ms', 'transkrip.revoked')}</p>;
  }
  return (
    <div className="text-center">
      {state === 'failed' && <p role="alert" className="mb-4 text-sm text-red-800">{terjemah('ms', 'transkrip.revokeFailed')}</p>}
      {confirm ? (
        <form action={formAction} className="space-y-3">
          <p className="text-sm text-ink-strong">{terjemah('ms', 'transkrip.revokeConfirm')}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Hantar />
            <button type="button" className="rounded-lg border border-kz-line px-3 py-2 text-sm text-ink-strong"
              onClick={() => setConfirm(false)}>{terjemah('ms', 'transkrip.cancel')}</button>
          </div>
        </form>
      ) : (
        <button type="button" className={BUTANG} onClick={() => setConfirm(true)}>{terjemah('ms', 'transkrip.revoke')}</button>
      )}
    </div>
  );
}
