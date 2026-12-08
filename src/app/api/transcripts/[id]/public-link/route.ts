import { laluan } from '@/lib/transkrip/api';
import { pautanAwam } from '@/lib/transkrip/transkripApi';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export function POST(req: Request, { params }: { params: { id: string } }) {
  return laluan(() => pautanAwam(req, params.id.toLowerCase()));
}
