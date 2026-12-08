import { laluan } from '@/lib/transkrip/api';
import { hantarTranskrip } from '@/lib/transkrip/transkripApi';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export function POST(req: Request, { params }: { params: { id: string } }) {
  return laluan(() => hantarTranskrip(req, params.id.toLowerCase()));
}
