// lib/mcp/kajian-tools.ts
//
// KZ-UTT Fasa 4: tool MCP untuk pelan pengukuran T1, T2, T3, status susulan
// dan eksport data kajian. Semuanya memanggil route aplikasi sedia ada
// (/api/live/quizzes/[quizId]/research dan /research/export), jadi semakan
// kebenaran (requireQuizHost) dan logik tetingkap tidak disalin di sini.

import type { McpSession, Role } from "./session";
import type { ToolDef } from "./tools";
import { ApiError, callApi, callApiText } from "./api";
import { wajib } from "./tambahan-tools";

const STAFF: Role[] = ["admin", "educator"];

/** Had saiz CSV yang dipulangkan terus kepada model (aksara). */
export const HAD_CSV_MCP = 200_000;

type Pelan = Record<string, unknown>;
type ResponsKajian = { plan: Pelan | null; active?: boolean; schedule?: unknown; classLinked?: boolean; participants?: unknown[] };

const laluan = (quizId: string, akhir: string) => `/api/live/quizzes/${encodeURIComponent(quizId)}/${akhir}`;

/** Medan pelan yang boleh diubah; yang tidak diberi mengekalkan nilai lama. */
export function gabungPelan(lama: Pelan | null, args: Record<string, unknown>): Pelan {
  const asas = lama ?? {};
  const pilih = (k: string) => (args?.[k] !== undefined ? args[k] : asas[k] ?? null);
  return {
    module1_start_at: pilih("module1_start_at"),
    course_end_at: pilih("course_end_at"),
    emails_enabled: args?.emails_enabled !== undefined ? args.emails_enabled : asas.emails_enabled ?? true,
    consent_text: pilih("consent_text"),
    day_length_sec: pilih("day_length_sec") ?? 86400,
  };
}

/**
 * Simpan pelan. Jika route meminta pengesahan (e-mel akan dihantar
 * serta-merta, atau kuiz lain dalam kelas sudah aktif), pulangkan pratonton
 * dan bukan ralat, supaya AI boleh bertanya kepada pendidik dahulu.
 */
async function simpanPelan(s: McpSession, quizId: string, args: Record<string, unknown>) {
  const sedia = await callApi<ResponsKajian>(s.accessToken, laluan(quizId, "research"));
  try {
    const r = await callApi<{ plan: Pelan; schedule: unknown }>(s.accessToken, laluan(quizId, "research"), {
      method: "PUT",
      body: { ...gabungPelan(sedia.plan, args), confirm: args?.confirm === true },
    });
    return { saved: true as const, plan: r.plan, schedule: r.schedule };
  } catch (e) {
    const p = e instanceof ApiError ? (e.payload as Record<string, unknown> | undefined) : undefined;
    if (p?.code !== "CONFIRM_REQUIRED") throw e;
    return {
      saved: false as const,
      needs_confirmation: true,
      schedule: p.schedule,
      other_active_quizzes: p.otherActiveQuizzes,
      message:
        "Belum disimpan. schedule.dueNow ialah bilangan e-mel yang akan dihantar SERTA-MERTA; other_active_quizzes ialah kuiz lain " +
        "dalam kelas ini yang sudah ada susulan aktif. Maklumkan pendidik, kemudian panggil semula dengan confirm: true jika dipersetujui.",
    };
  }
}

const SAHKAN = {
  type: "boolean",
  description: "Hanya selepas pendidik bersetuju dengan pratonton needs_confirmation",
};

export const TOOLS_KAJIAN: ToolDef[] = [
  {
    name: "set_followup_test",
    title: "Hidupkan atau matikan ujian susulan (hari 80 hingga 110)",
    description:
      "Hidupkan ujian susulan bagi satu kursus. Selepas dihidupkan, Kuizen membuka ujian dan menghantar e-mel kepada setiap ahli kelas " +
      "secara automatik pada hari ke-80, dengan peringatan hari ke-87 dan ke-97 jika belum dijawab, dan menutupnya pada hari ke-110. Hari dikira " +
      "bagi setiap peserta dari tarikh Pascaujian, jika tiada Praujian, jika tiada tarikh sertai kelas. Pilih SATU kuiz berkelas bagi setiap " +
      "kursus, sebaiknya Pascaujian atau kuiz akhir (cari dengan list_live_quizzes). Kuiz itu kekal boleh digunakan seperti biasa; hanya pautan " +
      "dalam e-mel membuka versi ujian. Beri course_end_at hanya jika Pascaujian turut mahu dihantar melalui e-mel (hari 1 dan 7 selepas kursus " +
      "tamat). enabled: false menghentikan semua e-mel yang belum dihantar. Semak dengan get_followup_status.",
    roles: STAFF,
    write: true,
    inputSchema: {
      type: "object",
      properties: {
        quiz_id: { type: "string" },
        enabled: { type: "boolean", description: "Lalai true" },
        course_end_at: { type: "string", description: "Pilihan, ISO 8601. Turut menghantar Pascaujian" },
        confirm: SAHKAN,
      },
      required: ["quiz_id"],
    },
    handler: async (args, s) => {
      const hidup = args?.enabled !== false;
      const quizId = wajib(args, "quiz_id");
      if (!hidup) {
        const sedia = await callApi<ResponsKajian>(s.accessToken, laluan(quizId, "research"));
        if (!sedia.plan) return { saved: true, active: false, plan: null };
      }
      const r = await simpanPelan(s, quizId, {
        emails_enabled: hidup,
        course_end_at: args?.course_end_at,
        confirm: args?.confirm,
      });
      return r.saved ? { ...r, active: hidup } : r;
    },
  },
  {
    name: "set_research_mode",
    title: "Mod penyelidikan Praujian, Pascaujian, Susulan (T1, T2, T3)",
    description:
      "Untuk kajian sahaja. Menjadikan SELURUH Cabaran Solo kuiz ini satu ujian: log masuk wajib, satu percubaan bagi setiap titik, tiada " +
      "maklum balas betul atau salah. open_point menentukan titik yang dibuka kepada kelas sekarang (T1, T2, T3 atau closed). Kuiz tidak lagi boleh " +
      "dimainkan seperti biasa selagi mod ini hidup, jadi jangan guna pada kuiz topik atau kuiz yang dipautkan ke Moodle. Menghidupkannya pada kuiz " +
      "berkelas turut menghidupkan e-mel susulan automatik. Untuk ujian susulan sahaja, guna set_followup_test.",
    roles: STAFF,
    write: true,
    inputSchema: {
      type: "object",
      properties: {
        quiz_id: { type: "string" },
        enabled: { type: "boolean" },
        open_point: { type: "string", enum: ["T1", "T2", "T3", "closed"] },
        confirm: SAHKAN,
      },
      required: ["quiz_id"],
    },
    handler: async (args, s) => {
      const quizId = wajib(args, "quiz_id");
      const titik = args?.open_point;
      if (typeof args?.enabled !== "boolean" && titik === undefined) throw new Error("Beri enabled atau open_point");
      if (titik !== undefined && !["T1", "T2", "T3", "closed"].includes(String(titik))) {
        throw new Error("open_point mesti T1, T2, T3 atau closed");
      }
      if (args?.enabled === true) {
        // Pelan dahulu, supaya e-mel serta-merta disahkan sebelum apa-apa berubah.
        const sedia = await callApi<ResponsKajian>(s.accessToken, laluan(quizId, "research"));
        if (sedia.classLinked && !sedia.plan) {
          const r = await simpanPelan(s, quizId, { confirm: args?.confirm });
          if (!r.saved) return r;
        }
      }
      return callApi(s.accessToken, laluan(quizId, "solo"), {
        method: "POST",
        body: {
          ...(args?.enabled === true ? { enabled: true } : {}),
          ...(typeof args?.enabled === "boolean" ? { testMode: args.enabled } : {}),
          ...(titik !== undefined ? { measurePoint: titik === "closed" ? null : titik } : {}),
        },
      });
    },
  },
  {
    name: "get_measurement_survey",
    title: "Item tinjauan ujian",
    description: "Item tinjauan berskala yang dipapar selepas soalan terakhir ujian, dan sama ada ia sudah dikunci kerana ada jawapan.",
    roles: STAFF,
    write: false,
    inputSchema: { type: "object", properties: { quiz_id: { type: "string" } }, required: ["quiz_id"] },
    handler: async (args, s) => callApi(s.accessToken, laluan(wajib(args, "quiz_id"), "survey")),
  },
  {
    name: "set_measurement_survey",
    title: "Tetapkan item tinjauan ujian",
    description:
      "Ganti SELURUH senarai item tinjauan (maksimum 40). Semua atau tiada. Ditolak selepas ada jawapan peserta. scale_min 0 atau 1, " +
      "scale_max 2 hingga 10, points ialah titik yang memaparkan item itu (lalai T1, T2, T3).",
    roles: STAFF,
    write: true,
    inputSchema: {
      type: "object",
      properties: {
        quiz_id: { type: "string" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              code: { type: "string" },
              construct: { type: "string" },
              prompt: { type: "string" },
              scale_min: { type: "number" },
              scale_max: { type: "number" },
              label_min: { type: "string" },
              label_max: { type: "string" },
              points: { type: "array", items: { type: "string", enum: ["T1", "T2", "T3"] } },
            },
            required: ["prompt", "scale_min", "scale_max"],
          },
        },
      },
      required: ["quiz_id", "items"],
    },
    handler: async (args, s) =>
      callApi(s.accessToken, laluan(wajib(args, "quiz_id"), "survey"), { method: "PUT", body: { items: args?.items } }),
  },
  {
    name: "get_measurement_plan",
    title: "Pelan pengukuran Praujian (T1), Pascaujian (T2), Susulan (T3)",
    description:
      "Pelan pengukuran bagi satu Live Quiz: sama ada ujian susulan aktif (active), jadual e-mel seterusnya (schedule), masa mula Modul 1, masa tamat kursus, " +
      "suis e-mel susulan, tetingkap Pascaujian dan nilai standard (Pascaujian 14 hari; Susulan hari 80 hingga 110). Untuk status " +
      "setiap peserta guna get_followup_status.",
    roles: STAFF,
    write: false,
    inputSchema: { type: "object", properties: { quiz_id: { type: "string" } }, required: ["quiz_id"] },
    handler: async (args, s) => {
      const r = await callApi<Record<string, unknown>>(s.accessToken, `/api/live/quizzes/${wajib(args, "quiz_id")}/research`);
      return { active: r.active, schedule: r.schedule, plan: r.plan, standard: r.standard, class_linked: r.classLinked, t2_window: r.t2Window };
    },
  },
  {
    name: "set_measurement_plan",
    title: "Tetapkan pelan pengukuran",
    description:
      "Tetapan terperinci pelan pengukuran bagi Live Quiz yang dikongsi dengan kelas. Untuk menghidupkan ujian susulan sahaja, guna set_followup_test. Tarikh dalam ISO 8601. " +
      "emails_enabled lalai true (e-mel Pascaujian dan Susulan automatik kepada ahli kelas yang belum menolak atau berhenti " +
      "langganan). consent_text pilihan: kosong bermakna semua peserta dianggap bersetuju. day_length_sec hanya " +
      "untuk ujian (lalai 86400). Nilai hari Pascaujian dan Susulan ialah standard dan tidak boleh diubah.",
    roles: STAFF,
    write: true,
    inputSchema: {
      type: "object",
      properties: {
        quiz_id: { type: "string" },
        module1_start_at: { type: "string", description: "ISO 8601, atau kosong" },
        course_end_at: { type: "string", description: "ISO 8601, masa modul terakhir tamat" },
        emails_enabled: { type: "boolean", description: "Lalai true" },
        consent_text: { type: "string", description: "Pilihan, 20 hingga 5000 aksara" },
        day_length_sec: { type: "number", description: "60 hingga 86400, lalai 86400" },
        confirm: SAHKAN,
      },
      required: ["quiz_id"],
    },
    handler: async (args, s) => {
      return simpanPelan(s, wajib(args, "quiz_id"), args);
    },
  },
  {
    name: "get_followup_status",
    title: "Status susulan peserta",
    description:
      "Sama ada ujian susulan aktif, jadual e-mel seterusnya, dan status setiap ahli kelas: persetujuan (lalai setuju), tarik diri, berhenti " +
      "langganan, masa tamat Praujian, Pascaujian dan Susulan, tetingkap Susulan dan log e-mel susulan (dihantar, menunggu, dibatalkan dengan sebab).",
    roles: STAFF,
    write: false,
    inputSchema: { type: "object", properties: { quiz_id: { type: "string" } }, required: ["quiz_id"] },
    handler: async (args, s) => {
      const r = await callApi<ResponsKajian>(s.accessToken, `/api/live/quizzes/${wajib(args, "quiz_id")}/research`);
      return { active: r.active ?? false, schedule: r.schedule ?? null, participants: r.participants };
    },
  },
  {
    name: "export_measurement_data",
    title: "Eksport data Praujian (T1), Pascaujian (T2), Susulan (T3)",
    description:
      "CSV format panjang untuk analisis: satu baris bagi setiap soalan pengetahuan dan setiap item tinjauan bagi " +
      "setiap larian ujian. Tanpa nama (kod peserta hash). Lajur correct dan answered, bukan markah. Peserta yang " +
      `menolak atau tarik diri dikecualikan. Dipotong pada ${HAD_CSV_MCP} aksara.`,
    roles: STAFF,
    write: false,
    inputSchema: { type: "object", properties: { quiz_id: { type: "string" } }, required: ["quiz_id"] },
    handler: async (args, s) => {
      const r = await callApiText(s.accessToken, `/api/live/quizzes/${wajib(args, "quiz_id")}/research/export`);
      const teks = r.text.replace(/^﻿/, "");
      const baris = teks.split(/\r\n/).filter(Boolean).length - 1;
      return {
        filename: r.filename,
        rows: Math.max(0, baris),
        truncated: teks.length > HAD_CSV_MCP,
        csv: teks.slice(0, HAD_CSV_MCP),
      };
    },
  },
];
