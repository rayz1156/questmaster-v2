import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import Image from 'next/image';
import { terjemah } from '@/lib/i18n';

const LOGO = '/brand/veltrix-logo-putih.png';
const PINTAR = 'PINTAR-AI Pedagogy (MyIPO Copyright LY2026W00108)';

const ruang = 'mx-auto w-full max-w-2xl px-6';

export function TandaSemak({ lencana = false }: { lencana?: boolean }) {
  const gaya = lencana ? 'h-5 w-5 bg-white text-[14px] text-[#047857]'
    : 'h-8 w-8 bg-[#047857] text-[22px] text-white';
  return <span aria-hidden="true" className={'grid shrink-0 place-items-center rounded-full leading-none ' + gaya}>✓</span>;
}

export function BingkaiTranskrip({ sah = false, pencapaian = false, tajuk, kepala, children }: {
  sah?: boolean; pencapaian?: boolean; tajuk?: string; kepala: ReactNode; children?: ReactNode;
}) {
  return (
    <main lang="ms" className="flex min-h-[100svh] flex-col border-b-[6px] border-[#047857] bg-white text-[#0A1628]">
      <header className="border-b-4 border-[#D4AF37] bg-[#0A1628] text-center text-white">
        <div className={ruang + ' pb-[10px] pt-[27px]'}>
          {existsSync(join(process.cwd(), 'public', LOGO.slice(1))) ? (
            <div className="mx-auto grid h-[42px] w-[164px] place-items-center">
              <Image unoptimized priority src={LOGO} alt="Veltrix Technology Center" width={160} height={42} className="h-[42px] w-[160px] object-contain" />
            </div>
          ) : (
            <div className="mx-auto grid h-[39px] w-[111px] place-items-center border border-white">
              <span className="pl-[0.17em] text-base font-bold tracking-[0.17em]">VELTRIX</span>
            </div>
          )}
          {sah && (
            <div className="mt-[18px] inline-flex h-[38px] min-w-[170px] items-center gap-4 rounded-full bg-[#047857] px-3 py-2 text-base font-bold">
              <TandaSemak lencana />
              <span>{terjemah('ms', 'transkrip.valid')} / <span lang="en">{terjemah('en', 'transkrip.valid')}</span></span>
            </div>
          )}
          <p className="mt-[13px] text-[15px] leading-[22px] text-[#D4AF37]">{tajuk ?? (pencapaian ? 'Transkrip Pencapaian Kursus' : terjemah('ms', 'transkrip.title'))}</p>
          {kepala}
        </div>
      </header>
      {children && <div className={ruang + ' pb-7 pt-[22px]'}>{children}</div>}
      <footer className={ruang + ' mt-auto pb-[15px] pt-1 text-center'}>
        <div className="border-t border-[#D4AF37] pt-[14px]">
          <p className="text-[15px] font-bold">{sah ? terjemah('ms', 'transkrip.verifiedBy') : 'Kuizen'}</p>
          {sah && !pencapaian && <p className="mt-1.5 break-words text-[11px] leading-4 text-[#526071]">{PINTAR}</p>}
        </div>
      </footer>
    </main>
  );
}
