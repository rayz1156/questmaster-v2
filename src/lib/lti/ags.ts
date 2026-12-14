import { sahkanUrlPlatformLti } from './konfig';
import { buangTokenLti, dapatkanTokenLti, RalatTokenLti, type PlatformTokenLti } from './token';

type KemajuanMarkah = 'FullyGraded' | 'PendingManual';

export type BadanSkor = {
  userId: string;
  scoreGiven?: number;
  scoreMaximum: 100;
  activityProgress: 'Completed';
  gradingProgress: KemajuanMarkah;
  timestamp: string;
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
  const badan: BadanSkor = {
    userId: sub,
    scoreMaximum: 100,
    activityProgress: 'Completed',
    gradingProgress,
    timestamp: masa.toISOString(),
  };
  if (gradingProgress === 'FullyGraded' && scoreGiven !== null) {
    if (!Number.isFinite(scoreGiven) || scoreGiven < 0 || scoreGiven > 100) {
      throw new RangeError('Markah LTI mesti antara 0 hingga 100.');
    }
    badan.scoreGiven = scoreGiven;
  }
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
  platform: PlatformTokenLti & { issuer: string },
  lineitem: string,
  badan: BadanSkor,
): Promise<HasilSkor> {
  let url: URL;
  try {
    url = new URL(urlSkor(lineitem));
    const urlToken = sahkanUrlPlatformLti(platform.auth_token_url ?? '');
    const issuer = sahkanUrlPlatformLti(platform.issuer);
    if (url.hostname !== issuer.hostname && url.hostname !== urlToken.hostname) {
      return gagal('Hos lineitem LTI tidak sepadan dengan platform.');
    }
  } catch {
    return gagal('URL platform atau lineitem LTI tidak sah.');
  }

  // Pastikan hantaran PendingManual mengabaikan markah walaupun badan disediakan oleh pemanggil.
  let body: string;
  try {
    body = JSON.stringify(binaBadanSkor({
      sub: badan.userId,
      scoreGiven: badan.scoreGiven ?? null,
      gradingProgress: badan.gradingProgress,
      masa: new Date(badan.timestamp),
    }));
  } catch {
    return gagal('Markah atau masa penghantaran LTI tidak sah.');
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
