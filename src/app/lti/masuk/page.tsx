import { Suspense } from 'react';
import MasukLti from './MasukLti';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export default function HalamanMasukLti() {
  return <Suspense><MasukLti /></Suspense>;
}
