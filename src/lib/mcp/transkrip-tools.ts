import type { ToolDef } from './tools';
import type { Role } from './session';
import { callApi } from './api';
import { pilih, qs, wajib } from './tambahan-tools';
import { MOD_HANTAR } from '../transkrip/jenis';

const STAFF: Role[] = ['admin', 'educator'];
const ADMIN: Role[] = ['admin'];
const ALL: Role[] = ['admin', 'educator', 'participant'];
const teks = { type: 'string' };
const id = { type: 'string', format: 'uuid' };
const idNull = { anyOf: [id, { type: 'null' }] };
const sahkan = { type: 'boolean' };
const julat = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum });
const bahasa = { type: 'string', enum: ['ms', 'en'] };
const mod = { type: 'string', enum: MOD_HANTAR };
const ids = { type: 'array', items: id, minItems: 1, maxItems: 5000 };
const skema = (properties: Record<string, unknown>, required: string[] = []) =>
  ({ type: 'object', properties, required, additionalProperties: false });

const kelas = (args: Record<string, unknown>, laluan: string) =>
  '/api/classes/' + encodeURIComponent(wajib(args, 'class_id')) + '/' + laluan;
const katalog = '/api/admin/course-catalog';
const kerangka = '/api/admin/skill-frameworks';
const medanTetapan = {
  framework_code: teks, threshold_pct: julat(1, 100),
  pre_activity_id: idNull, post_activity_id: idNull, pre_quiz_id: idNull, post_quiz_id: idNull,
  course_hours: { type: ['number', 'null'], minimum: 0.1, maximum: 9999.9 },
  organizer_name: { type: ['string', 'null'], maxLength: 200 }, delivery_mode: mod, default_lang: bahasa,
  transcript_after_followup: {
    type: 'boolean',
    description: 'Lalai false. Jika true, kelas memakai Transkrip Pencapaian (Live Quiz dan T3) dan setiap peserta yang tamat T3 selepas ini menerimanya melalui e-mel secara automatik, sekali sahaja. Peserta yang tamat T3 sebelum ini tidak dihantar.',
  },
};
const medanKatalog = {
  id, name: teks, framework_code: teks, target_level_no: julat(1, 9),
  skill_keywords: { type: 'array', items: teks, maxItems: 30 },
  description: { type: ['string', 'null'], maxLength: 300 },
  registration_url: { type: 'string', format: 'uri' },
  hrdc_claimable: sahkan, is_active: sahkan, sort_order: { type: 'integer' },
};

function alatPautan(action: 'revoke' | 'reissue'): ToolDef {
  return {
    name: action + '_transcript_link',
    title: action === 'revoke' ? 'Tarik balik pautan transkrip' : 'Keluarkan pautan transkrip baharu',
    description: action === 'revoke'
      ? 'Tarik balik pautan pengesahan awam. Perlu confirm: true.'
      : 'Jana token awam baharu dan batalkan pautan terdahulu. Perlu confirm: true.',
    roles: ALL, write: true, inputSchema: skema({ transcript_id: id, confirm: sahkan }, ['transcript_id']),
    handler: async (args, s) => {
      const transcript_id = wajib(args, 'transcript_id');
      if (args.confirm !== true) return { dry_run: true, transcript_id, action };
      return callApi(s.accessToken, '/api/transcripts/' + encodeURIComponent(transcript_id) + '/public-link', {
        method: 'POST', body: { action, confirm: true },
      });
    },
  };
}

export const TOOLS_TRANSKRIP: ToolDef[] = [
  {
    name: 'get_transcript_settings', title: 'Baca tetapan transkrip',
    description: 'Baca kerangka, ambang, sumber pra-pasca, bahasa dan mod penghantaran kelas.',
    roles: STAFF, write: false, inputSchema: skema({ class_id: id }, ['class_id']),
    handler: (args, s) => callApi(s.accessToken, kelas(args, 'transcript-settings')),
  },
  {
    name: 'set_transcript_settings', title: 'Simpan tetapan transkrip',
    description: 'Ubah medan yang diberikan. Gunakan null untuk mengosongkan sumber, jam atau penganjur. Tukar kerangka mengabaikan tag lama. transcript_after_followup: true menghantar e-mel automatik kepada peserta selepas T3; hidupkan hanya atas arahan jelas pemilik kelas.',
    roles: STAFF, write: true, inputSchema: skema({ class_id: id, ...medanTetapan }, ['class_id']),
    handler: (args, s) => callApi(s.accessToken, kelas(args, 'transcript-settings'), {
      method: 'PATCH', body: pilih(args, Object.keys(medanTetapan)),
    }),
  },
  {
    name: 'tag_challenge_skills', title: 'Tag kemahiran Challenge',
    description: 'Simpan sehingga 100 Challenge, setiap satu dengan label kemahiran dan satu atau beberapa tahap kerangka kelas.',
    roles: STAFF, write: true, inputSchema: skema({
      class_id: id, tags: { type: 'array', minItems: 1, maxItems: 100, items: skema({
        challenge_id: id, level_nos: { type: 'array', minItems: 1, maxItems: 9, items: julat(1, 9) },
        skill_label: { type: 'string', minLength: 1, maxLength: 120 },
      }, ['challenge_id', 'level_nos', 'skill_label']) },
    }, ['class_id', 'tags']),
    handler: (args, s) => callApi(s.accessToken, kelas(args, 'challenge-skills'), {
      method: 'PUT', body: pilih(args, ['tags']),
    }),
  },
  {
    name: 'generate_transcripts', title: 'Jana transkrip',
    description: 'Jana PDF dan snapshot peserta, sehingga 25 setiap panggilan. Hantar remaining_ids sebagai participant_ids untuk menyambung.',
    roles: STAFF, write: true, inputSchema: skema({ class_id: id, participant_ids: ids, lang: bahasa }, ['class_id']),
    handler: (args, s) => callApi(s.accessToken, kelas(args, 'transcripts'), {
      method: 'POST', body: pilih(args, ['participant_ids', 'lang']),
    }),
  },
  {
    name: 'preview_transcript', title: 'Pratonton transkrip',
    description: 'Kira kandungan transkrip peserta tanpa menyimpan PDF atau menerbitkan pautan.',
    roles: STAFF, write: false, inputSchema: skema({ class_id: id, participant_id: id, lang: bahasa }, ['class_id', 'participant_id']),
    handler: (args, s) => callApi(s.accessToken, kelas(args, 'transcripts/preview'), {
      method: 'POST', body: pilih(args, ['participant_id', 'lang']),
    }),
  },
  {
    name: 'get_transcript', title: 'Baca transkrip',
    description: 'Baca transkrip peserta dan laluan muat turun berautentikasi, atau senaraikan transkrip kelas.',
    roles: STAFF, write: false, inputSchema: skema({ class_id: id, participant_id: id }, ['class_id']),
    handler: (args, s) => callApi(s.accessToken, kelas(args, 'transcripts') + qs(pilih(args, ['participant_id']))),
  },
  {
    name: 'send_transcripts', title: 'Hantar transkrip melalui e-mel',
    description: 'Semak penerima, yang dilangkau, mod dan anggaran masa. Baris gilir hanya diisi jika confirm: true. Untuk menyambung, guna remaining_ids.',
    roles: STAFF, write: true, inputSchema: skema({
      class_id: id, participant_ids: { anyOf: [ids, { const: 'all' }] }, mode: mod, confirm: sahkan,
    }, ['class_id', 'participant_ids']),
    handler: (args, s) => callApi(s.accessToken, kelas(args, 'transcripts/send'), {
      method: 'POST', body: { ...pilih(args, ['participant_ids', 'mode']), confirm: args.confirm === true },
    }),
  },
  {
    name: 'get_transcript_delivery_log', title: 'Baca log penghantaran transkrip',
    description: 'Papar masa, peserta, mod dan status baris gilir untuk kelas, dengan penapis peserta pilihan.',
    roles: STAFF, write: false, inputSchema: skema({ class_id: id, participant_id: id }, ['class_id']),
    handler: (args, s) => callApi(s.accessToken, kelas(args, 'transcripts/deliveries') + qs(pilih(args, ['participant_id']))),
  },
  {
    name: 'list_skill_frameworks', title: 'Senarai kerangka kemahiran',
    description: 'Baca kerangka, tahap dan rujukannya.',
    roles: ALL, write: false, inputSchema: skema({}),
    handler: (_, s) => callApi(s.accessToken, kerangka),
  },
  {
    name: 'upsert_skill_framework', title: 'Simpan kerangka kemahiran',
    description: 'Pentadbir mencipta atau mengemas kini kerangka dan tahap mengikut kod. Tahap sedia ada tanpa perubahan dikekalkan.',
    roles: ADMIN, write: true, inputSchema: skema({
      code: teks, name_ms: teks, name_en: teks, reference_text: { type: ['string', 'null'] },
      reference_required: sahkan, is_default: sahkan, is_active: sahkan,
      levels: { type: 'array', maxItems: 9, items: skema({
        level_no: julat(1, 9), name_ms: teks, name_en: teks,
        description_ms: { type: ['string', 'null'] }, description_en: { type: ['string', 'null'] },
      }, ['level_no', 'name_ms', 'name_en']) },
    }, ['code']),
    handler: (args, s) => callApi(s.accessToken, kerangka, { method: 'PUT', body: args }),
  },
  {
    name: 'list_course_catalog', title: 'Senarai katalog kursus',
    description: 'Baca katalog kursus dengan penapis kerangka pilihan.',
    roles: ALL, write: false, inputSchema: skema({ framework_code: teks }),
    handler: (args, s) => callApi(s.accessToken, katalog + qs(pilih(args, ['framework_code']))),
  },
  {
    name: 'upsert_course_catalog_item', title: 'Simpan kursus dalam katalog',
    description: 'Pentadbir mencipta kursus atau mengemas kini medan item dengan ID. Untuk item baharu, beri nama, kerangka, tahap dan URL HTTPS.',
    roles: ADMIN, write: true, inputSchema: skema(medanKatalog),
    handler: (args, s) => callApi(s.accessToken, katalog, { method: 'PUT', body: pilih(args, Object.keys(medanKatalog)) }),
  },
  {
    name: 'delete_course_catalog_item', title: 'Padam kursus daripada katalog',
    description: 'Padam kursus dengan ID yang diberi. Perlu confirm: true.',
    roles: ADMIN, write: true, inputSchema: skema({ id, confirm: sahkan }, ['id']),
    handler: async (args, s) => {
      const itemId = wajib(args, 'id');
      if (args.confirm !== true) return { dry_run: true, id: itemId, deleted: false };
      return callApi(s.accessToken, katalog, { method: 'DELETE', body: { id: itemId, confirm: true } });
    },
  },
  alatPautan('revoke'),
  alatPautan('reissue'),
];
