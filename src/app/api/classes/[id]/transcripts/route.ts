import { laluan } from '@/lib/transkrip/api';
import { senaraiTranskrip, janaTranskrip } from '@/lib/transkrip/transkripApi';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export function GET(req: Request, { params }: { params: { id: string } }) {
  return laluan(() => senaraiTranskrip(req, params.id.toLowerCase()));
}

export function POST(req: Request, { params }: { params: { id: string } }) {
  return laluan(() => janaTranskrip(req, params.id.toLowerCase()));
}
