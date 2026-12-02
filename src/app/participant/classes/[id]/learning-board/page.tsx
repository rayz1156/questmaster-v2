'use client';
/**
 * Learning Board kelas (peserta), pembungkus rupa v3 KZ-023:
 * PageHead + Card di sekeliling LearningBoardView sedia ada.
 * Komponen papan tidak ditulis semula.
 */
import ParticipantShell from "@/components/ParticipantShell";
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import LearningBoardView from '@/components/learning-board/LearningBoardView';
// KZ-056: bahagian pengumuman kelas di atas papan pembelajaran.
import BahagianPengumuman from '@/components/pengumuman/BahagianPengumuman';
import { Card, PageHead } from '@/components/ui';
import { useBahasa } from '@/lib/i18n/BahasaProvider';


export default function ParticipantLearningBoardPage() {
  const params = useParams<{ id: string }>();
  const classId = params.id;
  const { t } = useBahasa();
  return (
    <ParticipantShell>
      <PageHead
        title={t("papanKelas.learningBoard")}
        secondaryActions={[
          { label: t('common.back'), icon: <ArrowLeft className="w-4 h-4" />, href: '/participant/home' },
        ]}
      />
      {/* KZ-056: pengumuman kelas di atas papan; bahagian itu bersorok
          sendiri bila kelas tiada pengumuman. */}
      <BahagianPengumuman classId={classId} />
      <Card padat>
        <LearningBoardView classId={classId} isEditor={false} />
      </Card>
    </ParticipantShell>
  );
}