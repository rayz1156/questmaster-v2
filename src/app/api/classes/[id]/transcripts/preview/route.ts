import { laluan } from '@/lib/transkrip/api';
import { pratontonTranskrip } from '@/lib/transkrip/transkripApi';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export function POST(req: Request, { params }: { params: { id: string } }) {
  return laluan(() => pratontonTranskrip(req, params.id.toLowerCase()));
}
