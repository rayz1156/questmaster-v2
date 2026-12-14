import type { NextRequest } from 'next/server';
import { mulaOidc } from '@/lib/lti/oidc';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const GET = (req: NextRequest) => mulaOidc(req);
export const POST = GET;
