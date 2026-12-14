import { senaraiUrus } from '@/lib/lti/urus-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const GET = (req: Request) => senaraiUrus(req, 'padanan');
