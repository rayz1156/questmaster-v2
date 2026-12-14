'use client';

import { useState } from 'react';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import { SenaraiUrus, TabUrus, TAB_URUS, type JenisUrus } from './UrusLti';

/** KZ-LTI-G2: panel Moodle pada halaman kelas. Senarai dimuatkan hanya apabila dibuka. */
export default function PanelMoodleKelas({ classId }: { classId: string }) {
  const { t } = useBahasa();
  const [buka, setBuka] = useState(false);
  const [tab, setTab] = useState<JenisUrus>('pautan');

  return (
    <section className="mb-4 rounded-xl border border-violet-200 bg-violet-50 p-4">
      <button type="button" className="text-sm font-semibold text-violet-800" aria-expanded={buka}
        onClick={() => setBuka((nilai) => !nilai)}>{t('ltiUrus.panel')}</button>
      {buka && <div className="mt-3 space-y-3">
        <TabUrus tab={tab} pilih={setTab} senarai={TAB_URUS} />
        <SenaraiUrus key={tab} jenis={tab} classId={classId} />
      </div>}
    </section>
  );
}
