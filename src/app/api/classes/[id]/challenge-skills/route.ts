import { laluan } from '@/lib/transkrip/api';
import { tagCabaran } from '@/lib/transkrip/tetapan';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export function PUT(req: Request, { params }: { params: { id: string } }) {
  return laluan(() => tagCabaran(req, params.id.toLowerCase()));
}
