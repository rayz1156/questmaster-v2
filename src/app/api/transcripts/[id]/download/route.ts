import { laluan } from '@/lib/transkrip/api';
import { muatTurun } from '@/lib/transkrip/transkripApi';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export function GET(req: Request, { params }: { params: { id: string } }) {
  return laluan(() => muatTurun(req, params.id.toLowerCase()));
}
