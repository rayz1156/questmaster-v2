/**
 * POST /api/live/quizzes/[quizId]/certificates/issue (KZ-PQ)
 *
 * Keluarkan sijil kepada peserta kuiz TANPA kelas. Penerima ialah baris
 * qm_quiz_participants (tiada profil qm_profiles), jadi sijil disisipkan
 * dengan participant_id NULL dan quiz_participant_id diisi; e-mel sijil
 * kemudian diambil daripada qm_quiz_participants oleh
 * qm_certificate_email_targets (migrasi 0106) dan pekerja e-mel
 * (src/lib/sijil/pekerjaEmel.ts), maka alat MCP email_certificates dan
 * laluan kelas boleh menghantarnya tanpa perubahan aliran.
 *
 * Tanpa `confirm`: pratonton (nama, e-mel, sudah dikeluarkan, amaran nama).
 * Dengan `confirm: true`: sisipan sijil melalui service role SELEPAS
 * kebenaran disahkan, kemudian PDF dijana melalui janaSemulaPdfSijil()
 * dari src/lib/sijil/keluarkan.ts (fungsi yang sama dengan laluan kelas).
 *
 * Kebenaran dua lapis:
 *   1. Pemilik kuiz atau admin aktif, melalui Bearer.
 *   2. Akses pendidik bagi kelas templat, atau admin aktif.
 */
import { markahPeserta, PILIH_MARKAH_PESERTA, type MarkahPeserta } from '@/lib/peserta-kuiz';
import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireQuizParticipantOwner } from '@/lib/live-quiz';
import { semakPendidikKelas } from '@/lib/peer-server';
import { dalamHad } from '@/lib/hadKadar';
import { janaSemulaPdfSijil, type TemplatSijil } from '@/lib/sijil/keluarkan';
import { amaranSenarai } from '@/lib/sijil/namaSijil';
import { ralatJson } from '@/lib/i18n/ralatApi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const MAX_ID_PERMINTAAN = 50;
const HAD_ISSUE = 20;
const HAD_KELOMPOK = 100;
const SAIZ_HALAMAN = 500;

/** Alfabet dan panjang kod yang SAMA dengan qm_certificate_code (0042). */
const ALFABET_KOD = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Jana kod sijil 10 aksara (modulo bait, seperti fungsi SQL asal). */
function janaKod(): string {
  const bait = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  let kod = '';
  for (let i = 0; i < 10; i++) {
    kod += ALFABET_KOD[parseInt(bait.slice(i * 2, i * 2 + 2), 16) % ALFABET_KOD.length];
  }
  return kod;
}

/** Tapis senarai id peserta kuiz daripada badan permintaan (UUID sahaja). */
function tapiskanId(nilai: unknown): string[] {
  if (!Array.isArray(nilai)) return [];
  const re = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  const out: string[] = [];
  for (const v of nilai) {
    if (typeof v === 'string' && re.test(v) && !out.includes(v)) {
      out.push(v);
      if (out.length >= MAX_ID_PERMINTAAN) break;
    }
  }
  return out;
}

export async function POST(req: NextRequest, { params }: { params: { quizId: string } }) {
  const host = await requireQuizParticipantOwner(req, params.quizId);
  if (host.response) return host.response;
  const userId = host.user.id;

  const body = (await req.json().catch(() => ({}))) ?? {};
  const templateId = typeof body.template_id === 'string' ? body.template_id.trim() : '';
  const confirm = body.confirm === true;
  const ringkas = body.summary_only === true;
  const diminta = tapiskanId(body.participant_ids);
  if (body.participant_ids !== undefined &&
      (!Array.isArray(body.participant_ids) || diminta.length !== new Set(body.participant_ids).size || !diminta.length)) {
    return ralatJson('Provide valid participant IDs within the request limit.', 400);
  }
  if (!templateId) return ralatJson('template_id is required.', 400);
  if (!dalamHad(`cert-quiz-issue:${userId}`, HAD_ISSUE)) {
    return ralatJson('Too many requests. Please wait a minute and try again.', 429);
  }

  const { svc } = host;

  // Templat dibaca dengan service role; kebenaran disemak pada kelas pemilik
  // templat dengan klien Bearer di bawah (service role bukan gerbang).
  const { data: template } = await svc
    .from('qm_certificate_templates')
    .select('id, class_id, title, background_path, logo_path, layout, fields, signature_path, library_id')
    .eq('id', templateId)
    .maybeSingle();
  if (!template) return ralatJson('Certificate template not found.', 404);

  const ok = host.admin || await semakPendidikKelas(host.supa, template.class_id, userId);
  if (!ok) return ralatJson('Forbidden', 403);

  type Peserta = MarkahPeserta & { id: string; full_name: string; email: string; mode: string };
  type SijilAktif = { id: string; pdf_path: string | null };
  const kelompok: { peserta: Peserta; sijil?: SijilAktif }[] = [];
  let jumlahBelumSiap = 0;
  let baris: Peserta[] = [];
  let sijilIkutPeserta = new Map<string, SijilAktif>();
  let selepas: string | undefined;

  // Pengeluaran mengimbas semua halaman supaya sijil siap tidak menghalang
  // kelompok seterusnya. Pratonton kekal terhad kepada 500 peserta.
  for (;;) {
    let q = svc.from('qm_quiz_participants').select(`id, full_name, email, mode, ${PILIH_MARKAH_PESERTA}`)
      .eq('quiz_id', params.quizId).limit(SAIZ_HALAMAN);
    if (!confirm) q = q.order('created_at', { ascending: true });
    q = q.order('id', { ascending: true });
    if (diminta.length) q = q.in('id', diminta);
    if (selepas) q = q.gt('id', selepas);
    const { data: peserta, error: pesertaErr } = await q;
    if (pesertaErr) return ralatJson(pesertaErr.message, 500);
    baris = (peserta ?? []) as unknown as Peserta[];
    if (!baris.length) break;

    sijilIkutPeserta = new Map();
    for (let mula = 0; mula < baris.length; mula += HAD_KELOMPOK) {
      const ids = baris.slice(mula, mula + HAD_KELOMPOK).map((p) => p.id);
      const { data: sedia, error: sediaErr } = await svc.from('qm_certificates')
        .select('id, quiz_participant_id, pdf_path')
        .eq('template_id', templateId)
        .in('quiz_participant_id', ids)
        .is('revoked_at', null);
      if (sediaErr) return ralatJson('Could not load certificates.', 500);
      for (const sijil of sedia ?? []) sijilIkutPeserta.set(sijil.quiz_participant_id, sijil);
    }
    if (!confirm) break;

    for (const p of baris) {
      const sijil = sijilIkutPeserta.get(p.id);
      if (sijil?.pdf_path) continue;
      jumlahBelumSiap++;
      if (kelompok.length < HAD_KELOMPOK) kelompok.push({ peserta: p, sijil });
    }
    if (baris.length < SAIZ_HALAMAN) break;
    selepas = baris[baris.length - 1].id;
  }

  if (!confirm) {
    const amaran = amaranSenarai(
      baris.map((p) => ({ participant_id: p.id, nama: p.full_name, disahkan: false, email: p.email })),
    );
    const preview = baris.map((p) => ({
      participant_id: p.id,
      full_name: p.full_name,
      email: p.email,
      mode: p.mode,
      score: markahPeserta(p),
      eligible: true,
      already_issued: sijilIkutPeserta.has(p.id),
      warnings: (amaran.get(p.id) ?? []).map((w) => w.code),
    }));
    if (ringkas) {
      return NextResponse.json({
        summary: {
          participants: preview.length,
          to_issue: preview.filter((p) => !p.already_issued).length,
          already_issued: preview.filter((p) => p.already_issued).length,
          name_warnings_count: preview.filter((p) => p.warnings.length > 0).length,
        },
      });
    }
    return NextResponse.json({ preview, name_warnings_count: preview.filter((p) => p.warnings.length > 0).length });
  }

  const idsBaharu: string[] = [];
  const pesertaIkutSijil = new Map<string, Peserta>();
  for (const { peserta: p, sijil: sedia } of kelompok) {
    if (sedia) {
      idsBaharu.push(sedia.id);
      pesertaIkutSijil.set(sedia.id, p);
      continue;
    }
    const kod = janaKod();
    const { data: sijil, error: insErr } = await svc
      .from('qm_certificates')
      .insert({
        template_id: templateId,
        class_id: template.class_id,
        participant_id: null,
        quiz_participant_id: p.id,
        name_snapshot: p.full_name.slice(0, 120),
        program_snapshot: template.title,
        code: kod,
        issued_by: userId,
      })
      .select('id')
      .single();
    if (insErr) {
      // 23505: pendua dalam gelung yang sama atau permintaan serentak.
      if (insErr.code === '23505') continue;
      return ralatJson(insErr.message, 500);
    }
    if (sijil) {
      idsBaharu.push(sijil.id);
      pesertaIkutSijil.set(sijil.id, p);
    }
  }

  if (idsBaharu.length === 0) {
    return NextResponse.json({ issued: 0, certificates: [], skipped: true, remaining: jumlahBelumSiap });
  }

  // Baca baris baharu dan jana PDF (fungsi yang sama dengan laluan kelas).
  const { data: barisPdfRaw, error: pdfErr } = await svc
    .from('qm_certificates')
    .select('id, code, name_snapshot, program_snapshot, issued_at')
    .in('id', idsBaharu);
  if (pdfErr) return ralatJson('Could not load certificates for PDF generation.', 500);
  const barisPdf = ((barisPdfRaw ?? []) as {
    id: string; code: string; name_snapshot: string; program_snapshot: string; issued_at: string | null;
  }[]).map((s) => ({
    id: s.id, code: s.code, name_snapshot: s.name_snapshot,
    program_snapshot: s.program_snapshot, issued_at: s.issued_at,
  }));
  const certificates = await janaSemulaPdfSijil(svc, template as unknown as TemplatSijil, barisPdf, userId);

  return NextResponse.json({
    issued: certificates.length,
    certificates: certificates.map((sijil) => {
      const peserta = pesertaIkutSijil.get(sijil.id);
      return peserta ? { ...sijil, mode: peserta.mode, score: markahPeserta(peserta) } : sijil;
    }),
    remaining: jumlahBelumSiap - certificates.filter((c) => c.pdf_path).length,
    // Kelas templat: alat email_certificates dipanggil dengan class_id ini.
    email_class_id: template.class_id,
  });
}
