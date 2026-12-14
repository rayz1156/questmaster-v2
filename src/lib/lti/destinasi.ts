import type { PerananLti } from './peranan';

type Topik =
  | { jenis: 'kuiz'; id: string; kodSolo: string | null }
  | { jenis: 'portfolio' | 'aktiviti'; id: string };

type Pelancaran = {
  padananMenunggu?: boolean;
  peranan: PerananLti;
  profil?: { role: string; approved: boolean; suspended: boolean };
  kelasDipaut: boolean;
  pendidikKelas: boolean;
  topik?: Topik;
};

export type DestinasiLti =
  | { keputusan: 'menunggu' | 'konteks' | 'tiada_akses' | 'tiada_topik' }
  | { keputusan: 'sesi'; laluan: string };

export function laluanSerahanSah(laluan: unknown): laluan is string {
  return typeof laluan === 'string' && !/[\r\n]/.test(laluan)
    // Satu-satunya laluan berparameter: sesi pemilihan Deep Linking.
    && (/^\/(?:[-\w]+\/)*[-\w]+$/.test(laluan)
      || /^\/lti\/pilih\?sesi=[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(laluan));
}

export function perananSerahan(peranan: PerananLti, role: string | undefined) {
  if (peranan === 'pelajar' && role === 'participant') return 'participant';
  if (peranan === 'pengajar' && role === 'educator') return 'educator';
  return null;
}

export function tentukanDestinasi(butiran: Pelancaran): DestinasiLti {
  const { peranan, profil, kelasDipaut, pendidikKelas, topik } = butiran;
  if (butiran.padananMenunggu) return { keputusan: 'menunggu' };
  if (!profil || profil.suspended || !perananSerahan(peranan, profil.role)) return { keputusan: 'tiada_akses' };
  const sesi = (laluan: string): DestinasiLti => laluanSerahanSah(laluan)
    ? { keputusan: 'sesi', laluan }
    : { keputusan: 'tiada_topik' };

  if (peranan === 'pengajar' && !profil.approved) return sesi('/pending-approval');
  if (!kelasDipaut) return peranan === 'pengajar' && pendidikKelas
    ? sesi('/lti/pilih') : { keputusan: 'konteks' };
  if (peranan === 'pengajar' && !pendidikKelas) return { keputusan: 'tiada_akses' };
  if (!topik) return { keputusan: 'tiada_topik' };

  if (peranan === 'pengajar') return sesi(topik.jenis === 'kuiz'
    ? `/educator/live/${topik.id}` : `/educator/activities/${topik.id}`);
  if (topik.jenis === 'kuiz') return topik.kodSolo ? sesi(`/solo/${topik.kodSolo}`) : { keputusan: 'tiada_topik' };
  return sesi(`/participant/activities/${topik.id}/${topik.jenis === 'portfolio' ? 'submissions' : 'board'}`);
}
