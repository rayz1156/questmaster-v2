import { laluan } from '@/lib/transkrip/api';
import { senaraiKatalog, simpanKatalog, padamKatalog } from '@/lib/transkrip/tetapan';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export function GET(req: Request) {
  return laluan(() => senaraiKatalog(req));
}

export function PUT(req: Request) {
  return laluan(() => simpanKatalog(req));
}

export function DELETE(req: Request) {
  return laluan(() => padamKatalog(req));
}
