import { laluan } from '@/lib/transkrip/api';
import { bacaTetapanKelas, ubahTetapanKelas } from '@/lib/transkrip/tetapan';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export function GET(req: Request, { params }: { params: { id: string } }) {
  return laluan(() => bacaTetapanKelas(req, params.id.toLowerCase()));
}

export function PATCH(req: Request, { params }: { params: { id: string } }) {
  return laluan(() => ubahTetapanKelas(req, params.id.toLowerCase()));
}
