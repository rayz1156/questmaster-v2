import { laluan } from '@/lib/transkrip/api';
import { senaraiKerangka, simpanKerangka } from '@/lib/transkrip/tetapan';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export function GET(req: Request) {
  return laluan(() => senaraiKerangka(req));
}

export function PUT(req: Request) {
  return laluan(() => simpanKerangka(req));
}
