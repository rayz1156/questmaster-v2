/**
 * KZ-LTI-E2: pekerja latar yang menghantar skor daripada lti_score_jobs ke Moodle.
 *
 * Berjalan setiap 30 saat dalam proses Node (dimulakan oleh instrumentation-node.ts).
 * Baris gilir diisi oleh trigger DB dan pelancaran LTI; pekerja ini hanya menghantar.
 * Penghantaran sekurang-kurangnya sekali: jika proses mati selepas Moodle menerima,
 * skor yang sama dihantar semula dan tidak mengubah markah.
 */
import { getServiceSupabase } from '@/lib/supabase-route';
import { binaBadanSkor, hantarSkor, type BadanSkor, type HasilSkor } from './ags';
import type { PlatformTokenLti } from './token';

export const SELANG_PEKERJA_SKOR_MS = 30_000;
export const HAD_KERJA_SKOR = 20;
export const MAKS_CUBAAN_SKOR = 5;
/** Tunggu selepas cubaan gagal ke-1, ke-2, dan seterusnya. */
export const SELANG_CUBA_MINIT = [1, 2, 4, 8, 16] as const;

export type TuntutanKerja = { id: string; tuntutan: string };
export type KerjaSkor = {
  versi: number;
  cubaan: number;
  lineitem: string;
  sub: string;
  markah: number | null;
  kemajuan: 'FullyGraded' | 'PendingManual';
  platform: PlatformTokenLti;
};
export type KeputusanKerja = {
  status: 'menunggu' | 'berjaya' | 'gagal';
  cubaan: number;
  cubaSelepas: Date | null;
  statusHttp: number | null;
  badan: BadanSkor | null;
  ralat: string | null;
};
export type StorSkor = {
  ambil(had: number): Promise<TuntutanKerja[]>;
  /** null: pegangan hilang atau kerja sudah ditutup. */
  mula(kerja: TuntutanKerja): Promise<KerjaSkor | null>;
  siap(kerja: TuntutanKerja, versi: number, keputusan: KeputusanKerja): Promise<void>;
};

export function tentukanPeralihan(
  cubaan: number,
  hasil: HasilSkor,
  masa: Date,
): Pick<KeputusanKerja, 'status' | 'cubaan' | 'cubaSelepas'> {
  if (hasil.ok) return { status: 'berjaya', cubaan, cubaSelepas: null };
  const n = cubaan + 1;
  if (!hasil.bolehCubaSemula || n >= MAKS_CUBAAN_SKOR) {
    return { status: 'gagal', cubaan: n, cubaSelepas: null };
  }
  return { status: 'menunggu', cubaan: n, cubaSelepas: new Date(masa.getTime() + SELANG_CUBA_MINIT[n - 1] * 60_000) };
}

/** Satu pusingan. Memulangkan bilangan cubaan penghantaran. */
export async function jalankanPekerjaSkor(
  stor: StorSkor,
  hantar: typeof hantarSkor = hantarSkor,
  jam: () => Date = () => new Date(),
): Promise<number> {
  let dicuba = 0;
  for (const tuntutan of await stor.ambil(HAD_KERJA_SKOR)) {
    try {
      const kerja = await stor.mula(tuntutan);
      if (!kerja) continue;

      let badan: BadanSkor | null = null;
      let hasil: HasilSkor;
      try {
        // Cap masa ialah masa hantar: Moodle menolak cap masa yang tidak lebih baharu.
        badan = binaBadanSkor({ sub: kerja.sub, scoreGiven: kerja.markah, gradingProgress: kerja.kemajuan, masa: jam() });
        hasil = await hantar(kerja.platform, kerja.lineitem, badan);
      } catch (e) {
        hasil = {
          ok: false,
          statusHttp: null,
          ralat: (e instanceof Error ? e.message : 'Penghantaran skor gagal.').slice(0, 500),
          bolehCubaSemula: badan !== null,
        };
      }
      dicuba += 1;
      await stor.siap(tuntutan, kerja.versi, {
        ...tentukanPeralihan(kerja.cubaan, hasil, jam()),
        statusHttp: hasil.statusHttp,
        badan,
        ralat: hasil.ralat,
      });
    } catch (e) {
      // Kerja kekal 'berjalan' dan diambil semula selepas 5 minit.
      console.error(`[lti-skor] kerja ${tuntutan.id} gagal diproses:`, e instanceof Error ? e.message : e);
    }
  }
  return dicuba;
}

export function storSkor(db: ReturnType<typeof getServiceSupabase> = getServiceSupabase()): StorSkor {
  async function rpc(nama: string, argumen: Record<string, unknown>) {
    const { data, error } = await db.rpc(nama, argumen);
    if (error) throw new Error(`${nama}: ${error.message}`);
    return data;
  }
  return {
    async ambil(had) {
      const data = (await rpc('qm_lti_ambil_skor', { p_had: had })) as { kerja_id: string; kerja_tuntutan: string }[] | null;
      return (data ?? []).map((b) => ({ id: b.kerja_id, tuntutan: b.kerja_tuntutan }));
    },
    async mula({ id, tuntutan }) {
      return (await rpc('qm_lti_mula_skor', { p_id: id, p_tuntutan: tuntutan })) as KerjaSkor | null;
    },
    async siap({ id, tuntutan }, versi, k) {
      await rpc('qm_lti_siap_skor', {
        p_id: id,
        p_tuntutan: tuntutan,
        p_versi: versi,
        p_status: k.status,
        p_cubaan: k.cubaan,
        p_cuba_selepas: k.cubaSelepas?.toISOString() ?? null,
        p_status_http: k.statusHttp,
        p_badan: k.badan,
        p_ralat: k.ralat,
      });
    },
  };
}

export const SELANG_BERSIH_MS = 24 * 60 * 60_000;
export const BULAN_SIMPAN_LALAI = 12;
export type KeadaanSelenggara = { bersihPada: number };
type Rpc = (nama: string, argumen: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>;

export function bulanSimpan(nilai: string | undefined): number {
  const n = Number(nilai);
  return Number.isInteger(n) && n >= 1 && n <= 120 ? n : BULAN_SIMPAN_LALAI;
}

/** KZ-LTI-G2: cuba semula skor tertunda setiap pusingan; bersihkan data lama sekali sehari. */
export async function selenggaraSkor(
  rpc: Rpc,
  keadaan: KeadaanSelenggara,
  jam: () => Date = () => new Date(),
  bulan: number = bulanSimpan(process.env.LTI_SIMPAN_BULAN),
): Promise<void> {
  async function panggil(nama: string, argumen: Record<string, unknown>) {
    try {
      const { error } = await rpc(nama, argumen);
      if (error) throw new Error(error.message);
      return true;
    } catch (e) {
      // Kegagalan selenggara tidak menghalang penghantaran skor.
      console.error(`[lti-skor] ${nama} gagal:`, e instanceof Error ? e.message : e);
      return false;
    }
  }
  await panggil('qm_lti_cuba_tertunda', { p_had: HAD_KERJA_SKOR });
  const kini = jam().getTime();
  if (kini - keadaan.bersihPada >= SELANG_BERSIH_MS
    && await panggil('qm_lti_bersih_data', { p_bulan: bulan })) {
    keadaan.bersihPada = kini;
  }
}

type KeadaanPekerja = { pemasa: ReturnType<typeof setInterval> | null; berjalan: boolean } & KeadaanSelenggara;
const g = globalThis as unknown as { __kzPekerjaSkor?: KeadaanPekerja };

/** Mulakan satu gelung bagi setiap proses. Tidak aktif tanpa kunci LTI. */
export function mulaPekerjaSkor(): void {
  if (!process.env.LTI_PRIVATE_KEY_PEM) return;
  if (!g.__kzPekerjaSkor) g.__kzPekerjaSkor = { pemasa: null, berjalan: false, bersihPada: 0 };
  const k = g.__kzPekerjaSkor;
  if (k.pemasa) return;
  const pusingan = () => {
    if (k.berjalan) return;
    k.berjalan = true;
    (async () => {
      const db = getServiceSupabase();
      await selenggaraSkor((nama, argumen) => db.rpc(nama, argumen), k);
      await jalankanPekerjaSkor(storSkor(db));
    })()
      .catch((e) => console.error('[lti-skor] pekerja gagal:', e instanceof Error ? e.message : e))
      .finally(() => {
        k.berjalan = false;
      });
  };
  k.pemasa = setInterval(pusingan, SELANG_PEKERJA_SKOR_MS);
  pusingan();
}
