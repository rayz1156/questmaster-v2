'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { formatDuration, hostnameFromUrl, type LearningCard, type LearningCardType, type LearningColumn } from '@/lib/learning-boards';
import VideoLightbox from './VideoLightbox';
import ImageLightbox from './ImageLightbox';
import { supabase } from '@/lib/supabase';
import { useCapabilities } from '@/lib/useCapabilities';
import { showPrompt, showConfirm } from '@/components/ui/promptModal';
import { importLearningBoardFromClass, listMyEducatorClasses } from '@/lib/data';
import type { EducatorClassRow } from '@/lib/types';
import { mampatImej } from '@/lib/mampatImej';
import { FolderInput } from 'lucide-react';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { terjemahBilangan, type KunciKamus } from '@/lib/i18n';
import { useBahasa } from '@/lib/i18n/BahasaProvider';


/** Wrap fetch() to attach the Supabase access token from localStorage so
 *  our /api/learning-boards/* routes can authenticate the request. */
async function authedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  const headers = new Headers(init.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}

type Snapshot = {
  board: { id: string; title: string; description: string | null; adilo_project_id: string | null } | null;
  columns: Array<LearningColumn & { cards: LearningCard[] }>;
};

export default function LearningBoardView({ classId, isEditor }: { classId: string; isEditor: boolean }) {
  const { t } = useBahasa();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const confirm = useConfirm();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playingFileId, setPlayingFileId] = useState<{ fileId: string; title: string | null } | null>(null);
  const [openImage, setOpenImage] = useState<{ src: string; title: string | null } | null>(null);
  const [addCardTarget, setAddCardTarget] = useState<{ columnId: string; insertIndex: number | null } | null>(null);
  const [editCardTarget, setEditCardTarget] = useState<LearningCard | null>(null);
  const [openMenuColumnId, setOpenMenuColumnId] = useState<string | null>(null);
  // Rangka sesi: jalur 210px di kiri, panel bacaan lebar di kanan.
  const paneRef = useRef<HTMLDivElement | null>(null);
  const [activeColumnId, setActiveColumnId] = useState<string | null>(null);
  const goToColumn = useCallback((columnId: string, index: number) => {
    setActiveColumnId(columnId);
    const el = paneRef.current?.children?.[index] as HTMLElement | undefined;
    if (el) el.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  }, []);
  // Drag-and-drop state (editor only)
  const [dragCardId, setDragCardId] = useState<string | null>(null);
  // --- Import learning board from another class ---
  const [impOpen, setImpOpen] = useState(false);
  const [impClasses, setImpClasses] = useState<EducatorClassRow[]>([]);
  const [impLoading, setImpLoading] = useState(false);
  const [impSourceId, setImpSourceId] = useState('');
  const [impMode, setImpMode] = useState<'replace'|'append'>('append');
  const [impBusy, setImpBusy] = useState(false);
  const [impErr, setImpErr] = useState<string | null>(null);
  const openImport = async () => {
    setImpOpen(true); setImpErr(null); setImpSourceId(''); setImpMode('append');
    setImpLoading(true);
    try {
      const rows = await listMyEducatorClasses();
      setImpClasses((rows || []).filter((r) => r.id !== classId));
    } catch (e: any) { setImpErr(e?.message || t('boards.learning.importFailed')); }
    finally { setImpLoading(false); }
  };
  const onImport = async () => {
    if (!impSourceId) { setImpErr(t('boards.learning.importPickFirst')); return; }
    if (impMode === 'replace' && !(await confirm({ title: t('boards.learning.importConfirmReplace'), tone: 'danger' }))) return;
    setImpBusy(true); setImpErr(null);
    try {
      const res = await importLearningBoardFromClass(classId, impSourceId, impMode);
      setImpOpen(false);
      alert(t('boards.learning.imported', { lajur: res.columns, kad: res.cards, mod: res.mode }));
      if (typeof window !== 'undefined') window.location.reload();
    } catch (e: any) { setImpErr(e?.message || t('boards.learning.importFailed')); }
    finally { setImpBusy(false); }
  };

  const [dragColumnId, setDragColumnId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ columnId: string; index: number } | null>(null);
  const [dragColId, setDragColId] = useState<string | null>(null);
  const [colDropIdx, setColDropIdx] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const r = await authedFetch(`/api/learning-boards/${classId}`);
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || t('papanKelas.failedToLoad'));
      setSnap(data);
      setError(null);
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  }, [classId, t]);

  useEffect(() => { refresh(); }, [refresh]);

  const layoutStorageKey = `lb_layout_${classId}`;
  const [layoutMode, setLayoutMode] = useState<'columns' | 'mood'>('columns');
  useEffect(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem(layoutStorageKey) : null;
      if (saved === 'mood' || saved === 'columns') setLayoutMode(saved);
    } catch {}
  }, [layoutStorageKey]);
  const changeLayout = (m: 'columns' | 'mood') => {
    setLayoutMode(m);
    try { window.localStorage.setItem(layoutStorageKey, m); } catch {}
  };

  const moveCard = useCallback(async (cardId: string, payload: any) => {
    try {
      await authedFetch(`/api/learning-boards/${classId}/cards/${cardId}/move`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } finally { refresh(); }
  }, [classId, refresh]);
  const moveColumn = useCallback(async (columnId: string, payload: any) => {
    try {
      await authedFetch(`/api/learning-boards/${classId}/columns/${columnId}/move`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } finally { refresh(); }
  }, [classId, refresh]);

  if (loading && !snap) return <div className="text-ink-muted p-8">{t('common.loading')}</div>;
  if (error) return <div className="text-red-600 p-8">{t('boards.learning.errorPrefix', { mesej: error })}</div>;
  if (!snap || !snap.board) {
    return (
      <div className="text-ink-muted p-8">
        {isEditor ? t('boards.learning.noBoardEditor') : t('boards.learning.noBoardStudent')}
      </div>
    );
  }

  return (
    <div className="h-full">
      <div className="px-4 pt-3 flex items-center justify-end">
        {/* KZ-V4-4: segmen susun atur gaya v4 (putih, sempadan #dbdfea, sudut 10px). */}
        <div className="inline-flex rounded-[10px] border border-[#dbdfea] bg-white overflow-hidden text-[14px]">
          <button
            type="button"
            onClick={() => changeLayout('columns')}
            className={`px-3.5 py-1.5 font-medium transition ${layoutMode === 'columns' ? 'bg-[#f2ecff] text-[#5a2bd6]' : 'text-ink-muted hover:text-ink'}`}
            title={t('boards.learning.layoutColumnsTitle')}
          >{t('boards.learning.layoutColumns')}</button>
          <button
            type="button"
            onClick={() => changeLayout('mood')}
            className={`px-3.5 py-1.5 font-medium transition border-l border-[#dbdfea] ${layoutMode === 'mood' ? 'bg-[#f2ecff] text-[#5a2bd6]' : 'text-ink-muted hover:text-ink'}`}
            title={t('boards.learning.layoutMoodTitle')}
          >{t('boards.learning.layoutMood')}</button>
          {isEditor && (
            <>
              <button type="button" onClick={openImport} disabled={impBusy} title={t('boards.learning.importBtnTitle')} className="ml-3 btn-quiet disabled:opacity-40"><FolderInput className="w-3.5 h-3.5"/>{t('boards.learning.importBtn')}</button>
              <AiThumbnailBatchButton classId={classId} onDone={refresh} />
            </>
          )}
        </div>
      </div>
      {playingFileId && (
        <VideoLightbox
          classId={classId}
          fileId={playingFileId.fileId}
          title={playingFileId.title}
          onClose={() => setPlayingFileId(null)}
        />
      )}
      {openImage && (
        <ImageLightbox
          src={openImage.src}
          title={openImage.title}
          onClose={() => setOpenImage(null)}
        />
      )}

      {layoutMode === 'mood' ? (
        /* KZ-V4-4: rel sesi di kiri, grid kad di kanan; rel di atas grid pada skrin kecil. */
        <div className="mx-4 mt-2 mb-8 flex flex-col lg:flex-row gap-4 items-stretch">
          <SessionRail
            columns={snap.columns}
            activeId={activeColumnId}
            isEditor={isEditor}
            dragCardId={null}
            atasGridKecil
            onSelect={(cid) => setActiveColumnId((prev) => (prev === cid ? null : cid))}
          >
            {isEditor && <NewColumnButton classId={classId} onCreated={refresh} penuh />}
          </SessionRail>
          <MoodBoardGrid
            classId={classId}
            snap={snap}
            isEditor={isEditor}
            activeColumnId={activeColumnId}
            onPlayVideo={(fileId, title) => setPlayingFileId({ fileId, title })}
            onOpenImage={(src, title) => setOpenImage({ src, title })}
            onChanged={refresh}
            onEdit={setEditCardTarget}
            moveCard={moveCard}
            onAddCard={async (columnId: string, insertIndex?: number | null) => {
              try { await refresh(); } catch {}
              setAddCardTarget({ columnId, insertIndex: typeof insertIndex === 'number' ? insertIndex : null });
            }}
          />
        </div>
      ) : (
      <div
        className="flex gap-6 px-4 pt-4 pb-4 h-[calc(100vh-180px)] min-h-[520px]"
        onClick={() => setOpenMenuColumnId(null)}
      >
        <SessionRail
          columns={snap.columns}
          activeId={activeColumnId ?? snap.columns[0]?.id ?? null}
          isEditor={isEditor}
          dragCardId={dragCardId}
          onSelect={goToColumn}
          onDropCard={(columnId) => {
            if (dragCardId) moveCard(dragCardId, { action: 'to', columnId, position: 0 });
            setDragCardId(null); setDragColumnId(null); setDropTarget(null);
          }}
        />
        <div ref={paneRef} className="flex-1 min-w-0 flex gap-4 overflow-x-auto">
        {snap.columns.map((col, ci) => (
          <ColumnCard
            key={col.id}
            classId={classId}
            column={col}
            columnIndex={ci}
            totalColumns={snap.columns.length}
            isEditor={isEditor}
            onPlayVideo={(fileId, title) => setPlayingFileId({ fileId, title })}
            onOpenImage={(src, title) => setOpenImage({ src, title })}
            onAddCard={async (insertIndex?: number | null) => {
                  // Refresh first to ensure column still exists (avoid 'Column not found' from stale UI)
                  try { await refresh(); } catch {}
                  setAddCardTarget({ columnId: col.id, insertIndex: typeof insertIndex === 'number' ? insertIndex : null });
                }}
            onChanged={refresh}
          onEdit={setEditCardTarget}
            menuOpen={openMenuColumnId === col.id}
            onToggleMenu={(open) => setOpenMenuColumnId(open ? col.id : null)}
            dragCardId={dragCardId}
            dragColumnId={dragColumnId}
            dropTarget={dropTarget}
            onCardDragStart={(cId, colId) => { setDragCardId(cId); setDragColumnId(colId); }}
            onCardDragEnd={() => { setDragCardId(null); setDragColumnId(null); setDropTarget(null); }}
            onCardDragOver={(colId, idx) => setDropTarget({ columnId: colId, index: idx })}
            onCardDrop={(colId, idx) => { if (dragCardId) moveCard(dragCardId, { action: 'to', columnId: colId, position: idx }); setDragCardId(null); setDragColumnId(null); setDropTarget(null); }}
            moveCard={moveCard}
            moveColumn={moveColumn}
            dragColId={dragColId}
            colDropIdx={colDropIdx}
            onColumnDragStart={(id) => setDragColId(id)}
            onColumnDragEnd={() => { setDragColId(null); setColDropIdx(null); }}
            onColumnDragOverIndex={(i) => setColDropIdx(i)}
            onColumnDrop={(i) => { if (dragColId) moveColumn(dragColId, { action: 'to', position: i }); setDragColId(null); setColDropIdx(null); }}
          />
        ))}

        {isEditor && (
          <NewColumnButton classId={classId} onCreated={refresh} />
        )}
        </div>
      </div>
      )}

      {editCardTarget && (
        <EditCardModal
          classId={classId}
          card={editCardTarget}
          onClose={() => setEditCardTarget(null)}
          onSaved={() => { setEditCardTarget(null); refresh(); }}
        />
      )}
      {addCardTarget && (
        <AddCardModal
          classId={classId}
          columnId={addCardTarget.columnId}
          insertIndex={addCardTarget.insertIndex}
          onClose={() => setAddCardTarget(null)}
          onCreated={() => { setAddCardTarget(null); refresh(); setTimeout(() => refresh(), 15000); }}
        />
      )}
    {impOpen && (
   <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" >
        <div onClick={(e)=>e.stopPropagation()} className="w-full max-w-md rounded-[14px] bg-white border border-kz-line p-5 shadow-2xl">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-ink-strong">{t('boards.learning.importTitle')}</h3>
            <button onClick={()=>setImpOpen(false)} disabled={impBusy} className="text-ink-faint hover:text-ink-strong">✕</button>
          </div>
          <p className="text-xs text-ink-muted mb-3">{t('boards.learning.importDesc')}</p>
          <label className="block text-xs font-medium text-ink-muted mb-1">{t('boards.learning.importSource')}</label>
          <select value={impSourceId} onChange={(e)=>setImpSourceId(e.target.value)} disabled={impLoading || impBusy} className="w-full border border-hairline rounded-[10px] px-3 py-2 text-sm mb-4 bg-white">
            <option value="">{impLoading ? t('common.loading') : t('boards.learning.importSelectClass')}</option>
            {impClasses.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
          </select>
          <label className="block text-xs font-medium text-ink-muted mb-1">{t('boards.learning.importMode')}</label>
          <div className="space-y-1.5 mb-4">
            <label className="flex items-start gap-2 text-sm cursor-pointer">
              <input type="radio" name="impmode" value="append" checked={impMode==='append'} onChange={()=>setImpMode('append')} className="mt-1"/>
              <span><span className="font-medium">{t('boards.learning.importAppend')}</span> <span className="text-xs text-ink-faint">{t('boards.learning.importAppendNote')}</span></span>
            </label>
            <label className="flex items-start gap-2 text-sm cursor-pointer">
              <input type="radio" name="impmode" value="replace" checked={impMode==='replace'} onChange={()=>setImpMode('replace')} className="mt-1"/>
              <span><span className="font-medium text-red-700">{t('boards.learning.importReplace')}</span> <span className="text-xs text-ink-faint">{t('boards.learning.importReplaceNote')}</span></span>
            </label>
          </div>
          {impErr && <div className="text-xs text-red-600 mb-2">{impErr}</div>}
          <div className="flex items-center justify-end gap-2">
            <button onClick={()=>setImpOpen(false)} disabled={impBusy} className="px-3 py-1.5 rounded-[10px] border border-hairline text-ink-muted hover:bg-canvas text-sm disabled:opacity-60">{t('common.cancel')}</button>
            <button onClick={onImport} disabled={impBusy || !impSourceId} className="px-3 py-1.5 rounded-[10px] bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 text-white text-sm disabled:opacity-60">{impBusy ? t('boards.learning.importing') : t('boards.learning.importGo')}</button>
          </div>
        </div>
      </div>
    )}
    </div>
  );
}


/** Rangka sesi. Satu jalur yang menamakan setiap sesi pada papan dan berapa
 *  banyak item di dalamnya. Ia juga sasaran lepas, jadi kad boleh dipindah ke
 *  sesi yang tidak kelihatan pada skrin. KZ-V4-4: gaya v4 (kad putih
 *  #e5e9f2 sudut 14px, sesi aktif #f2ecff / #5a2bd6, sasaran panas putus-putus
 *  #854fff). Pengendali seret dan lepas KEKAL seperti asal. */
function SessionRail({
  columns,
  activeId,
  isEditor,
  dragCardId,
  atasGridKecil,
  onSelect,
  onDropCard,
  children,
}: {
  columns: Array<LearningColumn & { cards: LearningCard[] }>;
  activeId: string | null;
  isEditor: boolean;
  dragCardId: string | null;
  /** KZ-V4-4: true = lebar penuh di atas grid pada skrin kecil (mod mood). */
  atasGridKecil?: boolean;
  onSelect: (columnId: string, index: number) => void;
  onDropCard?: (columnId: string) => void;
  children?: ReactNode;
}) {
  const [over, setOver] = useState<string | null>(null);
  const { t } = useBahasa();
  if (columns.length === 0) return null;
  return (
    <nav
      className={`${atasGridKecil ? 'w-full lg:w-[260px]' : 'hidden lg:block w-[260px]'} shrink-0 bg-white border border-[#e5e9f2] rounded-[14px] p-4 overflow-y-auto max-h-full`}
      aria-label={t('boards.learning.sessionsTitle')}
    >
      <div className="px-1 pb-2 text-[12px] font-bold uppercase tracking-wide text-[#6e7f99]">{t('boards.learning.sessionsTitle')}</div>
      {columns.map((col, i) => {
        const active = activeId === col.id;
        const hot = !!dragCardId && over === col.id;
        return (
          <button
            key={col.id}
            type="button"
            onClick={() => onSelect(col.id, i)}
            onDragOver={(e) => {
              if (!isEditor || !dragCardId) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setOver(col.id);
            }}
            onDragLeave={() => setOver((v) => (v === col.id ? null : v))}
            onDrop={(e) => {
              if (!isEditor || !dragCardId) return;
              e.preventDefault();
              setOver(null);
              onDropCard?.(col.id);
            }}
            className={`w-full text-left rounded-[10px] px-2.5 py-2 mb-0.5 flex items-center justify-between gap-2 transition ${
              hot ? 'bg-[#faf8ff] border border-dashed border-[#854fff]' : active ? 'bg-[#f2ecff]' : 'hover:bg-[#f7f7f9]'
            }`}
          >
            <span className={`text-[14px] truncate ${active ? 'text-[#5a2bd6] font-bold' : 'text-[#1f2b3a] font-medium'}`}>{col.title}</span>
            <span className="shrink-0 rounded-full bg-[#eef1f6] px-2 text-[12px] leading-5 text-[#6e7f99]">{col.cards.length}</span>
          </button>
        );
      })}
      {children}
    </nav>
  );
}

function ColumnCard({
  classId,
  column,
  columnIndex,
  totalColumns,
  isEditor,
  onPlayVideo,
  onOpenImage,
  onAddCard,
  onChanged,
  onEdit,
  menuOpen,
  onToggleMenu,
  dragCardId,
  dragColumnId,
  dropTarget,
  onCardDragStart,
  onCardDragEnd,
  onCardDragOver,
  onCardDrop,
  moveCard,
  moveColumn,
  dragColId,
  colDropIdx,
  onColumnDragStart,
  onColumnDragEnd,
  onColumnDragOverIndex,
  onColumnDrop,
}: {
  classId: string;
  column: LearningColumn & { cards: LearningCard[] };
  columnIndex: number;
  totalColumns: number;
  isEditor: boolean;
  onPlayVideo: (fileId: string, title: string | null) => void;
  onOpenImage: (src: string, title: string | null) => void;
  onAddCard: (insertIndex?: number | null) => void;
  onChanged: () => void;
  onEdit: (card: LearningCard) => void;
  menuOpen: boolean;
  onToggleMenu: (open: boolean) => void;
  dragCardId: string | null;
  dragColumnId: string | null;
  dropTarget: { columnId: string; index: number } | null;
  onCardDragStart: (cardId: string, columnId: string) => void;
  onCardDragEnd: () => void;
  onCardDragOver: (columnId: string, index: number) => void;
  onCardDrop: (columnId: string, index: number) => void;
  moveCard: (cardId: string, payload: any) => Promise<void>;
  moveColumn: (columnId: string, payload: any) => Promise<void>;
  dragColId: string | null;
  colDropIdx: number | null;
  onColumnDragStart: (columnId: string) => void;
  onColumnDragEnd: () => void;
  onColumnDragOverIndex: (index: number) => void;
  onColumnDrop: (index: number) => void;
}) {
  const { t } = useBahasa();
  const renameColumn = async () => {
    const next = await showPrompt({ title: t('boards.learning.renameTitle'), initialValue: column.title, confirmLabel: t('boards.learning.saveLabel') });
    if (!next || next === column.title) return;
    await authedFetch(`/api/learning-boards/${classId}/columns/${column.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: next }),
    });
    onToggleMenu(false);
    onChanged();
  };
  const deleteColumn = async () => {
    const ok = await showConfirm({ title: t('boards.learning.deleteColumnTitle', { tajuk: column.title }), description: t('boards.learning.deleteColumnDesc'), confirmLabel: t('boards.learning.deleteLabel'), tone: "danger" }); if (!ok) return;
    await authedFetch(`/api/learning-boards/${classId}/columns/${column.id}`, { method: 'DELETE' });
    onToggleMenu(false);
    onChanged();
  };

  const isColDragging = dragColId === column.id;
  const isColDropAfter = !!(isEditor && dragColId && dragColId !== column.id && colDropIdx === columnIndex);
  return (
    <div
      className={`flex-shrink-0 w-[340px] bg-white rounded-[14px] border ${isColDragging ? 'opacity-40 border-brand-purple' : isColDropAfter ? 'border-brand-purple ring-2 ring-[#EAE6FC]' : 'border-[#e5e9f2]'} transition flex flex-col self-start max-h-full overflow-hidden`}
      onDragOver={(e) => {
        if (!isEditor) return;
        if (dragColId && dragColId !== column.id) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          onColumnDragOverIndex(columnIndex);
        }
      }}
      onDrop={(e) => {
        if (!isEditor) return;
        if (dragColId && dragColId !== column.id) {
          e.preventDefault();
          onColumnDrop(columnIndex);
        }
      }}
    >
      <div
        className="flex items-center gap-2 px-3 py-2.5 border-b border-hairline"
        draggable={isEditor}
        onDragStart={(e) => {
          if (!isEditor) return;
          e.dataTransfer.effectAllowed = 'move';
          try { e.dataTransfer.setData('text/plain', `col:${column.id}`); } catch {}
          onColumnDragStart(column.id);
        }}
        onDragEnd={() => onColumnDragEnd()}
      >
        <span className={`select-none ${isEditor ? 'text-ink-muted cursor-grab active:cursor-grabbing' : 'text-ink-faint'}`} aria-hidden title={isEditor ? t('boards.learning.dragColumnTitle') : ''}>≡</span>
        <div className="flex-1 flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-[10px] flex items-center justify-center shrink-0" style={{ background: `linear-gradient(135deg, ${cardGradient(column.title || column.id).from}, ${cardGradient(column.title || column.id).to})` }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
        </div>
        <h3 className="flex-1 text-[15px] font-bold text-ink-strong truncate">{column.title}</h3>
      </div>
        {isEditor && (
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              className="text-ink-muted hover:text-ink-strong px-1"
              aria-label={t('boards.learning.columnMenu')}
              onClick={() => onToggleMenu(!menuOpen)}
            >…</button>
            {menuOpen && (
              <div className="absolute right-0 top-7 z-20 bg-white border border-kz-line rounded-[10px] shadow-lg w-44 text-sm">
                <button onClick={renameColumn} className="w-full text-left px-3 py-2 hover:bg-canvas text-ink-muted">{t('boards.learning.rename')}</button>
                <div className="h-px bg-kz-line" />
                <button disabled={columnIndex === 0} onClick={() => { onToggleMenu(false); moveColumn(column.id, { action: 'first' }); }} className="w-full text-left px-3 py-2 hover:bg-canvas text-ink-muted disabled:opacity-40 disabled:cursor-not-allowed">{t('boards.learning.moveToFirst')}</button>
                <button disabled={columnIndex === 0} onClick={() => { onToggleMenu(false); moveColumn(column.id, { action: 'left' }); }} className="w-full text-left px-3 py-2 hover:bg-canvas text-ink-muted disabled:opacity-40 disabled:cursor-not-allowed">{t('boards.learning.moveLeft')}</button>
                <button disabled={columnIndex >= totalColumns - 1} onClick={() => { onToggleMenu(false); moveColumn(column.id, { action: 'right' }); }} className="w-full text-left px-3 py-2 hover:bg-canvas text-ink-muted disabled:opacity-40 disabled:cursor-not-allowed">{t('boards.learning.moveRight')}</button>
                <button disabled={columnIndex >= totalColumns - 1} onClick={() => { onToggleMenu(false); moveColumn(column.id, { action: 'last' }); }} className="w-full text-left px-3 py-2 hover:bg-canvas text-ink-muted disabled:opacity-40 disabled:cursor-not-allowed">{t('boards.learning.moveToLast')}</button>
                <div className="h-px bg-kz-line" />
                <button onClick={deleteColumn} className="w-full text-left px-3 py-2 hover:bg-canvas text-red-600">{t('boards.learning.deleteLabel')}</button>
              </div>
            )}
          </div>
        )}
      </div>

      {isEditor && (
        <button
          onClick={() => onAddCard()}
          className="mx-3 my-3 flex items-center justify-center gap-2 py-2.5 rounded-[10px] border border-dashed text-sm font-medium transition group"
          style={{ borderColor: cardGradient(column.title || column.id).from + '40', color: cardGradient(column.title || column.id).from, background: cardGradient(column.title || column.id).from + '0d' }}
          aria-label={t('boards.learning.addResource')}
        >
          <span className="w-5 h-5 rounded-full flex items-center justify-center text-white text-xs" style={{ background: `linear-gradient(135deg, ${cardGradient(column.title || column.id).from}, ${cardGradient(column.title || column.id).to})` }}>+</span>
          <span>{t('boards.learning.addResource')}</span>
        </button>
      )}

      <div
        className="px-3 pb-3 space-y-3 overflow-y-auto flex-1 min-h-0 custom-scroll"
        onDragOver={(e) => {
          if (!isEditor || !dragCardId) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
        }}
        onDrop={(e) => {
          if (!isEditor || !dragCardId) return;
          // Drop at end if dropping on empty area
          e.preventDefault();
          onCardDrop(column.id, column.cards.length);
        }}
      >
        {column.cards.length === 0 && !isEditor && (
          <div className="text-ink-faint text-xs text-center py-6">{t('boards.learning.noItems')}</div>
        )}
        {column.cards.length === 0 && isEditor && dragCardId && (
          <div
            className={`h-16 rounded-[10px] border-2 border-dashed ${dropTarget && dropTarget.columnId === column.id ? 'border-[#854fff] bg-[#faf8ff]' : 'border-kz-line'}`}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; onCardDragOver(column.id, 0); }}
            onDrop={(e) => { e.preventDefault(); onCardDrop(column.id, 0); }}
          />
        )}
        {column.cards.map((card, idx) => {
          const isDragging = dragCardId === card.id;
          const showIndicatorBefore = isEditor && dragCardId && dropTarget && dropTarget.columnId === column.id && dropTarget.index === idx && dragCardId !== card.id;
          return (
            <div key={card.id}>
              {showIndicatorBefore && (
                <div className="h-1.5 bg-[#854fff] rounded-full mb-2" aria-hidden />
              )}
              {isEditor && (
                <InsertCardStrip onClick={() => onAddCard(idx)} />
              )}
              <div
                className={isDragging ? 'opacity-40' : ''}
                draggable={isEditor}
                onDragStart={(e) => {
                  if (!isEditor) return;
                  e.dataTransfer.effectAllowed = 'move';
                  try { e.dataTransfer.setData('text/plain', `card:${card.id}`); } catch {}
                  onCardDragStart(card.id, column.id);
                }}
                onDragEnd={() => onCardDragEnd()}
                onDragOver={(e) => {
                  if (!isEditor || !dragCardId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'move';
                  // Decide drop position: above or below this card based on cursor Y
                  const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                  const before = (e.clientY - rect.top) < rect.height / 2;
                  onCardDragOver(column.id, before ? idx : idx + 1);
                }}
                onDrop={(e) => {
                  if (!isEditor || !dragCardId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                  const before = (e.clientY - rect.top) < rect.height / 2;
                  onCardDrop(column.id, before ? idx : idx + 1);
                }}
              >
                <CardRenderer
                  classId={classId}
                  card={card}
                  cardIndex={idx}
                  totalCards={column.cards.length}
                  isEditor={isEditor}
                  onPlayVideo={onPlayVideo}
                  onOpenImage={onOpenImage}
                  onChanged={onChanged}
              onEdit={onEdit}
                  moveCard={moveCard}
                />
              </div>
            </div>
          );
        })}
        {isEditor && dragCardId && dropTarget && dropTarget.columnId === column.id && dropTarget.index === column.cards.length && (
          <div className="h-1.5 bg-[#854fff] rounded-full" aria-hidden />
        )}
        {isEditor && column.cards.length > 0 && (
          <InsertCardStrip onClick={() => onAddCard(column.cards.length)} />
        )}
      </div>
    </div>
  );
}

function InsertCardStrip({ onClick }: { onClick: () => void }) {
  const { t } = useBahasa();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('boards.learning.insertHere')}
      className="group block w-full my-1 py-1 flex items-center justify-center text-ink-faint hover:text-[#854fff] transition-colors"
    >
      <span className="flex-1 h-px bg-kz-line group-hover:bg-[#c9b6ff] transition-colors" />
      <span className="mx-2 w-5 h-5 rounded-full border border-current flex items-center justify-center text-xs leading-none">+</span>
      <span className="flex-1 h-px bg-kz-line group-hover:bg-[#c9b6ff] transition-colors" />
    </button>
  );
}

function NewColumnButton({ classId, onCreated, penuh }: { classId: string; onCreated: () => void; penuh?: boolean }) {
  const { t } = useBahasa();
  const [busy, setBusy] = useState(false);
  const create = async () => {
    const title = await showPrompt({ title: t('boards.learning.newColumnTitle'), placeholder: t('boards.learning.newColumnPlaceholder'), confirmLabel: t('boards.learning.createLabel') });
    if (!title) return;
    setBusy(true);
    try {
      await authedFetch(`/api/learning-boards/${classId}/columns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      onCreated();
    } finally { setBusy(false); }
  };
  return (
    <button
      onClick={create}
      disabled={busy}
      className={`flex-shrink-0 ${penuh ? 'w-full mt-2' : 'w-72 self-start'} bg-[#faf8ff] hover:bg-[#f2ecff] border-2 border-dashed border-[#c9b6ff] hover:border-[#854fff] rounded-[14px] text-[#5a2bd6] hover:text-[#3f1f9e] text-sm font-medium py-3 transition`}
    >{t('boards.learning.newColumnBtn')}</button>
  );
}


// Wakelet-style deterministic gradient palette derived from a string (hostname).
/**
 * Link-card thumbnail with graceful fallback.
 * Some sources (Google Drive, Wakelet, etc.) block cross-origin hotlinking of
 * their preview images, so an OG image URL can 404 or be refused. Rather than
 * show a broken-image glyph, we fall back to the same tasteful gradient tile
 * used for links that have no image at all.
 */
function LinkThumb({ src, alt, grad, letter }: { src: string | null | undefined; alt: string; grad: { from: string; to: string }; letter: string }) {
  const { t } = useBahasa();
  const [failed, setFailed] = useState(false);
  const showImage = !!src && !failed;
  if (showImage) {
    return (
      <div className="aspect-video bg-canvas rounded-[10px] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src as string}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
        />
      </div>
    );
  }
  return (
    <div className="aspect-video rounded-[10px] overflow-hidden flex items-center justify-center relative"
         style={{ background: `linear-gradient(135deg, ${grad.from} 0%, ${grad.to} 100%)` }}>
      <div className="w-14 h-14 rounded-[10px] bg-white/95 flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
        <span className="text-2xl font-bold tracking-tight" style={{ color: grad.from }}>{letter}</span>
      </div>
      <div className="absolute bottom-2 right-2 inline-flex items-center gap-1 bg-white/95 text-ink-muted text-[10px] font-medium px-1.5 py-0.5 rounded shadow-sm" title={t('boards.learning.openLinkTitle')}>{t('boards.learning.openLink')}</div>
    </div>
  );
}

function cardGradient(seed: string): { from: string; to: string } {
  const palettes: Array<{ from: string; to: string }> = [
    { from: "#a78bfa", to: "#ec4899" },
    { from: "#6366f1", to: "#8b5cf6" },
    { from: "#10b981", to: "#34d399" },
    { from: "#f59e0b", to: "#ef4444" },
    { from: "#fb923c", to: "#f97316" },
    { from: "#06b6d4", to: "#3b82f6" },
    { from: "#ef4444", to: "#f43f5e" },
    { from: "#84cc16", to: "#10b981" },
  ];
  let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return palettes[h % palettes.length];
}

// KZ-V4-4: peta warna label jenis kad gaya v4 (di atas tajuk kad, mod mood).
const WARNA_JENIS_KAD: Record<LearningCardType, string> = {
  video: '#2f6fde',
  link: '#1f9254',
  image: '#b5520f',
  text: '#526484',
  file: '#854fff',
  chatbot: '#5a2bd6',
};
// Kunci i18n label jenis kad (en/ms, ditambah dalam KZ-V4-4).
const KUNCI_JENIS_KAD: Record<LearningCardType, KunciKamus> = {
  video: 'boards.learning.typeVideo',
  link: 'boards.learning.typeLink',
  image: 'boards.learning.typeImage',
  text: 'boards.learning.typeText',
  file: 'boards.learning.typeFile',
  chatbot: 'boards.learning.typeChatbot',
};

function CardRenderer({
  classId,
  card,
  cardIndex,
  totalCards,
  isEditor,
  mood,
  onPlayVideo,
  onOpenImage,
  onChanged,
  onEdit,
  moveCard,
}: {
  classId: string;
  card: LearningCard;
  cardIndex: number;
  totalCards: number;
  isEditor: boolean;
  /** KZ-V4-4: true bila kad berada dalam grid mood; kad mood telanjang
   *  (krom kad dibawa oleh pembalut .mood-card) dan membawa label jenis v4. */
  mood?: boolean;
  onPlayVideo: (fileId: string, title: string | null) => void;
  onOpenImage: (src: string, title: string | null) => void;
  onChanged: () => void;
  onEdit: (card: LearningCard) => void;
  moveCard: (cardId: string, payload: any) => Promise<void>;
}) {
  const { t } = useBahasa();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleDelete = async () => {
    const ok = await showConfirm({ title: t('boards.learning.deleteCardTitle'), description: t('boards.learning.deleteCardDesc'), confirmLabel: t('boards.learning.deleteLabel'), tone: "danger" }); if (!ok) return;
    await authedFetch(`/api/learning-boards/${classId}/cards/${card.id}`, { method: 'DELETE' });
    onChanged();
  };

  const Body = () => {
    if (card.card_type === 'video') {
      return (
        <button
          className="block w-full text-left"
          onClick={() => { const vid = (card as any).video_provider_id || card.adilo_file_id; if (vid) onPlayVideo(vid, card.title); }}
        >
          <div className="relative aspect-video bg-white rounded-[10px] overflow-hidden">
            {card.video_thumbnail_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={card.video_thumbnail_url} alt={card.title || ''} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-ink-faint text-xs">{t('boards.learning.processing')}</div>
            )}
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="bg-black/60 rounded-full w-12 h-12 flex items-center justify-center text-white">▶</div>
            </div>
            {card.video_duration_seconds ? (
              <div className="absolute bottom-1 right-1 bg-black/50 text-white text-[10px] px-1.5 py-0.5 rounded">
                {formatDuration(card.video_duration_seconds)}
              </div>
            ) : null}
          </div>
        </button>
      );
    }
    if (card.card_type === 'link' && card.link_url) {
      if ((card as any).is_qr && card.link_image_url) {
        return (
          <div className="relative">
            <button
              type="button"
              onClick={() => onOpenImage(card.link_image_url!, card.title || 'QR code')}
              className="block w-full bg-white rounded-[10px] overflow-hidden cursor-zoom-in group"
              aria-label={t('boards.learning.qrViewAria')}
            >
              <div className="aspect-square bg-white p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={card.link_image_url} alt={card.title || 'QR code'} className="w-full h-full object-contain transition-opacity group-hover:opacity-90" />
              </div>
            </button>
            <a
              href={card.link_url}
              target="_blank"
              rel="noopener noreferrer"
              className="absolute bottom-1 right-1 inline-flex items-center gap-1 bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 text-white text-[11px] px-2 py-0.5 rounded-[10px]"
              title={t('boards.learning.openLinkTitle')}
            >{t('boards.learning.openLink')}</a>
          </div>
        );
      }
      // Thumbnail block: real image, OR a deterministic Wakelet-style gradient with the hostname letter.
      const host = card.link_url ? hostnameFromUrl(card.link_url) : '';
      const grad = cardGradient(host || card.id);
      const letter = (host || '?').replace(/^www\./, '').charAt(0).toUpperCase();
      return (
        <a href={card.link_url} target="_blank" rel="noopener noreferrer" className="block group relative">
          <LinkThumb src={card.link_image_url} alt={card.link_title || ''} grad={grad} letter={letter} />
        </a>
      );
    }
  if (card.card_type === 'image' && card.image_url) {
    return (
      <button
        type="button"
        onClick={() => onOpenImage(card.image_url!, card.title || null)}
        className="block w-full rounded-[10px] overflow-hidden bg-white cursor-zoom-in group"
        aria-label={t('boards.learning.imageFullAria')}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={card.image_url} alt={card.title || ''} referrerPolicy="no-referrer" loading="lazy" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} className="w-full object-cover transition-opacity group-hover:opacity-90" />
      </button>
    );
  }
  if (card.card_type === 'chatbot' && card.chatbot_url) {
    return <ChatbotCardBody url={card.chatbot_url} title={card.title} />;
  }
    if (card.card_type === 'file' && card.file_url) {
      const ext = (card.file_extension || '').toLowerCase();
      const sizeKb = card.file_size_bytes ? Math.round(card.file_size_bytes / 1024) : null;
      const sizeLabel = sizeKb == null ? '' : sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
      const iconBg =
        ext === 'pdf' ? 'bg-red-100 text-red-700' :
        ext === 'doc' || ext === 'docx' ? 'bg-blue-100 text-blue-700' :
        ext === 'xls' || ext === 'xlsx' || ext === 'csv' ? 'bg-emerald-100 text-emerald-700' :
        ext === 'ppt' || ext === 'pptx' ? 'bg-orange-100 text-orange-700' :
        ext === 'zip' || ext === 'rar' || ext === '7z' ? 'bg-amber-100 text-amber-800' :
        'bg-canvas text-ink-muted';
      return (
        <a
          href={card.file_url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-[10px] bg-white p-2 hover:bg-canvas transition-colors"
          title={card.file_name || ''}
        >
          <div className={`w-12 h-14 rounded-[10px] flex items-center justify-center text-[10px] font-bold ${iconBg}`}>
            {ext ? ext.toUpperCase().slice(0, 4) : 'FILE'}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-ink-strong truncate">{card.file_name || card.title || 'File'}</div>
            <div className="text-xs text-ink-faint">{sizeLabel}</div>
          </div>
        </a>
      );
    }
    return null;
  };

  const SiteHeader = () => {
    if (card.card_type !== 'link') return null;
    const host = card.link_site_name || (card.link_url ? hostnameFromUrl(card.link_url) : '');
    if (!host) return null;
    return (
      <div className={`flex items-center gap-1.5 mb-2 ${mood ? 'text-[14px] text-[#6e7f99]' : 'text-xs text-ink-faint'}`}>
        {card.link_favicon_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.link_favicon_url} alt="" referrerPolicy="no-referrer" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} className="w-4 h-4 rounded" />
        ) : (
          <span aria-hidden>🔗</span>
        )}
        <span className="truncate">{host}</span>
      </div>
    );
  };

  const title = card.card_type === 'link' ? (card.link_title || card.title) : (card.card_type === 'file' ? (card.title || card.file_name) : card.title);
  const desc = card.card_type === 'link' ? (card.link_description || card.description) : card.description;

  return (
    <div
      className={`relative transition-all duration-150 ${
        mood
          ? 'p-4'
          : 'bg-white border border-kz-line rounded-[14px] p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-[#c9b6ff] hover:shadow-[0_4px_16px_rgba(15,23,42,0.08)]'
      }`}
    >
      <div className="flex items-center gap-2 mb-2">
        <span className="text-ink-faint select-none flex-shrink-0" aria-hidden>≡</span>
        <div className="flex-1" />
        {isEditor && (
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              className="text-ink-muted hover:text-ink-strong px-1"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={t('boards.learning.cardMenu')}
            >…</button>
            {menuOpen && (
              <div className="absolute right-0 top-6 z-20 bg-white border border-kz-line rounded-[10px] shadow-lg w-44 text-sm">
                <button disabled={cardIndex === 0} onClick={() => { setMenuOpen(false); moveCard(card.id, { action: 'top' }); }} className="w-full text-left px-3 py-2 hover:bg-canvas text-ink-muted disabled:opacity-40 disabled:cursor-not-allowed">{t('boards.learning.moveToTop')}</button>
                <button disabled={cardIndex === 0} onClick={() => { setMenuOpen(false); moveCard(card.id, { action: 'up' }); }} className="w-full text-left px-3 py-2 hover:bg-canvas text-ink-muted disabled:opacity-40 disabled:cursor-not-allowed">{t('boards.learning.moveUp')}</button>
                <button disabled={cardIndex >= totalCards - 1} onClick={() => { setMenuOpen(false); moveCard(card.id, { action: 'down' }); }} className="w-full text-left px-3 py-2 hover:bg-canvas text-ink-muted disabled:opacity-40 disabled:cursor-not-allowed">{t('boards.learning.moveDown')}</button>
                <button disabled={cardIndex >= totalCards - 1} onClick={() => { setMenuOpen(false); moveCard(card.id, { action: 'bottom' }); }} className="w-full text-left px-3 py-2 hover:bg-canvas text-ink-muted disabled:opacity-40 disabled:cursor-not-allowed">{t('boards.learning.moveToBottom')}</button>
                <div className="h-px bg-kz-line" />
                <button onClick={() => { setMenuOpen(false); onEdit(card); }} className="w-full text-left px-3 py-2 hover:bg-canvas text-ink-muted">{t('boards.learning.editLabel')}</button>
              <button onClick={async () => {
                  setMenuOpen(false);
                  try {
                    const r = await authedFetch(`/api/learning-boards/${classId}/cards/${card.id}/ai-thumbnail`, { method: 'POST' });
                    if (!r.ok) { const d = await r.json().catch(()=>({})); throw new Error(d.error || 'Failed'); }
                    onChanged();
                  } catch (e: any) {
                    alert(t('boards.learning.aiThumbFailed', { ralat: e?.message || t('common.unknownError') }));
                  }
                }} className="w-full text-left px-3 py-2 hover:bg-canvas text-[#854fff]">{t('boards.learning.aiThumbMenu')}</button>
              <button onClick={handleDelete} className="w-full text-left px-3 py-2 hover:bg-canvas text-red-600">{t('boards.learning.deleteLabel')}</button>
              </div>
            )}
          </div>
        )}
      </div>
      <SiteHeader />
      <Body />
      {(title || desc) && (
        card.card_type === 'link' && card.link_url ? (
          <a href={card.link_url} target="_blank" rel="noopener noreferrer" className="block mt-2 group">
            {mood && <div className="text-[12px] font-bold uppercase tracking-wide" style={{ color: WARNA_JENIS_KAD[card.card_type] }}>{t(KUNCI_JENIS_KAD[card.card_type])}</div>}
            {title && <div className={mood ? 'text-[16px] font-bold text-[#1f2b3a] leading-snug line-clamp-2 mb-1' : 'text-ink-strong text-sm font-semibold leading-snug mb-1 group-hover:text-[#5a2bd6] transition-colors'}>{title}</div>}
            {desc && <div className="text-ink-muted text-xs leading-snug whitespace-pre-wrap break-words">{desc}</div>}
          </a>
        ) : (
          <div className="mt-2">
            {mood && <div className="text-[12px] font-bold uppercase tracking-wide" style={{ color: WARNA_JENIS_KAD[card.card_type] }}>{t(KUNCI_JENIS_KAD[card.card_type])}</div>}
            {title && <div className={mood ? 'text-[16px] font-bold text-[#1f2b3a] leading-snug line-clamp-2 mb-1' : 'text-ink-strong text-sm font-semibold leading-snug mb-1'}>{title}</div>}
            {desc && <div className="text-ink-muted text-xs leading-snug whitespace-pre-wrap break-words">{desc}</div>}
          </div>
        )
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Add Card Modal
// ---------------------------------------------------------------------------

function AddCardModal({
  classId,
  columnId,
  insertIndex,
  onClose,
  onCreated,
}: {
  classId: string;
  columnId: string;
  insertIndex?: number | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [tab, setTab] = useState<LearningCardType | 'qr' | 'youtube'>('link');
  const { t } = useBahasa();
  // KZ-017: keupayaan dalam konteks kelas supaya pelajar mengikut kebenaran
  // pemilik kelas, bukan hanya bendera akaun sendiri.
  const caps = useCapabilities(classId);
  return (
  <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" >
      <div
        className="bg-white border border-kz-line rounded-[14px] w-full max-w-xl p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-semibold">{t('boards.learning.addCardTitle')}</h3>
          <button onClick={onClose} className="text-ink-muted hover:text-ink-strong">✕</button>
        </div>
        <div className="flex flex-wrap gap-1 mb-5 bg-white p-1 rounded-[10px]">
          {/* KZ-039: tab 'video' (muat naik terus) dan 'chatbot' dibuang;
              kad video hanya melalui tab 'youtube' (pautan luar). */}
          {(['link', 'qr', 'text', 'file', 'image', 'youtube'] as Array<LearningCardType | 'qr' | 'youtube'>).map((jenis) => (
            <button
              key={jenis}
              onClick={() => setTab(jenis)}
              className={`px-3 py-1.5 rounded-[10px] text-sm capitalize border ${tab === jenis ? 'bg-[#f2ecff] text-[#5a2bd6] border-[#c9b6ff]' : 'bg-white border-hairline text-ink-muted hover:text-ink'}`}
            >{t(jenis === 'link' ? 'boards.learning.tabLink' : jenis === 'qr' ? 'boards.learning.tabQr' : jenis === 'text' ? 'boards.learning.tabText' : jenis === 'file' ? 'boards.learning.tabFile' : jenis === 'image' ? 'boards.learning.tabImage' : 'boards.learning.tabYoutube')}</button>
          ))}
        </div>
        {tab === 'youtube' && <YouTubeForm classId={classId} columnId={columnId} insertIndex={insertIndex ?? null} onCreated={onCreated} />}
        {tab === 'link'  && <LinkForm  classId={classId} columnId={columnId} insertIndex={insertIndex ?? null} onCreated={onCreated} />}
          {tab === 'qr'    && <QRForm    classId={classId} columnId={columnId} insertIndex={insertIndex ?? null} onCreated={onCreated} />}
        {tab === 'image' && <ImageForm classId={classId} columnId={columnId} insertIndex={insertIndex ?? null} onCreated={onCreated} />}
        {tab === 'file'  && (caps.canUploadFiles
          ? <FileForm  classId={classId} columnId={columnId} insertIndex={insertIndex ?? null} onCreated={onCreated} />
          : <div className="text-sm rounded-lg bg-violet-50 border border-violet-200 text-violet-800 px-3 py-2">{t('boards.learning.uploadDisabled')}</div>)}
        {tab === 'text'  && <TextForm  classId={classId} columnId={columnId} insertIndex={insertIndex ?? null} onCreated={onCreated} />}
      </div>
    </div>
  );
}

function YouTubeForm({ classId, columnId, insertIndex, onCreated }: { classId: string; columnId: string; insertIndex: number | null; onCreated: () => void }) {
  const { t } = useBahasa();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    if (!url.trim()) { setErr(t('boards.learning.ytUrlRequired')); return; }
    setBusy(true); setErr(null);
    try {
      const r = await authedFetch(`/api/learning-boards/${classId}/cards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ columnId, cardType: 'youtube', youtubeUrl: url.trim(), title: title || null, description: description || null, insertIndex }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || t('boards.learning.failedGeneric'));
      onCreated();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=..."
        className="w-full bg-white border border-hairline rounded-[10px] px-3 py-2 text-ink-strong text-sm" />
      <p className="text-xs text-ink-faint">{t('boards.learning.ytNote')}</p>
      {/* KZ-039: muat naik video terus dibuang; ini satu-satunya jalan untuk video. */}
      <p className="text-xs text-ink-faint">{t('boards.learning.ytVideoNote')}</p>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('boards.learning.titleOptional')}
        className="w-full bg-white border border-hairline rounded-[10px] px-3 py-2 text-ink-strong text-sm" />
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('boards.learning.descOptional')} rows={2}
        className="w-full bg-white border border-hairline rounded-[10px] px-3 py-2 text-ink-strong text-sm" />
      {err && <div className="text-red-600 text-xs">{err}</div>}
      <button onClick={submit} disabled={busy || !url.trim()}
        className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 disabled:opacity-50 text-white font-medium rounded-[10px] py-2 text-sm">{busy ? t('boards.learning.adding') : t('boards.learning.addYt')}</button>
    </div>
  );
}

function LinkForm({ classId, columnId, insertIndex, onCreated }: { classId: string; columnId: string; insertIndex: number | null; onCreated: () => void }) {
  const { t } = useBahasa();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [autoMeta, setAutoMeta] = useState<{ title?: string; description?: string; image?: string; siteName?: string; favicon?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Fetch preview when URL is committed (debounced via blur or button)
  const fetchPreview = async () => {
    if (!url) return;
    setPreviewLoading(true); setErr(null);
    try {
      const pres = await authedFetch(`/api/learning-boards/link-preview?url=${encodeURIComponent(url)}`);
      const meta = await pres.json();
      if (!pres.ok) throw new Error(meta.error || t('boards.learning.previewFailed'));
      setAutoMeta(meta);
      if (!title && meta.title) setTitle(meta.title);
      if (!description && meta.description) setDescription(meta.description);
      if (!imageUrl && meta.image) setImageUrl(meta.image);
    } catch (e: any) { setErr(e.message || t('boards.learning.previewFailed')); }
    finally { setPreviewLoading(false); }
  };

  const uploadCustomThumb = async (file: File) => {
    if (!file) return;
    setUploading(true); setErr(null);
    try {
      const fd = new FormData(); fd.append('file', await mampatImej(file));
      const r = await authedFetch(`/api/learning-boards/${classId}/upload-file`, { method: 'POST', body: fd });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || t('boards.learning.uploadFailed'));
      setImageUrl(data.fileluFileUrl || data.fileUrl);
    } catch (e: any) { setErr(e.message || t('boards.learning.uploadFailed')); }
    finally { setUploading(false); }
  };

  const submit = async () => {
    if (!url) return;
    setBusy(true); setErr(null);
    try {
      // If preview hasn't been fetched yet, try it once silently.
      let meta = autoMeta;
      if (!meta) {
        try {
          const pres = await authedFetch(`/api/learning-boards/link-preview?url=${encodeURIComponent(url)}`);
          if (pres.ok) meta = await pres.json();
        } catch {}
      }
      const r = await authedFetch(`/api/learning-boards/${classId}/cards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          columnId,
          cardType: 'link',
          linkUrl: url,
          title: title || meta?.title || null,
          description: description || meta?.description || null,
          linkTitle: title || meta?.title || null,
          linkDescription: description || meta?.description || null,
          linkImageUrl: imageUrl || meta?.image || null,
          linkSiteName: meta?.siteName || null,
          linkFaviconUrl: meta?.favicon || null,
          insertIndex,
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || t('boards.learning.failedGeneric'));
      onCreated();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          value={url} onChange={(e) => setUrl(e.target.value)}
          onBlur={() => { if (url && !autoMeta) fetchPreview(); }}
          placeholder="https://..."
          className="flex-1 bg-white border border-hairline rounded-[10px] px-3 py-2 text-ink-strong text-sm"
        />
        <button
          type="button"
          onClick={fetchPreview}
          disabled={!url || previewLoading}
          className="bg-white border border-hairline hover:bg-canvas text-ink-muted text-sm px-3 rounded-[10px] disabled:opacity-50"
        >{previewLoading ? '...' : t('boards.learning.previewBtn')}</button>
      </div>

      {(imageUrl || autoMeta) && (
        <div className="border border-kz-line rounded-[10px] p-3 bg-canvas">
          <div className="text-xs text-ink-faint mb-2">{t('boards.learning.previewLabel')}</div>
          {imageUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={imageUrl} alt="" className="w-full aspect-video object-cover rounded-md mb-2 bg-white" />
          ) : (
            <div className="w-full aspect-video rounded-md bg-gradient-to-br from-indigo-500 to-purple-500 mb-2" />
          )}
          <input
            value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder={t('boards.learning.titlePlaceholder')}
            className="w-full bg-white border border-hairline rounded-[10px] px-2 py-1.5 text-sm text-ink-strong mb-2"
          />
          <textarea
            value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder={t('boards.learning.descOptional')}
            rows={2}
            className="w-full bg-white border border-hairline rounded-[10px] px-2 py-1.5 text-sm text-ink-strong"
          />
        </div>
      )}

      <div>
        <label className="block text-xs text-ink-muted mb-1">{t('boards.learning.customThumb')}</label>
        <input
          type="file" accept="image/*"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadCustomThumb(f); }}
          disabled={uploading}
          className="block w-full text-xs text-ink-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-[10px] file:border-0 file:bg-gradient-to-r file:from-violet-600 file:to-indigo-600 file:text-white file:cursor-pointer hover:file:opacity-90"
        />
        {uploading && <div className="text-xs text-ink-faint mt-1">{t('boards.learning.uploadingThumb')}</div>}
      </div>

      {err && <div className="text-red-600 text-xs">{err}</div>}
      <button
        onClick={submit}
        disabled={!url || busy || uploading}
        className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 disabled:opacity-50 text-white font-medium rounded-[10px] py-2 text-sm"
      >{busy ? t('boards.learning.adding') : t('boards.learning.addLink')}</button>
    </div>
  );
}

function QRForm({ classId, columnId, insertIndex, onCreated }: { classId: string; columnId: string; insertIndex: number | null; onCreated: () => void }) {
  const { t } = useBahasa();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    if (!url.trim()) { setErr(t('boards.learning.qrUrlRequired')); return; }
    setBusy(true); setErr(null);
    try {
      const r = await authedFetch(`/api/learning-boards/${classId}/qr-card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ columnId, url: url.trim(), title: title.trim() || null, insertIndex }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || t('boards.learning.failedGeneric'));
      onCreated();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <input
        value={url} onChange={(e) => setUrl(e.target.value)}
        placeholder="https://..."
        className="w-full bg-white border border-hairline rounded-[10px] px-3 py-2 text-ink-strong text-sm"
      />
      <input
        value={title} onChange={(e) => setTitle(e.target.value)}
        placeholder={t('boards.learning.titleOptional')}
        className="w-full bg-white border border-hairline rounded-[10px] px-3 py-2 text-ink-strong text-sm"
      />
      <p className="text-xs text-ink-faint">{t('boards.learning.qrNote')}</p>
      {err && <div className="text-red-600 text-xs">{err}</div>}
      <button
        onClick={submit}
        disabled={!url.trim() || busy}
        className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 disabled:opacity-50 text-white font-medium rounded-[10px] py-2 text-sm"
      >{busy ? t('boards.learning.creatingQr') : t('boards.learning.addQr')}</button>
    </div>
  );
}

function ImageForm({ classId, columnId, insertIndex, onCreated }: { classId: string; columnId: string; insertIndex: number | null; onCreated: () => void }) {
  const { t } = useBahasa();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    if (!file) { setErr(t('boards.learning.chooseImage')); return; }
    setBusy(true); setErr(null); setProgress(0);
    try {
      const fd = new FormData();
      fd.append('file', await mampatImej(file));
      const upRes = await authedFetch(`/api/learning-boards/${classId}/upload-file`, {
        method: 'POST',
        body: fd,
      });
      const upData = await upRes.json();
      if (!upRes.ok) throw new Error(upData.error || t('boards.learning.uploadFailed'));
      setProgress(70);

      // Image card stores the FileLu redirect endpoint as image_url so <img src> works.
      const imageUrl = `/api/learning-boards/${classId}/file-redirect/${upData.fileCode}`;

      const cardRes = await authedFetch(`/api/learning-boards/${classId}/cards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          columnId,
          cardType: 'image',
          title: title || null,
          imageUrl,
          fileluFileCode: upData.fileCode,
          insertIndex,
        }),
      });
      const cardData = await cardRes.json();
      if (!cardRes.ok) throw new Error(cardData.error || t('boards.learning.createCardFailed'));
      setProgress(100);
      onCreated();
    } catch (e: any) {
      setErr(e.message || t('boards.learning.uploadFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <input
        type="file"
        accept="image/*"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        disabled={busy}
        className="w-full text-sm text-ink-strong file:mr-3 file:py-1.5 file:px-3 file:rounded-[10px] file:border-0 file:bg-gradient-to-r file:from-violet-600 file:to-indigo-600 file:text-white file:text-sm file:font-medium hover:file:opacity-90 file:cursor-pointer disabled:opacity-50"
      />
      {file && (
        <div className="text-xs text-ink-muted">
          {file.name} · {file.size >= 1024 * 1024 ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : `${Math.round(file.size / 1024)} KB`}
        </div>
      )}
      <input
        value={title} onChange={(e) => setTitle(e.target.value)}
        placeholder={t('boards.learning.captionOptional')}
        className="w-full bg-white border border-hairline rounded-[10px] px-3 py-2 text-ink-strong text-sm"
      />
      {busy && (
        <div className="w-full h-1.5 bg-canvas rounded-full overflow-hidden">
          <div className="h-full bg-gradient-to-r from-violet-600 to-indigo-600 transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}
      {err && <div className="text-red-600 text-xs">{err}</div>}
      <button
        onClick={submit}
        disabled={!file || busy}
        className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 disabled:opacity-50 text-white font-medium rounded-[10px] py-2 text-sm"
      >{busy ? t('boards.learning.uploading') : t('boards.learning.addImage')}</button>
    </div>
  );
}
function TextForm({ classId, columnId, insertIndex, onCreated }: { classId: string; columnId: string; insertIndex: number | null; onCreated: () => void }) {
  const { t } = useBahasa();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    if (!title && !description) { setErr(t('boards.learning.titleOrDesc')); return; }
    setBusy(true); setErr(null);
    try {
      const r = await authedFetch(`/api/learning-boards/${classId}/cards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ columnId, cardType: 'text', title: title || null, description: description || null, insertIndex }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || t('boards.learning.failedGeneric'));
      onCreated();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <input
        value={title} onChange={(e) => setTitle(e.target.value)}
        placeholder={t('boards.learning.titlePlaceholder')}
        className="w-full bg-white border border-hairline rounded-[10px] px-3 py-2 text-ink-strong text-sm"
      />
      <textarea
        value={description} onChange={(e) => setDescription(e.target.value)}
        placeholder={t('boards.learning.notePlaceholder')}
        rows={5}
        className="w-full bg-white border border-hairline rounded-[10px] px-3 py-2 text-ink-strong text-sm"
      />
      {err && <div className="text-red-600 text-xs">{err}</div>}
      <button
        onClick={submit}
        disabled={busy}
        className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 disabled:opacity-50 text-white font-medium rounded-[10px] py-2 text-sm"
      >{busy ? t('boards.learning.adding') : t('boards.learning.addNote')}</button>
    </div>
  );
}

function FileForm({ classId, columnId, insertIndex, onCreated }: { classId: string; columnId: string; insertIndex: number | null; onCreated: () => void }) {
  const { t } = useBahasa();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    if (!file) { setErr(t('boards.learning.chooseFile')); return; }
    setBusy(true); setErr(null); setProgress(0);
    try {
      // 1) Upload to Supabase Storage via our API route
      const fd = new FormData();
      fd.append('file', file);
      const upRes = await authedFetch(`/api/learning-boards/${classId}/upload-file`, {
        method: 'POST',
        body: fd,
      });
      const upData = await upRes.json();
      if (!upRes.ok) throw new Error(upData.error || t('boards.learning.uploadFailed'));
      setProgress(70);

      // 2) Create the card record
      // File card stores the FileLu redirect endpoint as file_url so it works
      // even when FileLu has not made the share link public.
      const fileUrl = `/api/learning-boards/${classId}/file-redirect/${upData.fileCode}`;
      const cardRes = await authedFetch(`/api/learning-boards/${classId}/cards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          columnId,
          cardType: 'file',
          title: title || null,
          fileUrl,
          filePath: upData.filePath,
          fileName: upData.fileName,
          fileMimeType: upData.fileMimeType,
          fileSizeBytes: upData.fileSizeBytes,
          fileExtension: upData.fileExtension,
          fileluFileCode: upData.fileCode,
          insertIndex,
        }),
      });
      const cardData = await cardRes.json();
      if (!cardRes.ok) throw new Error(cardData.error || t('boards.learning.createCardFailed'));
      setProgress(100);
      onCreated();
    } catch (e: any) {
      setErr(e.message || t('boards.learning.uploadFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <input
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.rtf,.odt,.ods,.odp,.zip,.rar,.7z,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/csv"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        disabled={busy}
        className="w-full text-sm text-ink-strong file:mr-3 file:py-1.5 file:px-3 file:rounded-[10px] file:border-0 file:bg-gradient-to-r file:from-violet-600 file:to-indigo-600 file:text-white file:text-sm file:font-medium hover:file:opacity-90 file:cursor-pointer disabled:opacity-50"
      />
      {file && (
        <div className="text-xs text-ink-muted">
          {file.name} · {file.size >= 1024 * 1024 ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : `${Math.round(file.size / 1024)} KB`}
        </div>
      )}
      <input
        value={title} onChange={(e) => setTitle(e.target.value)}
        placeholder={t('boards.learning.titleOptional')}
        className="w-full bg-white border border-hairline rounded-[10px] px-3 py-2 text-ink-strong text-sm"
      />
      {busy && (
        <div className="w-full h-1.5 bg-canvas rounded-full overflow-hidden">
          <div className="h-full bg-gradient-to-r from-violet-600 to-indigo-600 transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}
      {err && <div className="text-red-600 text-xs">{err}</div>}
      <button
        onClick={submit}
        disabled={!file || busy}
        className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 disabled:opacity-50 text-white font-medium rounded-[10px] py-2 text-sm"
      >{busy ? t('boards.learning.uploading') : t('boards.learning.uploadFile')}</button>
      <div className="text-[11px] text-ink-faint">{t('boards.learning.fileSupports')}</div>
    </div>
  );
}

function MoodBoardGrid({
  classId,
  snap,
  isEditor,
  activeColumnId,
  onPlayVideo,
  onOpenImage,
  onChanged,
  onEdit,
  moveCard,
  onAddCard,
}: {
  classId: string;
  snap: Snapshot;
  isEditor: boolean;
  /** KZ-V4-4: sesi terpilih pada rel untuk pengepala v4 di atas grid. */
  activeColumnId?: string | null;
  onPlayVideo: (fileId: string, title: string | null) => void;
  onOpenImage: (src: string, title: string | null) => void;
  onChanged: () => void;
  onEdit: (card: LearningCard) => void;
  moveCard: (cardId: string, payload: any) => Promise<void>;
  onAddCard?: (columnId: string, insertIndex?: number | null) => void;
}) {
  const { t, bahasa } = useBahasa();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [creatingUncat, setCreatingUncat] = useState(false);

  const allCards = snap.columns.flatMap((col) =>
    (col.cards || []).map((c: LearningCard) => ({ card: c, columnTitle: col.title, columnId: col.id }))
  );

  // KZ-V4-4: sesi terpilih untuk pengepala v4; lalai ialah sesi pertama.
  // CTO: tiada sesi dipilih = semua kad (tingkah laku asal); sesi dipilih = grid ditapis ke sesi itu,
  // supaya pengepala, bilangan dan kad sentiasa sepadan.
  const sesiTerpilih = activeColumnId ? (snap.columns.find((c) => c.id === activeColumnId) ?? null) : null;
  const kadPaparan = sesiTerpilih ? allCards.filter((x) => x.columnId === sesiTerpilih.id) : allCards;
  const jumlahItem = kadPaparan.length;

  const ensureUncategorizedColumn = async (): Promise<string | null> => {
    // Terima tajuk English asal dan tajuk terlokalisasi supaya lajur sedia ada
    // tidak dicipta semula apabila pendidik menukar bahasa.
    const tajukDiterima = ['uncategorized', t('boards.learning.uncategorizedPlain').trim().toLowerCase()];
    const existing = snap.columns.find(
      (c) => tajukDiterima.includes((c.title || '').trim().toLowerCase())
    );
    if (existing) return existing.id;
    setCreatingUncat(true);
    try {
      const r = await authedFetch(`/api/learning-boards/${classId}/columns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: t('boards.learning.uncategorizedPlain') }),
      });
      const data = await r.json();
      if (!r.ok || !data?.column?.id) throw new Error(data?.error || t('boards.learning.createColumnFailed'));
      return data.column.id as string;
    } catch (e) {
      console.error(e);
      return null;
    } finally {
      setCreatingUncat(false);
    }
  };

  const handleStartAdd = async (columnId: string | null) => {
    setPickerOpen(false);
    let cid = columnId;
    if (!cid) {
      cid = await ensureUncategorizedColumn();
      if (!cid) return;
    }
    onAddCard?.(cid, null);
  };

  const EmptyState = () => (
    <div className="my-6 rounded-[14px] border border-dashed border-[#c9b6ff] bg-[#faf8ff] p-12 text-center text-[#526484] text-sm">
      {isEditor ? (
        <div className="flex flex-col items-center gap-3">
          <div>{t('boards.learning.noBoardItemsEditor')}</div>
          <button
            onClick={() => setPickerOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-[10px] bg-white hover:bg-[#f2ecff] border border-[#dbdfea] text-[#5a2bd6] text-xs font-semibold"
          >
            <span className="text-base leading-none">+</span> {t('boards.learning.addResource')}
          </button>
        </div>
      ) : (
        t('boards.learning.noBoardItemsStudent')
      )}
    </div>
  );

  return (
    <div
      className="flex-1 min-w-0 rounded-[14px] bg-white border border-[#e5e9f2] px-4 sm:px-6 pt-6 pb-10 min-h-[60vh] relative"
    >
      {/* KZ-V4-4: pengepala sesi terpilih gaya v4 (tajuk 22px, subtajuk item,
          petunjuk seret untuk penyunting, butang utama Tambah item memanggil
          aliran tambah kad sedia ada iaitu pemilih topik). */}
      <div className="mb-5 flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="text-[22px] font-bold text-[#1f2b3a] leading-tight truncate">
            {sesiTerpilih?.title || snap.board?.title || t('boards.learning.moodBoardLabel')}
          </div>
          <div className="mt-1 text-[14px] text-[#526484]">
            {terjemahBilangan(bahasa, 'boards.learning.itemOne', 'boards.learning.itemOther', jumlahItem, { n: jumlahItem })}
            {isEditor && <span className="text-[#6e7f99]"> · {t('boards.learning.dragHint')}</span>}
          </div>
        </div>
        {isEditor && (
          <button
            onClick={() => setPickerOpen(true)}
            disabled={creatingUncat}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-[14px] font-semibold shadow disabled:opacity-60"
          >
            <span className="text-base leading-none">+</span> {t('boards.learning.addItem')}
          </button>
        )}
      </div>

      {kadPaparan.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
          {kadPaparan.map(({ card, columnTitle, columnId }, idx) => {
            const grad = cardGradient(columnTitle || columnId);
            return (
              <div key={card.id} className="group">
                <div className="mood-card relative rounded-[14px] overflow-hidden bg-white border border-[#e5e9f2] shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:border-[#c9b6ff] transition-colors">
                  <div
                    className="absolute top-2 left-2 z-10 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide backdrop-blur-md"
                    style={{
                      background: `linear-gradient(135deg, ${grad.from}cc, ${grad.to}cc)`,
                      color: 'white',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
                    }}
                    title={columnTitle}
                  >
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-white/90" />
                    <span className="max-w-[160px] truncate">{columnTitle || t('boards.learning.uncategorizedPlain')}</span>
                  </div>

                  <div className="text-[#364a63]">
                    <CardRenderer
                      classId={classId}
                      card={card}
                      cardIndex={idx}
                      totalCards={kadPaparan.length}
                      isEditor={isEditor}
                      mood
                      onPlayVideo={onPlayVideo}
                      onOpenImage={onOpenImage}
                      onChanged={onChanged}
                      onEdit={onEdit}
                      moveCard={moveCard}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pickerOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setPickerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[14px] bg-white border border-kz-line shadow-2xl p-5 text-ink-strong"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">{t('boards.learning.pickerTitle')}</h3>
              <button onClick={() => setPickerOpen(false)} className="text-ink-faint hover:text-ink-strong">×</button>
            </div>
            <p className="text-xs text-ink-faint mb-3">{t('boards.learning.pickerDesc')}</p>
            <div className="max-h-[55vh] overflow-y-auto pr-1 -mr-1 space-y-1.5">
              <button
                onClick={() => handleStartAdd(null)}
                disabled={creatingUncat}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-[10px] bg-white hover:bg-canvas border border-dashed border-kz-line text-left disabled:opacity-60"
              >
                <span className="inline-flex w-6 h-6 rounded-[10px] items-center justify-center bg-canvas text-ink-muted text-xs">,</span>
                <span className="text-sm">{t('boards.learning.noTopic')} <span className="text-ink-faint">{t('boards.learning.uncategorized')}</span></span>
              </button>
              {snap.columns.map((c) => {
                const g = cardGradient(c.title || c.id);
                return (
                  <button
                    key={c.id}
                    onClick={() => handleStartAdd(c.id)}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-[10px] hover:bg-canvas text-left"
                  >
                    <span
                      className="inline-flex w-6 h-6 rounded-md items-center justify-center text-[10px] font-bold text-white"
                      style={{ background: `linear-gradient(135deg, ${g.from}, ${g.to})` }}
                    >
                      {(c.title || '?').slice(0, 1).toUpperCase()}
                    </span>
                    <span className="text-sm truncate flex-1">{c.title || t('boards.learning.untitled')}</span>
                    <span className="text-xs text-ink-faint">{(c.cards || []).length}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


// -----------------------------------------------------------------------------
// AI Thumbnail Batch Button, drives the SSE stream from /ai-thumbnail-all.
// -----------------------------------------------------------------------------
function AiThumbnailBatchButton({ classId, onDone }: { classId: string; onDone: () => void }) {
  const { t } = useBahasa();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ processed: number; total: number; succeeded: number; failed: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const start = async () => {
    setConfirmOpen(false);
    setRunning(true);
    setProgress({ processed: 0, total: 0, succeeded: 0, failed: 0 });
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || '';
      const r = await fetch(`/api/learning-boards/${classId}/ai-thumbnail-all`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: ac.signal,
      });
      if (!r.ok || !r.body) {
        // Namakan semula supaya tidak bertembung dengan fungsi terjemahan t.
        const teks = await r.text().catch(()=>'');
        throw new Error(`Stream failed (${r.status}): ${teks.slice(0,160)}`);
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let succeeded = 0, failed = 0;
      let lastRefreshAt = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const events = buf.split('\n\n');
        buf = events.pop() || '';
        for (const ev of events) {
          const lines = ev.split('\n');
          let evt = 'message', data = '';
          for (const ln of lines) {
            if (ln.startsWith('event:')) evt = ln.slice(6).trim();
            else if (ln.startsWith('data:')) data += ln.slice(5).trim();
          }
          if (!data) continue;
          let payload: any = {};
          try { payload = JSON.parse(data); } catch {}
          if (evt === 'start') {
            setProgress({ processed: 0, total: payload.total || 0, succeeded: 0, failed: 0 });
          } else if (evt === 'progress') {
            if (payload.ok) succeeded++; else failed++;
            setProgress((p) => p ? { ...p, processed: payload.processed || p.processed, total: payload.total || p.total, succeeded, failed } : p);
            // Refresh the board every few completions so users see thumbnails appear live.
            const now = Date.now();
            if (now - lastRefreshAt > 4000) {
              lastRefreshAt = now;
              try { onDone(); } catch {}
            }
          } else if (evt === 'done') {
            setProgress((p) => p ? { ...p, processed: payload.processed, total: payload.total, succeeded: payload.succeeded ?? succeeded, failed: payload.failed ?? failed } : p);
          }
        }
      }
      try { onDone(); } catch {}
    } catch (e: any) {
      if (e?.name !== 'AbortError') alert(t('boards.learning.batchFailed', { ralat: e?.message || t('common.unknownError') }));
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  return (
    <>
      <button
        onClick={() => setConfirmOpen(true)}
        disabled={running}
        title={t('boards.learning.aiBatchTitle')}
        className="ml-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-gradient-to-r from-indigo-500 to-fuchsia-500 hover:from-indigo-400 hover:to-fuchsia-400 text-white shadow disabled:opacity-60"
      >
        ✨ {running ? `${progress?.processed ?? 0}/${progress?.total ?? '…'}` : t('boards.learning.aiBatchBtn')}
      </button>

      {confirmOpen && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" >
          <div className="w-full max-w-md rounded-[14px] bg-white border border-kz-line shadow-2xl p-5" onClick={(e)=>e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-ink-strong mb-2">{t('boards.learning.aiBatchConfirm')}</h3>
            <p className="text-sm text-ink-muted">{t('boards.learning.aiBatchDesc')}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setConfirmOpen(false)} className="px-3 py-1.5 rounded-[10px] text-sm bg-white border border-hairline text-ink-muted hover:bg-canvas">{t('common.cancel')}</button>
              <button onClick={start} className="px-3 py-1.5 rounded-[10px] text-sm bg-gradient-to-r from-indigo-500 to-fuchsia-500 hover:opacity-90 text-white font-semibold">{t('boards.learning.generate')}</button>
            </div>
          </div>
        </div>
      )}

      {running && progress && (
        <div className="fixed bottom-4 right-4 z-50 w-80 rounded-[14px] bg-white text-ink-strong border border-kz-line shadow-2xl p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-semibold">{t('boards.learning.generatingAi')}</div>
            <button onClick={() => abortRef.current?.abort()} className="text-xs text-ink-faint hover:text-ink-strong">{t('common.cancel')}</button>
          </div>
          <div className="text-xs text-ink-faint mb-2">{t('boards.learning.progressSummary', { diproses: progress.processed, jumlah: progress.total, berjaya: progress.succeeded, gagal: progress.failed })}</div>
          <div className="h-2 bg-canvas rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-indigo-400 to-fuchsia-400 transition-all" style={{ width: `${progress.total ? (progress.processed / progress.total) * 100 : 0}%` }} />
          </div>
        </div>
      )}
    </>
  );
}

// ----------------------------------------------------------------------------
// Edit Card Modal
// ----------------------------------------------------------------------------
function EditCardModal({ classId, card, onClose, onSaved }: { classId: string; card: LearningCard; onClose: () => void; onSaved: () => void }) {
  const { t } = useBahasa();
  const [title, setTitle] = useState(card.title || '');
  const [description, setDescription] = useState(card.description || '');
  const [linkUrl, setLinkUrl] = useState((card as any).link_url || '');
  const [linkTitle, setLinkTitle] = useState((card as any).link_title || '');
  const [linkDescription, setLinkDescription] = useState((card as any).link_description || '');
  const [linkImageUrl, setLinkImageUrl] = useState<string | null>((card as any).link_image_url || null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const isLink = card.card_type === 'link';

  const uploadThumb = async (file: File) => {
    if (!file) return;
    setUploading(true); setErr(null);
    try {
      const fd = new FormData(); fd.append('file', file);
      const r = await authedFetch(`/api/learning-boards/${classId}/upload-file`, { method: 'POST', body: fd });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || t('boards.learning.uploadFailed'));
      setLinkImageUrl(data.fileUrl);
    } catch (e: any) { setErr(e.message || t('boards.learning.uploadFailed')); }
    finally { setUploading(false); }
  };

  const refetchPreview = async () => {
    if (!linkUrl) return;
    setUploading(true); setErr(null);
    try {
      const r = await authedFetch(`/api/learning-boards/link-preview?url=${encodeURIComponent(linkUrl)}`);
      const m = await r.json();
      if (!r.ok) throw new Error(m.error || t('boards.learning.previewFailed'));
      if (m.title) setLinkTitle(m.title);
      if (m.description) setLinkDescription(m.description);
      if (m.image) setLinkImageUrl(m.image);
    } catch (e: any) { setErr(e.message || t('boards.learning.previewFailed')); }
    finally { setUploading(false); }
  };

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const body: any = { title: title || null, description: description || null };
      if (isLink) {
        body.link_url = linkUrl || null;
        body.link_title = linkTitle || null;
        body.link_description = linkDescription || null;
        body.link_image_url = linkImageUrl || null;
      }
      const r = await authedFetch(`/api/learning-boards/${classId}/cards/${card.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || t('boards.learning.saveFailed'));
      onSaved();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
  <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" >
      <div className="bg-white rounded-[14px] border border-kz-line shadow-xl w-full max-w-md p-5 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-ink-strong">{t('boards.learning.editCard')}</h3>
          <button onClick={onClose} className="text-ink-faint hover:text-ink-strong">✕</button>
        </div>

        <div className="space-y-3">
          {isLink && (
            <>
              <div>
                <label className="block text-xs text-ink-muted mb-1">{t('boards.learning.urlLabel')}</label>
                <div className="flex gap-2">
                  <input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)}
                    className="flex-1 bg-white border border-hairline rounded-[10px] px-3 py-2 text-sm text-ink-strong" />
                  <button type="button" onClick={refetchPreview} disabled={!linkUrl || uploading}
                    className="bg-white border border-hairline hover:bg-canvas text-ink-muted text-sm px-3 rounded-[10px] disabled:opacity-50">{t('common.refresh')}</button>
                </div>
              </div>
            </>
          )}
          <div>
            <label className="block text-xs text-ink-muted mb-1">{t('boards.learning.titleLabel')}</label>
            <input value={title} onChange={(e) => { setTitle(e.target.value); if (isLink) setLinkTitle(e.target.value); }}
              className="w-full bg-white border border-hairline rounded-[10px] px-3 py-2 text-sm text-ink-strong" />
          </div>
          <div>
            <label className="block text-xs text-ink-muted mb-1">{t('boards.learning.descLabel')}</label>
            <textarea value={description} onChange={(e) => { setDescription(e.target.value); if (isLink) setLinkDescription(e.target.value); }}
              rows={3}
              className="w-full bg-white border border-hairline rounded-[10px] px-3 py-2 text-sm text-ink-strong" />
          </div>
          {isLink && (
            <div>
              <label className="block text-xs text-ink-muted mb-1">{t('boards.learning.thumbLabel')}</label>
              {linkImageUrl ? (
                <div className="relative mb-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={linkImageUrl} alt="" className="w-full aspect-video object-cover rounded-[10px] bg-canvas" />
                  <button type="button" onClick={() => setLinkImageUrl(null)} className="absolute top-2 right-2 bg-white/90 hover:bg-white text-red-500 text-xs px-2 py-1 rounded-[10px] shadow">{t('boards.learning.remove')}</button>
                </div>
              ) : (
                <div className="w-full aspect-video rounded-[10px] bg-canvas flex items-center justify-center text-xs text-ink-faint mb-2">{t('boards.learning.noThumb')}</div>
              )}
              <input type="file" accept="image/*"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadThumb(f); }}
                disabled={uploading}
                className="block w-full text-xs text-ink-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-[10px] file:border-0 file:bg-gradient-to-r file:from-violet-600 file:to-indigo-600 file:text-white file:cursor-pointer hover:file:opacity-90" />
              {uploading && <div className="text-xs text-ink-faint mt-1">{t('boards.learning.working')}</div>}
            </div>
          )}
          {err && <div className="text-red-600 text-xs">{err}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={onClose} className="px-4 py-2 text-sm bg-white border border-hairline text-ink-muted hover:bg-canvas rounded-[10px]">{t('common.cancel')}</button>
            <button onClick={save} disabled={busy || uploading}
              className="px-4 py-2 text-sm bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 disabled:opacity-50 text-white rounded-[10px]">{busy ? t('boards.learning.saving') : t('boards.learning.save')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ChatbotCardBody({ url, title }: { url: string; title: string | null }) {
  const { t } = useBahasa();
  const [open, setOpen] = useState(false);
  return (
    <div className="w-full">
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-3 rounded-[10px] bg-white p-3 hover:bg-canvas transition-colors w-full text-left"
      >
        <div className="w-12 h-12 rounded-[10px] flex items-center justify-center bg-indigo-100 text-indigo-600 text-xs font-bold">
          AI
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-ink-strong truncate">{title || t('boards.learning.assistantFallback')}</div>
          <div className="text-xs text-[#854fff]">{t('boards.learning.chatAssistant')}</div>
        </div>
      </button>
      {open && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" >
          <div className="bg-white rounded-[14px] border border-kz-line shadow-xl w-full max-w-2xl h-[80vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-2 border-b border-kz-line">
              <div className="text-sm font-semibold text-ink-strong">{title || t('boards.learning.assistantFallback')}</div>
              <button onClick={() => setOpen(false)} className="text-ink-faint hover:text-ink-strong text-lg leading-none px-2">{'\u00D7'}</button>
            </div>
            <iframe src={url} title={title || t('boards.learning.assistantFrame')} className="flex-1 w-full border-0" />
          </div>
        </div>
      )}
    </div>
  );
}
