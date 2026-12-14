import { en } from '@/lib/i18n/kamus/en';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

// Halaman maklumat sementara menunggu pemilihan kelas dalam KZ-LTI-F.
export default function MaklumatPautanLti() {
  return (
    <main className="mx-auto max-w-lg p-6" lang="en">
      <p className="rounded-xl border border-violet-200 bg-violet-50 p-4">{en.auth.ltiCourseUnlinked}</p>
    </main>
  );
}
