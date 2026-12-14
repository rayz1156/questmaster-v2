import { Suspense } from 'react';
import SudahLulus from './SudahLulus';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export default function HalamanSudahLulus() {
  return <Suspense><SudahLulus /></Suspense>;
}
