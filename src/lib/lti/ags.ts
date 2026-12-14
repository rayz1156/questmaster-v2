import { sahkanUrlPlatformLti } from './konfig';
import { buangTokenLti, dapatkanTokenLti, RalatTokenLti, type PlatformTokenLti } from './token';

type KemajuanMarkah = 'FullyGraded' | 'PendingManual';
const MARKAH_MAKSIMUM = 100;
// Moodle menyimpan comment sebagai maklum balas gred; ia tidak membaca gradingProgress untuk paparan.
export const KOMEN_MENUNGGU = 'Menunggu penilaian pendidik';

class RalatBadanSkor extends Error {}

export type BadanSkor = {
  userId: string;
  scoreGiven?: number;
  scoreMaximum: typeof MARKAH_MAKSIMUM;
  activityProgress: 'Completed';
  gradingProgress: KemajuanMarkah;
  timestamp: string;
  comment?: typeof KOMEN_MENUNGGU;
};

export type HasilSkor = {
  ok: boolean;
  statusHttp: number | null;
  ralat: string | null;
  bolehCubaSemula: boolean;
};

export function binaBadanSkor({ sub, scoreGiven, gradingProgress, masa }: {
  sub: string;
  scoreGiven: number | null;
  gradingProgress: KemajuanMarkah;
  masa: Date;
}): BadanSkor {
  if (typeof sub !== 'string' || !sub.trim()) {
    throw new RalatBadanSkor('userId LTI tidak boleh kosong.');
  }
  // Jenis TypeScript tidak disemak semasa larian; nilai dari DB atau pemanggil lain ditolak di sini.
  if (gradingProgress !== 'FullyGraded' && gradingProgress !== 'PendingManual') {
    throw new RalatBadanSkor('gradingProgress LTI tidak sah.');
  }
  if (gradingProgress === 'FullyGraded' && scoreGiven == null) {
    throw new RalatBadanSkor('scoreGiven diperlukan apabila gradingProgress ialah FullyGraded.');
  }
  if (scoreGiven != null && (!Number.isFinite(scoreGiven) || scoreGiven < 0 || scoreGiven > MARKAH_MAKSIMUM)) {
    throw new RalatBadanSkor('scoreGiven mesti antara 0 hingga scoreMaximum (100).');
  }
  const badan: BadanSkor = {
    userId: sub,
    scoreMaximum: MARKAH_MAKSIMUM,
    activityProgress: 'Completed',
    gradingProgress,
    timestamp: masa.toISOString(),
  };
  if (gradingProgress === 'FullyGraded' && scoreGiven != null) {
    badan.scoreGiven = scoreGiven;
  }
  if (gradingProgress === 'PendingManual') badan.comment = KOMEN_MENUNGGU;
  return badan;
}

export function urlSkor(lineitem: string): string {
  const url = sahkanUrlPlatformLti(lineitem);
  url.pathname = url.pathname.replace(/\/+$/, '') + '/scores';
  url.hash = '';
  return url.href;
}

function gagal(ralat: string, statusHttp: number | null = null, bolehCubaSemula = false): HasilSkor {
  return { ok: false, statusHttp, ralat: ralat.slice(0, 500), bolehCubaSemula };
}

export async function hantarSkor(
  platform: PlatformTokenLti,
  lineitem: string,
  badan: BadanSkor,
): Promise<HasilSkor> {
  let url: URL;
  try {
    url = new URL(urlSkor(lineitem));
    const issuer = sahkanUrlPlatformLti(platform.issuer);
    if (url.host !== issuer.host) {
      return gagal('Hos atau port lineitem LTI tidak sepadan dengan platform.');
    }
  } catch {
    return gagal('URL platform atau lineitem LTI tidak sah.');
  }

  // Sahkan badan pemanggil dan tinggalkan markah bagi hantaran PendingManual.
  let body: string;
  try {
    if (badan.scoreMaximum !== MARKAH_MAKSIMUM) {
      throw new RalatBadanSkor('scoreMaximum LTI mesti 100.');
    }
    body = JSON.stringify(binaBadanSkor({
      sub: badan.userId,
      scoreGiven: badan.scoreGiven ?? null,
      gradingProgress: badan.gradingProgress,
      masa: new Date(badan.timestamp),
    }));
  } catch (ralat) {
    return gagal(ralat instanceof RalatBadanSkor ? ralat.message : 'Masa penghantaran LTI tidak sah.');
  }

  for (let cubaan = 0; ; cubaan++) {
    let token: string;
    try {
      token = await dapatkanTokenLti(platform);
    } catch (ralat) {
      if (ralat instanceof RalatTokenLti) {
        return gagal(ralat.message, ralat.statusHttp, ralat.bolehCubaSemula);
      }
      return gagal('Token LTI gagal disediakan.');
    }

    let respons: Response;
    try {
      respons = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/vnd.ims.lis.v1.score+json' },
        body,
        cache: 'no-store',
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      return gagal('Penghantaran skor LTI gagal di rangkaian.', null, true);
    }

    // Badan respons boleh mengandungi semula token atau data peserta.
    await respons.body?.cancel().catch(() => {});
    const status = respons.status;
    if (respons.ok) return { ok: true, statusHttp: status, ralat: null, bolehCubaSemula: false };
    if (status === 401) {
      buangTokenLti(platform, token);
      if (cubaan === 0) continue;
    }
    return gagal(`Pelayan skor LTI membalas HTTP ${status}.`, status, status === 429 || status >= 500);
  }
}
