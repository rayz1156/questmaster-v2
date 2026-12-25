"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Trophy, Users, Timer, Check, X, Flame } from "lucide-react";
import LiveLeaderboard from "@/components/LiveLeaderboard";
import RacePlayer, { type SoalanLumba } from "@/components/RacePlayer";
import BossPlayer, { type SoalanRaksasa } from "@/components/BossPlayer";
import { supabase } from "@/lib/supabase";
import { useBahasa } from "@/lib/i18n/BahasaProvider";
import { sahEmel, sahTelefon } from "@/lib/peserta-kuiz";

interface Pilihan { key: string; text: string }
// Soalan dalam cache klien (daripada laluan /questions, tiada correct_key).
interface SoalanPemain { id: string; prompt: string; options: Pilihan[] }
interface CacheSoalan { version: string; questions: SoalanPemain[] }
interface Keadaan {
  fp: string;
  status: string;
  gameMode?: "classic" | "race" | "boss";
  questionIndex: number;
  totalQuestions: number;
  serverNow: string;
  questionStartedAt: string | null;
  timeLimitSec: number | null;
  useCountdown?: boolean;
  questionId: string | null;
  version: string | null;
  myAnswer: { choiceKey: string; locked: boolean } | null;
  reveal: {
    correctKey: string | null;
    myChoice: string | null;
    isCorrect: boolean;
    pointsAwarded: number;
    streakBonus?: number;
    streak?: number;
    rank: number;
    score: number;
  } | null;
}
interface BarisPapan { rank: number; nickname: string; score: number; streak?: number }

interface Identiti {
  playerId: string;
  playerToken: string;
  nickname: string;
}

export default function SkrinMainLangsung() {
  const { code } = useParams<{ code: string }>() as { code: string };
  const kod = String(code || "").toUpperCase();
  const router = useRouter();
  const { t } = useBahasa();

  const [identiti, setIdentiti] = useState<Identiti | null>(null);
  const [dimuat, setDimuat] = useState(false);
  const [nama, setNama] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Tiket V2-007: nama berdaftar pengguna log masuk (daripada whoami).
  // null = belum semak; "" = semak selesai, tiada nama berdaftar; rentetan
  // tak kosong = nama berdaftar untuk dipapar pada skrin masuk.
  const [namaBerdaftar, setNamaBerdaftar] = useState<string | null>(null);
  // Tiket V2-012: kuiz kelas menutup sesi kepada tetamu. whoami kini
  // memulangkan classQuiz dan member, dan halaman menawarkan kad "Sign in"
  // atau "Enter class code". Aliran yang sama dengan keputusanMasuk dalam
  // src/lib/live-quiz.ts, tetapi fungsi itu tidak diimport di sini kerana
  // modul berkenaan membawa next/server ke dalam bundle klien.
  const [kuizKelas, setKuizKelas] = useState<boolean | null>(null);
  const [adaSesi, setAdaSesi] = useState(false);
  const [ahli, setAhli] = useState(false);
  const [kodRalatMasuk, setKodRalatMasuk] = useState<string | null>(null);
  // KZ-PQ: borang masuk tetamu kuiz tanpa kelas meminta nama penuh, e-mel
  // (dan telefon bila togol pendidik "Ask for WhatsApp number" dihidupkan).
  const [collectPhone, setCollectPhone] = useState(false);
  const [emel, setEmel] = useState("");
  const [telefon, setTelefon] = useState("");
  const [emelAkaun, setEmelAkaun] = useState<string | null>(null);

  const [keadaan, setKeadaan] = useState<Keadaan | null>(null);
  const [papan, setPapan] = useState<BarisPapan[] | null>(null);
  const [berbaki, setBerbaki] = useState<number | null>(null);

  // Lencana rentak (streak): rentak terakhir disimpan dalam ref supaya pil
  // semasa "asking" dan pengesanan kehilangan rentak boleh membacanya tanpa
  // mencetus render. Kehilangan rentak (jawapan salah selepas tiga betul
  // berturut-turut atau lebih) perlu render, jadi ia dalam state.
  const streakRef = useRef(0);
  const [streakHilang, setStreakHilang] = useState(false);

  // Proses setiap pendedahan SEKALI sahaja (ikut indeks soalan), kerana
  // keadaan ditinjau berulang kali semasa "revealed"; tanpa ini pil
  // "Streak lost" hilang selepas tinjauan kedua (CTO).
  const soalanDiprosesRef = useRef<number | null>(null);
  useEffect(() => {
    const r = keadaan?.reveal;
    if (!r || keadaan?.status !== "revealed") return;
    const idx = keadaan.questionIndex;
    if (soalanDiprosesRef.current === idx) return;
    soalanDiprosesRef.current = idx;
    setStreakHilang(!r.isCorrect && streakRef.current >= 3);
    streakRef.current = r.streak ?? 0;
  }, [keadaan]);

  // Cache soalan klien (Bahagian 2.4): dimuat turun sekali, disimpan dalam
  // localStorage di bawah kuizen-live-q-<kod>. Tinjauan state hanya
  // memulangkan questionId + version; jika version berbeza, muat semula.
  const [soalan, setSoalan] = useState<CacheSoalan | null>(null);
  const soalanRef = useRef<CacheSoalan | null>(null);
  const versRef = useRef<string>("");

  const muatSoalan = useCallback(async () => {
    const id = identitiRef.current;
    if (!id) return;
    try {
      const r = await fetch(`/api/live/play/${kod}/questions?playerId=${encodeURIComponent(id.playerId)}`);
      if (!r.ok) return;
      const j = await r.json();
      if (!j || !j.version) return;
      const c: CacheSoalan = { version: String(j.version), questions: (j.questions || []) as SoalanPemain[] };
      soalanRef.current = c;
      versRef.current = c.version;
      setSoalan(c);
      try { window.localStorage.setItem("kuizen-live-q-" + kod, JSON.stringify(c)); } catch { /* storan tidak tersedia */ }
    } catch { /* cuba lagi pada kitaran seterusnya */ }
  }, [kod]);

  const fpRef = useRef<string>("");
  const identitiRef = useRef<Identiti | null>(null);
  const sorokRef = useRef<number>(0); // beza jam pelayar dengan pelayan (ms)

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("kuizen-live-" + kod);
      if (raw) {
        const id = JSON.parse(raw) as Identiti;
        if (id && id.playerId && id.playerToken) {
          identitiRef.current = id;
          setIdentiti(id);
        }
      }
      // Pulihkan cache soalan yang disimpan sebelum ini (jika ada).
      const rawQ = window.localStorage.getItem("kuizen-live-q-" + kod);
      if (rawQ) {
        const c = JSON.parse(rawQ) as CacheSoalan;
        if (c && c.version && Array.isArray(c.questions)) {
          soalanRef.current = c;
          versRef.current = c.version;
          setSoalan(c);
        }
      }
    } catch { /* storan tidak tersedia */ }
    setDimuat(true);
  }, [kod]);

  // Panggil laluan questions sekali semasa menyertai (atau memulihkan
  // identiti). Klien kemudian hanya memanggilnya semula bila `version`
  // daripada state berbeza.
  useEffect(() => {
    if (identiti) muatSoalan();
  }, [identiti, muatSoalan]);

  // Tiket V2-007 + V2-012: semak whoami sekali sahaja semasa tiada identiti.
  // Kini dipanggil WALAUPUN tiada sesi (tanpa Bearer) supaya classQuiz
  // diketahui lebih awal dan kad "Sign in" boleh dipapar sebelum log masuk.
  // Jika sesi Supabase wujud, Bearer dihantar dan nama berdaftar dipulangkan;
  // skrin masuk memaparkan "Joining as <nama>" dengan medan nama dikunci.
  useEffect(() => {
    if (identiti || namaBerdaftar !== null) return;
    let hidup = true;
    const semak = async () => {
      try {
        const ses = await supabase.auth.getSession();
        const headers: Record<string, string> = ses.data.session
          ? { Authorization: `Bearer ${ses.data.session.access_token}` }
          : {};
        const r = await fetch(`/api/live/play/${kod}/whoami`, { headers });
        const j = await r.json();
        // KZ-049: kod ini sesi Arena, bukan Live: pindah ke halaman Arena.
        if (j?.arena === true) {
          window.location.replace(`/arena/${encodeURIComponent(kod)}`);
          return;
        }
        const nama = typeof j?.registeredName === "string" && j.registeredName ? j.registeredName : "";
        if (hidup) {
          setAdaSesi(!!ses.data.session);
          setKuizKelas(j?.classQuiz === true);
          setAhli(j?.member === true);
          setNamaBerdaftar(nama);
          // KZ-PQ: togol telefon pendidik dan isi awal e-mel daripada akaun.
          setCollectPhone(j?.collectPhone === true);
          const emelAkaunBaru = typeof j?.email === "string" && j.email ? j.email : null;
          setEmelAkaun(emelAkaunBaru);
          if (emelAkaunBaru && !emel) setEmel(emelAkaunBaru);
          if (nama) setNama(nama);
        }
      } catch {
        if (hidup) setNamaBerdaftar("");
      }
    };
    semak();
    return () => { hidup = false; };
  }, [identiti, kod, namaBerdaftar]);

  // Kira masa berbaki soalan semasa.
  useEffect(() => {
    const kira = () => {
      const k = keadaan;
      if (!k || k.status !== "asking" || !k.questionStartedAt || !k.timeLimitSec
          || k.useCountdown === false) {
        setBerbaki(null);
        return;
      }
      const mula = new Date(k.questionStartedAt).getTime();
      const tamat = mula + k.timeLimitSec * 1000;
      const sekarang = Date.now() - sorokRef.current;
      setBerbaki(Math.max(0, Math.ceil((tamat - sekarang) / 1000)));
    };
    kira();
    const pemasa = setInterval(kira, 250);
    return () => clearInterval(pemasa);
  }, [keadaan]);

  // Tinjauan papan pendahulu bila soalan ditutup atau sesi tamat.
  useEffect(() => {
    // Speed Race dan Boss Battle memaparkan kedudukan sendiri, tiada papan
    // pendahulu klasik (KZ-012, KZ-013).
    const perluPapan = keadaan && keadaan.gameMode !== "race" && keadaan.gameMode !== "boss"
      && (keadaan.status === "revealed" || keadaan.status === "ended");
    if (!perluPapan) { setPapan(null); return; }
    let hidup = true;
    const muat = async () => {
      try {
        const r = await fetch(`/api/live/play/${kod}/leaderboard`);
        const j = await r.json();
        if (hidup && r.ok) setPapan(j.leaderboard || []);
      } catch { /* abaikan */ }
    };
    muat();
    const pemasa = setInterval(muat, 2000);
    return () => { hidup = false; clearInterval(pemasa); };
  }, [keadaan?.status, keadaan?.gameMode, kod]);

  // Tinjauan keadaan setiap 2 saat; hantar fp terakhir diterima.
  useEffect(() => {
    if (!identiti) return;
    let hidup = true;
    const tinjau = async () => {
      const id = identitiRef.current;
      if (!id || !hidup) return;
      try {
        const url = `/api/live/play/${kod}/state?playerId=${encodeURIComponent(id.playerId)}&fp=${encodeURIComponent(fpRef.current)}`;
        const r = await fetch(url);
        const j = await r.json();
        if (!hidup) return;
        if (!r.ok) {
          setErr(j.error || t("live.play.stateReadFailed"));
          return;
        }
        setErr(null);
        if (j.noChange) return;
        fpRef.current = j.fp || "";
        if (j.serverNow) sorokRef.current = Date.now() - new Date(j.serverNow).getTime();
        setKeadaan(j as Keadaan);
        // Version berbeza bermakna guru menyunting soalan atau menekan set
        // semula, muat semula cache soalan.
        if (j.version && j.version !== versRef.current) muatSoalan();
      } catch { /* cuba lagi pada kitaran seterusnya */ }
    };
    tinjau();
    const pemasa = setInterval(tinjau, 2000);
    return () => { hidup = false; clearInterval(pemasa); };
  }, [identiti, kod, muatSoalan, t]);

  const onSertai = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const bersih = nama.trim();
    const tanpaKelas = kuizKelas === false;
    if (!namaBerdaftar && (bersih.length < 1 || bersih.length > (tanpaKelas ? 120 : 24))) {
      setErr(t("live.play.nameLength"));
      return;
    }
    // KZ-PQ: kuiz tanpa kelas, butiran tetamu disemak di pelayan juga; semakan
    // klien di sini supaya ralat jelas tanpa pusingan ke pelayan.
    const badan: Record<string, string> = { nickname: bersih };
    if (tanpaKelas) {
      if (!namaBerdaftar && !sahEmel(emel)) {
        setErr(t("live.play.emailRequired"));
        return;
      }
      badan.full_name = bersih;
      badan.email = emel.trim();
      if (collectPhone && telefon.trim()) {
        if (!sahTelefon(telefon)) {
          setErr(t("live.play.phoneRequired"));
          return;
        }
        badan.phone = telefon.trim();
      }
    }
    setBusy(true);
    try {
      // Tiket V2-007: hantar Bearer bersama POST join jika pengguna log masuk,
      // supaya pelayan boleh menetapkan nama berdaftar dan user_id pemain.
      const ses = await supabase.auth.getSession();
      const hantarJoin = (token: string | null) =>
        fetch(`/api/live/play/${kod}/join`, {
          method: "POST",
          headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(badan),
        });
      let r = await hantarJoin(ses.data.session?.access_token ?? null);
      // KZ-050: 401 sedangkan pengguna ada sesi log masuk bermakna token
      // luput: segar semula dan cuba sekali lagi sebelum meminta log masuk.
      if (r.status === 401 && ses.data.session) {
        const segar = await supabase.auth.refreshSession();
        if (segar.data.session) r = await hantarJoin(segar.data.session.access_token);
      }
      const j = await r.json();
      if (!r.ok) {
        // V2-012: kuiz kelas menolak tetamu dan bukan ahli. Papar kad yang
        // sama dengan skrin masuk supaya pengguna tahu langkah seterusnya,
        // bukan baris ralat merah sahaja.
        if (j?.code === "LOGIN_REQUIRED" || j?.code === "NOT_CLASS_MEMBER") {
          setKodRalatMasuk(j.code);
          return;
        }
        setErr(j.error || t("live.play.joinFailed"));
        return;
      }
      // Nama sebenar pemain datang daripada pelayan (boleh berbeza, cth
      // akhiran "<nama> 2" bila nama berdaftar sudah diambil).
      const namaSebenar = typeof j.nickname === "string" && j.nickname ? j.nickname : bersih;
      const id: Identiti = { playerId: j.playerId, playerToken: j.playerToken, nickname: namaSebenar };
      window.localStorage.setItem("kuizen-live-" + kod, JSON.stringify(id));
      identitiRef.current = id;
      setIdentiti(id);
    } catch {
      setErr(t("live.play.joinRetry"));
    } finally {
      setBusy(false);
    }
  };

  const onJawab = async (kunci: string) => {
    const id = identitiRef.current;
    if (!id || !keadaan || keadaan.status !== "asking" || !keadaan.questionId) return;
    if (keadaan.myAnswer) return; // sudah dikunci
    setBusy(true);
    try {
      const r = await fetch(`/api/live/play/${kod}/answer`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          playerId: id.playerId,
          playerToken: id.playerToken,
          questionId: keadaan.questionId,
          choiceKey: kunci,
        }),
      });
      const j = await r.json();
      if (!r.ok) { setErr(j.error || t("live.play.answerRejected")); return; }
      setErr(null);
      fpRef.current = ""; // paksa tinjauan penuh supaya jawapan terkunci dipapar
    } catch {
      setErr(t("live.play.answerSendFailed"));
    } finally {
      setBusy(false);
    }
  };

  const keluar = () => {
    try {
      window.localStorage.removeItem("kuizen-live-" + kod);
      window.localStorage.removeItem("kuizen-live-q-" + kod);
    } catch { /* abaikan */ }
    router.push("/live");
  };

  if (!dimuat) return null;

  if (!identiti) {
    const berdaftar = !!namaBerdaftar;
    // Aliran masuk (V2-012), cermin keputusanMasuk dalam src/lib/live-quiz.ts.
    // Kuiz kelas: tetamu diminta log masuk; pengguna log masuk tetapi bukan
    // ahli diminta menyertai kelas dahulu. kodRalatMasuk merangkumi jawapan
    // 401/403 daripada POST join supaya kad yang sama dipapar selepas cubaan.
    const perluLogMasuk =
      kodRalatMasuk === "LOGIN_REQUIRED" || (kuizKelas === true && !adaSesi);
    const bukanAhli =
      kodRalatMasuk === "NOT_CLASS_MEMBER" || (kuizKelas === true && adaSesi && !ahli);
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="card w-full max-w-sm">
          <h1 className="text-xl font-bold text-center mb-1">{t("live.play.joinTitle", { kod })}</h1>
          {perluLogMasuk ? (
            <>
              <p className="text-sm text-gray-500 text-center mb-4">
                {t("live.play.classQuizSignIn")}
              </p>
              <Link
                href={`/login?next=/live/${kod}`}
                className="btn-primary w-full py-2 block text-center"
              >
                {t("common.signIn")}
              </Link>
            </>
          ) : bukanAhli ? (
            <>
              <p className="text-sm text-gray-500 text-center mb-4">
                {t("live.play.joinClassFirst")}
              </p>
              <Link
                href="/participant/join"
                className="btn-primary w-full py-2 block text-center"
              >
                {t("live.play.enterClassCode")}
              </Link>
            </>
          ) : (
            <>
              {berdaftar ? (
                <p className="text-sm text-gray-500 text-center mb-4">
                  {t("live.play.joiningAs")} <span className="font-semibold text-gray-800">{namaBerdaftar}</span>
                </p>
              ) : (
                <p className="text-sm text-gray-500 text-center mb-4">{t("live.play.chooseName")}</p>
              )}
              <form onSubmit={onSertai}>
                <input
                  className="input w-full mb-3 rounded-xl"
                  // KZ-PQ: kuiz tanpa kelas, nama itu nama penuh peserta.
                  placeholder={kuizKelas === false && !berdaftar ? t("live.play.fullNamePlaceholder") : t("live.play.namePlaceholder")}
                  maxLength={kuizKelas === false ? 120 : 24}
                  value={nama}
                  disabled={berdaftar}
                  onChange={(e) => setNama(e.target.value)}
                  autoFocus
                />
                {/* KZ-PQ: e-mel wajib bagi tetamu kuiz tanpa kelas. */}
                {kuizKelas === false && (
                  <>
                    {!berdaftar && <input
                      className="input w-full mb-3 rounded-xl"
                      type="email"
                      inputMode="email"
                      placeholder={t("live.play.emailPlaceholder")}
                      maxLength={254}
                      value={emel}
                      onChange={(e) => setEmel(e.target.value)}
                    />}
                    {collectPhone && (
                      <input
                        className="input w-full mb-3 rounded-xl"
                        type="tel"
                        inputMode="tel"
                        aria-label={t("live.play.phonePlaceholder")}
                        placeholder={t("live.play.phonePlaceholder")}
                        maxLength={20}
                        value={telefon}
                        onChange={(e) => setTelefon(e.target.value)}
                      />
                    )}
                  </>
                )}
                {err && <div className="text-xs text-red-600 mb-2">{err}</div>}
                <button type="submit" disabled={busy} className="btn-primary w-full py-2 bg-gradient-to-r from-violet-600 to-indigo-600">
                  {busy ? t("live.play.joining") : t("common.join")}
                </button>
              </form>
            </>
          )}
          <div className="text-center mt-3">
            <Link href="/live" className="text-xs text-gray-500 hover:text-gray-800">← {t("common.back")}</Link>
          </div>
        </div>
      </div>
    );
  }

  if (!keadaan) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="card w-full max-w-md text-center">
          <p className="text-sm text-gray-500 mb-1">{t("live.play.connecting", { kod })}…</p>
          {err && <p className="text-xs text-red-600">{err}</p>}
        </div>
      </div>
    );
  }

  const k = keadaan;

  // KZ-012: sesi Speed Race mempunyai skrin sendiri. Aliran masuk di atas
  // (nama berdaftar, kuiz kelas) kekal sama untuk semua mod.
  if (k.gameMode === "race" || k.gameMode === "boss") {
    const soalanPemain = (soalan?.questions || []) as Array<SoalanLumba & SoalanRaksasa>;
    return (
      <div className="min-h-screen bg-gray-50 flex items-start sm:items-center justify-center p-4">
        <div className="w-full max-w-md py-4">
          {k.gameMode === "boss" ? (
            <BossPlayer
              kod={kod}
              playerId={identiti.playerId}
              playerToken={identiti.playerToken}
              nickname={identiti.nickname}
              soalan={soalanPemain}
              onKeluar={keluar}
            />
          ) : (
            <RacePlayer
              kod={kod}
              playerId={identiti.playerId}
              playerToken={identiti.playerToken}
              nickname={identiti.nickname}
              soalan={soalanPemain}
              onKeluar={keluar}
            />
          )}
          <div className="text-center mt-4">
            <button onClick={keluar} className="text-xs text-gray-400 hover:text-gray-700">{t("live.play.leaveSession")}</button>
          </div>
        </div>
      </div>
    );
  }

  // Render soalan daripada cache klien, bukan daripada balasan state.
  const soalanSemasa =
    soalan && k.questionId
      ? soalan.questions.find((q) => q.id === k.questionId) ?? null
      : null;
  const pendahuluSaya = papan?.find((b) => b.nickname === identiti.nickname);

  if (k.status === "ended") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-start justify-center p-4">
        <div className="w-full max-w-md space-y-4 py-6">
          <div className="card text-center">
            <Trophy className="w-10 h-10 mx-auto text-amber-500 mb-2" />
            <h1 className="text-xl font-bold mb-1">{t("live.play.sessionOver")}</h1>
            <p className="text-sm text-gray-500 mb-4">{t("live.play.thanksPlaying")}</p>
            <div className="text-3xl font-bold text-brand-purple mb-1">{k.reveal?.score ?? pendahuluSaya?.score ?? 0}</div>
            <div className="text-xs text-gray-500">{t("live.play.totalPoints")}</div>
            {(pendahuluSaya?.rank ?? 0) > 0 && (
              <div className="text-xs text-gray-500 mt-1">{t("live.play.finishedRank", { kedudukan: pendahuluSaya?.rank ?? 0 })}</div>
            )}
          </div>
          {papan && (
            <LiveLeaderboard
              rows={papan}
              limit={10}
              highlight={identiti.nickname}
              title={t("live.play.finalLbTitle")}
              subtitle={t("live.play.lbSubtitle")}
            />
          )}
          <button onClick={keluar} className="btn-primary w-full py-2">{t("live.play.exit")}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {k.status === "lobby" && (
          <div className="card text-center">
            <Users className="w-8 h-8 mx-auto text-indigo-600 mb-2" />
            <h1 className="text-xl font-bold mb-1">{t("live.play.lobby")}</h1>
            <p className="text-sm text-gray-500 mb-3">{t("live.play.waitingHost")}</p>
            <div className="text-xs text-gray-400">{t("live.play.sessionCode")} <span className="font-mono font-bold text-brand-purple">{kod}</span></div>
          </div>
        )}

        {k.status === "asking" && soalanSemasa && (
          <div className="card relative">
            {streakRef.current >= 2 && (
              <div className="absolute -top-2.5 right-4 z-10 inline-flex items-center gap-1 rounded-full bg-orange-500 px-2 py-0.5 text-xs font-semibold text-white shadow-sm">
                <Flame className="w-3.5 h-3.5" /> {streakRef.current}
              </div>
            )}
            <div className="flex items-center justify-between text-xs text-gray-500 mb-2">
              <span>{t("live.play.questionOf", { semasa: k.questionIndex + 1, jumlah: k.totalQuestions })}</span>
              <span className="flex items-center gap-1 font-semibold text-gray-700">
                <Timer className="w-4 h-4" />{" "}
                {k.useCountdown === false
                  ? t("live.play.noCountdown")
                  : berbaki !== null ? `${berbaki}s` : ","}
              </span>
            </div>
            <div className="font-semibold mb-3">{soalanSemasa.prompt}</div>
            <div className="grid grid-cols-1 gap-2">
              {soalanSemasa.options.map((o) => {
                const terkunci = !!k.myAnswer;
                const dipilih = k.myAnswer?.choiceKey === o.key;
                return (
                  <button
                    key={o.key}
                    onClick={() => onJawab(o.key)}
                    disabled={terkunci || busy || berbaki === 0}
                    className={`rounded-lg border px-3 py-2 text-left text-sm transition
                      ${dipilih ? "border-brand-purple bg-purple-50 font-semibold" : "border-gray-200 hover:border-brand-purple hover:bg-purple-50"}
                      ${terkunci && !dipilih ? "opacity-50" : ""}`}
                  >
                    <span className="font-mono mr-1">{o.key}.</span> {o.text}
                    {dipilih && <span className="float-right text-xs">{t("live.play.answerSent")}</span>}
                  </button>
                );
              })}
            </div>
            {err && <div className="text-xs text-red-600 mt-2">{err}</div>}
          </div>
        )}

        {k.status === "revealed" && soalanSemasa && (
          <div className="card">
            <div className="text-xs text-gray-500 mb-2">{t("live.play.questionOf", { semasa: k.questionIndex + 1, jumlah: k.totalQuestions })}</div>
            {/* Lencana rentak gaya Kahoot: betul berturut-turut dua kali atau
                lebih papar pil besar; salah selepas rentak panjang papar pil
                "Streak lost". Animasi pop hanya bila gerakan dibenarkan. */}
            {k.reveal?.isCorrect && (k.reveal.streak ?? 0) >= 2 && (
              <div className="flex justify-center mb-2">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-orange-500 to-red-500 px-4 py-1.5 font-semibold text-white motion-safe:animate-pop">
                  <Flame className="w-4 h-4" /> {t("live.play.streak", { n: k.reveal.streak ?? 0 })}
                </div>
              </div>
            )}
            {!k.reveal?.isCorrect && k.reveal?.myChoice && streakHilang && (
              <div className="flex justify-center mb-2">
                <div className="inline-flex items-center rounded-full bg-gray-200 px-3 py-0.5 text-xs font-medium text-gray-600">
                  {t("live.play.streakLost")}
                </div>
              </div>
            )}
            <div className={`text-center mb-3 ${k.reveal?.isCorrect ? "text-green-600" : "text-red-600"}`}>
              {k.reveal?.myChoice ? (
                <>
                  {k.reveal.isCorrect ? <Check className="w-8 h-8 mx-auto" /> : <X className="w-8 h-8 mx-auto" />}
                  <div className="font-bold">
                    {k.reveal.isCorrect
                      ? k.reveal.pointsAwarded > 0
                        ? t("live.play.correctPoints", { mata: k.reveal.pointsAwarded })
                        : t("live.play.correctNoPoints")
                      : t("live.play.wrong")}
                  </div>
                  {(k.reveal.streakBonus ?? 0) > 0 && (
                    <div className="text-xs font-semibold text-amber-600 mt-1">
                      {t("live.play.streakBonus", { bonus: k.reveal.streakBonus ?? 0, rentak: k.reveal.streak ?? 0 })}
                    </div>
                  )}
                </>
              ) : (
                <div className="font-bold text-gray-500">{t("live.play.noAnswerSent")}</div>
              )}
            </div>
            <div className="space-y-1 mb-3">
              {soalanSemasa.options.map((o) => {
                const betul = o.key === k.reveal?.correctKey;
                const pilihanSaya = o.key === k.reveal?.myChoice;
                return (
                  <div
                    key={o.key}
                    className={`rounded-lg border px-3 py-2 text-sm ${betul ? "border-green-500 bg-green-50 font-semibold text-green-800" : pilihanSaya ? "border-red-300 bg-red-50" : "border-gray-200"}`}
                  >
                    <span className="font-mono mr-1">{o.key}.</span> {o.text}
                    {pilihanSaya && !betul && <span className="text-xs float-right">{t("live.play.yourChoice")}</span>}
                    {betul && <span className="text-xs float-right">{t("live.play.correctAnswer")}</span>}
                  </div>
                );
              })}
            </div>
            <div className="text-center text-sm text-gray-600 border-t border-gray-100 pt-2">
              {t("live.play.rankPrefix")} <strong>#{k.reveal?.rank ?? ","}</strong> · {t("live.play.totalPointsLabel")} <strong>{k.reveal?.score ?? 0}</strong>
            </div>
          </div>
        )}

        {papan && k.status !== "lobby" && (
          <div className="mt-4">
            <LiveLeaderboard
              rows={papan}
              limit={5}
              highlight={identiti.nickname}
              subtitle={t("live.play.topFiveNow")}
            />
          </div>
        )}

        <div className="text-center mt-4">
          <button onClick={keluar} className="text-xs text-gray-400 hover:text-gray-700">{t("live.play.leaveSession")}</button>
        </div>
      </div>
    </div>
  );
}
