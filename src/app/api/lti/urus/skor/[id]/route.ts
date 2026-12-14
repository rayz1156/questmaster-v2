import { hantarSemulaUrus } from '@/lib/lti/urus-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const POST = (req: Request, { params }: { params: { id: string } }) => hantarSemulaUrus(req, params.id);
