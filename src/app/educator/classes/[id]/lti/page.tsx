import TetapanLti from '@/components/lti/TetapanLti';

export const dynamic = 'force-dynamic';

export default function Page({ params }: { params: { id: string } }) {
  return <TetapanLti key={params.id} classId={params.id} />;
}
