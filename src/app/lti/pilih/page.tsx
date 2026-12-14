import { Suspense } from 'react';
import PilihLti from './PilihLti';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export default function HalamanPilihLti() {
  return <Suspense><PilihLti /></Suspense>;
}
