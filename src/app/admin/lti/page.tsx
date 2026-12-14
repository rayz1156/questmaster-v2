import AdminShell from '@/components/admin/AdminShell';
import AdminLti from '@/components/lti/UrusLti';

export const dynamic = 'force-dynamic';

export default function Page() {
  return <AdminShell><AdminLti /></AdminShell>;
}
