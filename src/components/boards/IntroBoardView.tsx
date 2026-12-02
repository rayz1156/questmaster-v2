'use client';
import { useEffect, useState, useRef } from "react";
import { Plus, Image as ImageIcon, Upload, X, Trash2, Pencil, Loader2, Play, Video as VideoIcon } from "lucide-react";
import {
  Board, IntroPost,
  listIntroPosts, getMyIntroPost, createOrUpdateIntroPost,
  deleteIntroPost,
} from "@/lib/boards";
import { supabase } from "@/lib/supabase";
import { parseYouTubeId } from "@/lib/video-embed";
// VideoLightbox not used here - intro videos use IntroVideoLightbox below
import ImageLightbox from "@/components/learning-board/ImageLightbox";
import { mampatImej } from "@/lib/mampatImej";
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { useBahasa } from '@/lib/i18n/BahasaProvider';

interface Props {
  board: Board;
  canManage: boolean; // educator/admin
  currentUserId: string | null;
}

async function authedFetch(input: RequestInfo, init?: RequestInit): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();
  const headers: Record<string, string> = { ...(init?.headers as any) };
  if (session?.access_token) headers['Authorization'] = `Bearer ${session.access_token}`;
  return fetch(input, { ...init, headers });
}

// KZ-V4-5: fungsi tulen avatar (gaya sahaja, tiada akses data).
// Inisial nama: '?' untuk nama kosong, huruf pertama untuk satu perkataan,
// huruf pertama + huruf terakhir untuk nama berbilang perkataan.
export function inisialNama(nama: string): string {
  const bersih = (nama || '').trim().replace(/\s+/g, ' ');
  if (!bersih) return '?';
  const bahagian = bersih.split(' ');
  if (bahagian.length === 1) return bahagian[0].charAt(0).toUpperCase();
  return (bahagian[0].charAt(0) + bahagian[bahagian.length - 1].charAt(0)).toUpperCase();
}

// Warna latar avatar ditentukan daripada nama supaya konsisten antara render.
export function warnaAvatar(nama: string): string {
  const palet = ['#5a2bd6', '#2f6fde', '#1f9254', '#b5520f', '#c2410c', '#0e7490'];
  const bersih = (nama || '').trim();
  if (!bersih) return palet[0];
  let jumlah = 0;
  for (let i = 0; i < bersih.length; i++) {
    jumlah = (jumlah + bersih.charCodeAt(i) * 31) % 9973;
  }
  return palet[jumlah % palet.length];
}

export default function IntroBoardView({ board, canManage, currentUserId }: Props) {
  const [posts, setPosts] = useState<IntroPost[]>([]);
  const confirm = useConfirm();
  const { t } = useBahasa();
  const [mine, setMine] = useState<IntroPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [openImage, setOpenImage] = useState<{ src: string; title: string | null } | null>(null);
  const [playingFile, setPlayingFile] = useState<{ fileId: string; title: string | null } | null>(null);

  const reload = async () => {
    setLoading(true);
    try {
      const [p, m] = await Promise.all([listIntroPosts(board.id), getMyIntroPost(board.id)]);
      setPosts(p);
      setMine(m);
    } catch (e: any) {
      setErr(e.message || String(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { reload(); /* eslint-disable-next-line */ }, [board.id]);

  const handleDelete = async (p: IntroPost) => {
    if (!(await confirm({ title: t('boards.intro.deleteConfirm'), tone: 'danger' }))) return;
    try { await deleteIntroPost(p.id); await reload(); }
    catch (e: any) { alert(e?.message || t('boards.intro.deleteFailed')); }
  };

  return (
    <div className="space-y-4">
      {/* KZ-V4-5: pengepala v4 di atas grid (gaya sahaja, logik kekal). */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-[24px] font-bold text-[#1f2b3a] leading-tight">
            {board.title || t('boards.intro.titleFallback')}
          </h2>
          <p className="text-[15px] text-[#526484] mt-1">
            {board.description || t('boards.intro.subtitleFallback')}
          </p>
        </div>
        {currentUserId && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-[10px] text-sm font-semibold text-white bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 shrink-0"
          >
            <Plus className="w-4 h-4" />
            {mine ? t('boards.intro.editIntro') : t('boards.intro.addIntro')}
          </button>
        )}
      </div>

      {err && <div className="p-3 rounded bg-red-50 text-red-700 text-sm">{err}</div>}
      {loading && <div className="text-sm text-ink-faint">{t('common.loading')}</div>}

      {!loading && posts.length === 0 && (
        <div className="p-8 rounded-[14px] border-2 border-dashed border-[#c9b6ff] bg-[#faf8ff] text-center">
          <ImageIcon className="w-10 h-10 mx-auto text-[#c9b6ff] mb-2" />
          <p className="text-[14px] text-[#526484]">{t('boards.intro.emptyText')}</p>
        </div>
      )}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
        {posts.map(p => {
          // Profile intro media (set via /profile) wins over the per-post media.
          const profMediaType = (p as any).author_intro_media_type as ("image"|"video"|null);
          const profImageCode = (p as any).author_intro_image_file_code as (string|null);
        // Profile intros are image-only now; videos always come from the post itself.
        const useProfile = !!(profMediaType === "image" && profImageCode);
        const postVideoId = ((p as any).video_provider_id || (p as any).video_adilo_file_id) as (string|null);
        const isVideo = (p as any).media_type === "video" && !!postVideoId;
        let thumb: string | null = null;
        if (useProfile) {
          thumb = `/api/profile/image/${profImageCode}`;
        } else {
          thumb = p.image_url || ((p as any).video_thumbnail_url || null);
        }
          // KZ-V4-5: kad v4 (gaya sahaja). Avatar bulat di atas: imej sedia ada
          // atau inisial nama dengan warna latar daripada nama. Media penuh
          // lebar diletak di bawah teks, sudut 10px. Logik klik dan kebenaran
          // sunting/padam tidak berubah.
          const cardName = (p as any).author_intro_display_name || (p as any).author_display_name || p.display_name;
          const namaKad = String(cardName || '');
          return (
            <div key={p.id} className="group relative bg-white border border-[#e5e9f2] rounded-[14px] p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:border-[#c9b6ff] transition">
              <div className="flex items-center gap-3">
                {thumb ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={thumb} alt={namaKad} className="w-10 h-10 rounded-full object-cover shrink-0 bg-canvas" />
                ) : (
                  <div className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-white text-[15px] font-bold" style={{ background: warnaAvatar(namaKad) }}>
                    {inisialNama(namaKad)}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-[15px] font-bold text-[#1f2b3a] truncate">{cardName}</div>
                  {(p as any).is_educator && (
                    <div className="inline-flex items-center gap-1 mt-0.5 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-semibold uppercase tracking-wide">{t('boards.intro.educatorBadge')}</div>
                  )}
                </div>
              </div>
              {(p.author_bio || p.description) && (
                <div className="text-[14px] text-[#364a63] mt-3 whitespace-pre-wrap break-words">{p.author_bio || p.description}</div>
              )}
              {(thumb || isVideo) && (
                <button
                  type="button"
                  onClick={() => {
                    if (isVideo && postVideoId) {
                      setPlayingFile({ fileId: postVideoId, title: cardName });
                    } else if (thumb) {
                      setOpenImage({ src: thumb, title: cardName });
                    }
                  }}
                  className="relative block w-full aspect-square bg-canvas cursor-zoom-in mt-3 rounded-[10px] overflow-hidden"
                  aria-label={isVideo ? t('boards.intro.playVideo') : t('boards.intro.viewPhoto')}
                >
                  {thumb ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={thumb} alt={namaKad} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-ink-faint">
                      <VideoIcon className="w-10 h-10" />
                    </div>
                  )}
                  {isVideo && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="bg-black/60 rounded-full p-3 group-hover:scale-110 transition">
                        <Play className="w-6 h-6 text-white fill-white" />
                      </div>
                    </div>
                  )}
                </button>
              )}
              {(canManage || p.author_id === currentUserId) && (
                <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition">
                  {p.author_id === currentUserId && (
                    <button onClick={() => setShowModal(true)} title={t('boards.intro.edit')} className="w-8 h-8 flex items-center justify-center bg-white/90 rounded shadow hover:bg-white">
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                  <button onClick={() => handleDelete(p)} title={t('boards.intro.delete')} className="w-8 h-8 flex items-center justify-center bg-white/90 rounded shadow hover:bg-white text-red-600">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {showModal && (
        <IntroUploadModal
          boardId={board.id}
          existing={mine}
          onClose={() => setShowModal(false)}
          onSaved={async () => { setShowModal(false); await reload(); }}
        />
      )}

      {openImage && (
        <ImageLightbox src={openImage.src} title={openImage.title} onClose={() => setOpenImage(null)} />
      )}
      {playingFile && (
        <IntroVideoLightbox
          boardId={board.id}
          fileId={playingFile.fileId}
          title={playingFile.title}
          onClose={() => setPlayingFile(null)}
          />
      )}
    </div>
  );
}

// Lightbox for intro videos: same UI as Learning Board's VideoLightbox but using the
// /api/intro-boards/[boardId]/embed/[fileId] endpoint.
export function IntroVideoLightbox({ boardId, fileId, title, onClose }: { boardId: string; fileId: string; title: string | null; onClose: () => void }) {
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { t } = useBahasa();
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await authedFetch(`/api/intro-boards/${boardId}/embed/${fileId}`);
        const data = await r.json();
        if (!alive) return;
        if (!r.ok) setError(data.error || t('boards.lightbox.loadFailed'));
        else setEmbedUrl(data.embedUrl);
      } catch (e: any) {
        if (alive) setError(e?.message || String(e));
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId, fileId, t]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4" onClick={onClose}>
      <div className="relative w-full max-w-5xl aspect-video bg-black rounded-[10px] overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <button aria-label={t('common.close')} onClick={onClose} className="absolute top-2 right-2 z-10 p-1.5 bg-white/10 hover:bg-white/20 rounded-md text-white"><X className="w-5 h-5" /></button>
        {title && <div className="absolute top-2 left-2 z-10 text-white text-sm bg-black/40 px-2 py-1 rounded">{title}</div>}
        {error ? (
          <div className="w-full h-full flex items-center justify-center text-red-200 text-sm p-4 text-center">{error}</div>
        ) : !embedUrl ? (
          <div className="w-full h-full flex items-center justify-center text-white">
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>
        ) : (
          <iframe src={embedUrl} className="w-full h-full" allow="autoplay; fullscreen" allowFullScreen />
        )}
      </div>
    </div>
  );
}

function IntroUploadModal({ boardId, existing, onClose, onSaved }: {
  boardId: string;
  existing: IntroPost | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const initialMedia: 'image' | 'video' = ((existing as any)?.media_type === 'video') ? 'video' : 'image';
  const [mediaType, setMediaType] = useState<'image' | 'video'>(initialMedia);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(initialMedia === 'image' ? (existing?.image_url || null) : null);
  const [ytUrl, setYtUrl] = useState('');
  const [name, setName] = useState(existing?.display_name || "");
  const [desc, setDesc] = useState(existing?.description || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { t } = useBahasa();

  const onPickImage = (f: File | null) => {
    setFile(f);
    if (f) {
      const r = new FileReader();
      r.onload = e => setPreviewUrl(e.target?.result as string);
      r.readAsDataURL(f);
    }
  };

  const submitImage = async () => {
    setErr(null);
    if (!name.trim()) { setErr(t('boards.intro.nameRequired')); return; }
    if (!previewUrl && !file) { setErr(t('boards.intro.imageRequired')); return; }
    setBusy(true);
    try {
      // 1) If a NEW file was chosen, upload it to FileLu first via our intro upload route.
      let imageUrl = existing?.image_url ?? undefined;
      let imagePath = existing?.image_path ?? undefined;
      if (file) {
        const fd = new FormData();
        fd.append('file', await mampatImej(file));
        const r = await fetch(`/api/intro-boards/${boardId}/upload-image`, { method: 'POST', body: fd, credentials: 'include' });
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          throw new Error(j?.error || t('boards.intro.uploadFailed', { status: r.status }));
        }
        const j = await r.json();
        imageUrl = j.url as string;
        imagePath = j.fileCode as string; // store the FileLu file_code in image_path so we can stream it later
      }
      // 2) Upsert the intro_post row WITHOUT re-uploading (we already pushed to FileLu).
      await createOrUpdateIntroPost({
        boardId,
        displayName: name,
        description: desc,
        imageFile: undefined,
        existingPath: imagePath,
        existingUrl: imageUrl,
      });
      onSaved();
    } catch (e: any) { setErr(e.message || String(e)); }
    finally { setBusy(false); }
  };

  const submitVideo = async () => {
    setErr(null);
    if (!name.trim()) { setErr(t('boards.intro.nameRequired')); return; }
    // KZ-039: muat naik video terus dibuang. Video intro hanya melalui
    // pautan YouTube, dan laluan ini terbuka untuk semua ahli kelas.
    const raw = ytUrl.trim();
    if (!raw) { setErr(t('boards.intro.pasteYoutube')); return; }
    if (!parseYouTubeId(raw)) { setErr(t('boards.intro.invalidYoutube')); return; }
    setBusy(true);
    try {
      const compRes = await authedFetch(`/api/intro-boards/${boardId}/video/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'youtube', youtubeUrl: raw, displayName: name, description: desc }),
      });
      const compData = await compRes.json();
      if (!compRes.ok) throw new Error(compData.error || t('boards.intro.saveFailed'));
      onSaved();
    } catch (e: any) { setErr(e.message || String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-[10px] max-w-lg w-full max-h-[90vh] overflow-auto">
        <div className="p-4 border-b flex items-center justify-between">
          <h3 className="font-semibold">{existing ? t('boards.intro.editTitle') : t('boards.intro.addTitle')}</h3>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-3">
          {/* Media-type toggle */}
          <div className="inline-flex rounded-md border border-kz-line p-0.5 text-sm">
            <button
              type="button"
              onClick={() => setMediaType('image')}
              className={`px-3 py-1 rounded ${mediaType === 'image' ? 'bg-[#f2ecff] text-[#5a2bd6]' : 'text-ink-muted hover:text-ink-strong'}`}
            >{t('boards.intro.imageTab')}</button>
            <button
              type="button"
              onClick={() => setMediaType('video')}
              className={`px-3 py-1 rounded ${mediaType === 'video' ? 'bg-[#f2ecff] text-[#5a2bd6]' : 'text-ink-muted hover:text-ink-strong'}`}
            >{t('boards.intro.videoTab')}</button>
          </div>

          {mediaType === 'image' && (
            <div
              onClick={() => fileInput.current?.click()}
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); onPickImage(e.dataTransfer.files?.[0] || null); }}
              className="border-2 border-dashed border-hairline rounded-lg p-4 text-center cursor-pointer hover:border-indigo-400 transition"
            >
              {previewUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={previewUrl} alt={t('boards.intro.previewAlt')} className="max-h-48 mx-auto rounded" />
              ) : (
                <div className="py-6 text-ink-faint">
                  <Upload className="w-8 h-8 mx-auto mb-1" />
                  <p className="text-sm">{t('boards.intro.dropImage')}</p>
                  <p className="text-xs">{t('boards.intro.imageFormats')}</p>
                </div>
              )}
              <input ref={fileInput} type="file" accept="image/*" className="hidden"
                onChange={e => onPickImage(e.target.files?.[0] || null)} />
            </div>
          )}

          {mediaType === 'video' && (
            <div className="space-y-2">
              <input
                value={ytUrl}
                onChange={e => setYtUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full px-3 py-2 border rounded-lg"
              />
              {/* KZ-039: muat naik terus dibuang; video hanya melalui pautan YouTube. */}
              <p className="text-xs text-ink-faint">{t('boards.intro.youtubeNote')}</p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-1">{t('boards.intro.nameLabel')}</label>
            <input value={name} onChange={e => setName(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg" placeholder={t('boards.intro.namePlaceholder')} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">{t('boards.intro.aboutLabel')}</label>
            <textarea value={desc} onChange={e => setDesc(e.target.value)} rows={4}
              className="w-full px-3 py-2 border rounded-lg" placeholder={t('boards.intro.aboutPlaceholder')} />
          </div>
          {err && <div className="p-2 bg-red-50 text-red-700 text-sm rounded">{err}</div>}
        </div>
        <div className="p-4 border-t flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border">{t('common.cancel')}</button>
          <button onClick={mediaType === 'image' ? submitImage : submitVideo} disabled={busy} className="px-4 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 text-white disabled:opacity-50 inline-flex items-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {t('certificates.list.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
