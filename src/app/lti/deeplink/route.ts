import type { NextRequest } from 'next/server';
import { terimaLaunch } from '@/lib/lti/sahkan';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const POST = (req: NextRequest) => terimaLaunch(req, 'deepLinkUrl');
