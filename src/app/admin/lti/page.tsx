import AdminShell from '@/components/admin/AdminShell';
import TetapanLti from '@/components/lti/TetapanLti';

export const dynamic = 'force-dynamic';

export default function Page() {
  return <AdminShell><TetapanLti /></AdminShell>;
}
