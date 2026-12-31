import { akses, badan, booleanSah, had, idSah, json, nombor, objek, RalatTranskrip, teks } from './api';
import { MOD_HANTAR, type Katalog, type Kerangka, type Tetapan } from './jenis';
import { bacaTetapan, hasil, semua } from './kumpul';
import { pelanEmelKelas } from '@/lib/sijil/kebenaranKelas';

export async function bacaTetapanKelas(req: Request, classId: string) {
  const { svc } = await akses(req, classId);
  return json(await bacaTetapan(svc, classId));
}

export async function ubahTetapanKelas(req: Request, classId: string) {
  const { svc, supa, user } = await akses(req, classId);
  had(user.id, 'settings', 20);
  const input = await badan(req);
  const { tetapan, kerangka: asal } = await bacaTetapan(svc, classId);
  const kerangka = input.framework_code === undefined ? asal : await hasil(svc.from('qm_skill_frameworks')
    .select('id,code,is_active').eq('code', teks(input.framework_code, 50)).maybeSingle<Kerangka>());
  if (!kerangka?.is_active) throw new RalatTranskrip('Active skill framework not found.');
  const baru: Tetapan = { ...tetapan, framework_id: kerangka.id };

  const sumber = [
    ['pre_activity_id', 'pre_hunt_id', 'pre_quiz_id'], ['post_activity_id', 'post_hunt_id', 'post_quiz_id'],
  ] as const;
  for (const [nama, hunt, quiz] of sumber) {
    if (nama in input) baru[hunt] = input[nama] === null ? null : idSah(input[nama]);
    if (quiz in input) baru[quiz] = input[quiz] === null ? null : idSah(input[quiz]);
    if (baru[hunt] && baru[quiz]) throw new RalatTranskrip('Select one measurement source per point.');
  }
  if (baru.pre_hunt_id && baru.pre_hunt_id === baru.post_hunt_id) {
    throw new RalatTranskrip('Pre and post activities must differ.');
  }
  if ('threshold_pct' in input) baru.threshold_pct = nombor(input.threshold_pct, 1, 100);
  if ('course_hours' in input) baru.course_hours = input.course_hours === null ? null : nombor(input.course_hours, 0.1, 9999.9, false);
  if ('organizer_name' in input) baru.organizer_name = input.organizer_name === null ? null : teks(input.organizer_name, 200);
  if ('delivery_mode' in input) {
    const mod = MOD_HANTAR.find(v => v === input.delivery_mode);
    if (!mod) throw new RalatTranskrip('Invalid delivery mode.');
    baru.delivery_mode = mod;
  }
  if ('default_lang' in input) {
    if (input.default_lang !== 'ms' && input.default_lang !== 'en') throw new RalatTranskrip('Invalid language.');
    baru.default_lang = input.default_lang;
  }
  if ('transcript_after_followup' in input) {
    baru.transcript_after_followup = booleanSah(input.transcript_after_followup);
    if (baru.transcript_after_followup && !tetapan.transcript_after_followup && !(await pelanEmelKelas(supa, classId))) {
      throw new RalatTranskrip('Automatic transcript emails require a Pro or Institution plan.', 403);
    }
  }
  const { error } = await svc.from('qm_class_transcript_settings').upsert({
    ...baru, updated_by: user.id, updated_at: new Date().toISOString(),
  });
  if (error?.code === '23514' || error?.code === '23503') throw new RalatTranskrip('Invalid measurement source or class settings.');
  if (error) throw new Error(error.message);
  return json({
    tetapan: baru,
    warning: asal.id !== kerangka.id ? 'Tags from the previous framework will be ignored. Tag the challenges for the current framework.' : null,
  });
}

export async function tagCabaran(req: Request, classId: string) {
  const { svc, user } = await akses(req, classId);
  had(user.id, 'tags', 20);
  const { tags } = await badan(req);
  if (!Array.isArray(tags) || !tags.length || tags.length > 100) throw new RalatTranskrip('Provide 1 to 100 tags.');
  const input = tags.map(raw => {
    const t = objek(raw);
    if (!Array.isArray(t.level_nos) || !t.level_nos.length || t.level_nos.length > 9) throw new RalatTranskrip('Invalid levels.');
    return {
      challenge_id: idSah(t.challenge_id), level_nos: Array.from(new Set(t.level_nos.map(n => nombor(n, 1, 9)))),
      skill_label: teks(t.skill_label, 120),
    };
  });
  if (new Set(input.map(t => t.challenge_id)).size !== input.length) throw new RalatTranskrip('Duplicate challenge.');
  const { error } = await svc.rpc('qm_transcript_set_tags', { p_class: classId, p_actor: user.id, p_tags: input });
  if (error?.code === '23514') throw new RalatTranskrip('Challenge or level does not belong to this class framework.');
  if (error) throw new Error(error.message);
  return json({ tagged: input.length });
}

export async function senaraiKerangka(req: Request) {
  const { supa } = await akses(req);
  return json({ frameworks: await semua((a, b) => supa.from('qm_skill_frameworks')
    .select('id,code,name_ms,name_en,reference_text,reference_required,is_default,is_active,qm_skill_levels(id,level_no,name_ms,name_en,description_ms,description_en)')
    .order('code').range(a, b)) });
}

export async function simpanKerangka(req: Request) {
  const { supa, user } = await akses(req, undefined, true);
  had(user.id, 'frameworks', 20);
  const input = await badan(req);
  const code = teks(input.code, 50);
  if (!/^[a-z][a-z0-9_]*$/.test(code)) throw new RalatTranskrip('Invalid framework code.');
  const lama = await hasil(supa.from('qm_skill_frameworks').select('id,code,name_ms,name_en,reference_text,reference_required,is_default,is_active')
    .eq('code', code).maybeSingle<Kerangka>());
  const pilih = (k: 'reference_required' | 'is_default' | 'is_active', lalai: boolean) =>
    input[k] === undefined ? lama?.[k] ?? lalai : booleanSah(input[k]);
  const reference_required = pilih('reference_required', false);
  const reference_text = input.reference_text === undefined ? lama?.reference_text ?? null
    : input.reference_text === null ? null : teks(input.reference_text, 300);
  if (reference_required && !reference_text) throw new RalatTranskrip('Reference text is required.');
  const is_default = pilih('is_default', false);
  const is_active = pilih('is_active', true);
  if (is_default && !is_active) throw new RalatTranskrip('The default framework must be active.');
  if (lama?.is_default && !is_default) throw new RalatTranskrip('Choose a different default framework first.');
  const item = {
    code, name_ms: teks(input.name_ms ?? lama?.name_ms, 100), name_en: teks(input.name_en ?? lama?.name_en, 100),
    reference_required, reference_text, is_default, is_active,
  };
  const levels = input.levels ?? [];
  if (!Array.isArray(levels) || levels.length > 9 || (!lama && !levels.length)) throw new RalatTranskrip('Provide 1 to 9 levels.');
  const tahap = levels.map(raw => {
    const l = objek(raw);
    return {
      level_no: nombor(l.level_no, 1, 9), name_ms: teks(l.name_ms, 100), name_en: teks(l.name_en, 100),
      description_ms: l.description_ms == null ? null : teks(l.description_ms, 300),
      description_en: l.description_en == null ? null : teks(l.description_en, 300),
    };
  });
  if (new Set(tahap.map(r => r.level_no)).size !== tahap.length) throw new RalatTranskrip('Duplicate level.');
  const { data, error } = await supa.rpc('qm_transcript_save_framework', { p_framework: item, p_levels: tahap });
  if (error?.code === '23514') throw new RalatTranskrip('Invalid framework or levels.');
  if (error) throw new Error(error.message);
  return json({ framework_id: data });
}

const MEDAN_KATALOG = 'id,name,framework_id,target_level_no,skill_keywords,description,registration_url,hrdc_claimable,is_active,sort_order';

export async function senaraiKatalog(req: Request) {
  const { supa, svc, admin } = await akses(req);
  const code = new URL(req.url).searchParams.get('framework_code');
  const framework = code ? await hasil(supa.from('qm_skill_frameworks').select('id').eq('code', code).maybeSingle<{ id: string }>()) : null;
  if (code && !framework) return json({ courses: [] });
  const client = admin ? svc : supa;
  return json({ courses: await semua((a, b) => {
    const q = client.from('qm_course_catalog').select(MEDAN_KATALOG);
    return (framework ? q.eq('framework_id', framework.id) : q).order('sort_order').order('id').range(a, b);
  }) });
}

export async function simpanKatalog(req: Request) {
  const { svc, user } = await akses(req, undefined, true);
  had(user.id, 'catalog', 20);
  const input = await badan(req);
  const id = input.id === undefined ? undefined : idSah(input.id);
  const lama = id ? await hasil(svc.from('qm_course_catalog').select(MEDAN_KATALOG).eq('id', id).maybeSingle<Katalog>()) : null;
  if (id && !lama) throw new RalatTranskrip('Course not found.', 404);
  const framework = input.framework_code === undefined && lama ? { id: lama.framework_id }
    : await hasil(svc.from('qm_skill_frameworks').select('id').eq('code', teks(input.framework_code, 50)).maybeSingle());
  if (!framework) throw new RalatTranskrip('Skill framework not found.');
  const url = teks(input.registration_url ?? lama?.registration_url, 2048);
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('Invalid URL');
  } catch { throw new RalatTranskrip('Provide an HTTPS registration URL.'); }
  const kata = input.skill_keywords ?? lama?.skill_keywords ?? [];
  if (!Array.isArray(kata) || kata.length > 30) throw new RalatTranskrip('Invalid skill keywords.');
  const pilihan = (k: 'hrdc_claimable' | 'is_active', lalai: boolean) =>
    input[k] === undefined ? lama?.[k] ?? lalai : booleanSah(input[k]);
  const item = {
    name: teks(input.name ?? lama?.name, 200), framework_id: framework.id,
    target_level_no: nombor(input.target_level_no ?? lama?.target_level_no, 1, 9),
    skill_keywords: Array.from(new Set(kata.map(v => teks(v, 120)))),
    description: input.description === undefined ? lama?.description ?? null
      : input.description === null ? null : teks(input.description, 300),
    registration_url: url, hrdc_claimable: pilihan('hrdc_claimable', false),
    is_active: pilihan('is_active', true), sort_order: nombor(input.sort_order ?? lama?.sort_order ?? 0, -2147483648, 2147483647),
  };
  const jadual = svc.from('qm_course_catalog');
  const { data, error } = await (id ? jadual.update(item).eq('id', id) : jadual.insert(item)).select(MEDAN_KATALOG).single();
  if (error?.code === '23503') throw new RalatTranskrip('Level does not belong to the framework.');
  if (error) throw new Error(error.message);
  return json({ course: data });
}

export async function padamKatalog(req: Request) {
  const { svc, user } = await akses(req, undefined, true);
  had(user.id, 'catalog', 20);
  const input = await badan(req);
  const id = idSah(input.id);
  if (input.confirm !== true) return json({ dry_run: true, id, deleted: false });
  const rekod = await hasil(svc.from('qm_course_catalog').delete().eq('id', id).select('id').maybeSingle());
  if (!rekod) throw new RalatTranskrip('Course not found.', 404);
  return json({ deleted: true, id });
}
