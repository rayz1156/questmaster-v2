import { nyahpautUrus } from '@/lib/lti/urus-route';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const DELETE = (req: Request, { params }: { params: { id: string } }) => nyahpautUrus(req, params.id);
