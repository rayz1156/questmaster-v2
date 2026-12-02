"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus, Upload, X, FileText, Image as ImgIcon, Download, Loader2,
  Trash2, CheckCircle2, RefreshCcw, AlertTriangle, Award, Clock,
} from "lucide-react";
import {
  Board, GroupSubmission, SubmissionStatus,
  listGroupSubmissions, getMyGroupSubmission, getMyTeamForBoard,
  createOrUpdateGroupSubmission, gradeSubmission, deleteGroupSubmission,
  listTeamsForHunt, getHuntSubmissionLink, HuntSubmissionLink,
} from "@/lib/boards";
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import { LOKAL } from '@/lib/i18n';

interface Team { id: string; name: string; score: number; }

interface Props {
  board: Board;
  canManage: boolean;
  currentUserId: string | null;
}

// Label status dialihkan ke t() dalam komponen (kunci boards.quest.status*).
const STATUS_COLOR: Record<SubmissionStatus, string> = {
  in_review: "bg-amber-100 text-amber-800",
  needs_revision: "bg-rose-100 text-rose-800",
  complete: "bg-emerald-100 text-emerald-800",
};

export default function QuestBoardView({ board, canManage, currentUserId }: Props) {
  const [teams, setTeams] = useState<Team[]>([]);
  const confirm = useConfirm();
  const { t, bahasa } = useBahasa();

  /** Label status hantaran ikut bahasa semasa. */
  const labelStatus = (s: SubmissionStatus) =>
    s === 'in_review' ? t('boards.quest.statusInReview')
    : s === 'needs_revision' ? t('boards.quest.statusNeedsRevision')
    : t('boards.quest.statusComplete');
  const [subs, setSubs] = useState<GroupSubmission[]>([]);
  const [myTeamId, setMyTeamId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [uploadFor, setUploadFor] = useState<{ teamId: string; existing: GroupSubmission | null } | null>(null);
  const [gradeFor, setGradeFor] = useState<GroupSubmission | null>(null);
  const [subLink, setSubLink] = useState<HuntSubmissionLink>({ url: null, label: null, embed: false });

  const reload = async () => {
    setLoading(true);
    try {
      const [sen, s, my, link] = await Promise.all([
        board.hunt_id ? listTeamsForHunt(board.hunt_id) : Promise.resolve([] as Team[]),
        listGroupSubmissions(board.id),
        getMyTeamForBoard(board.id),
        board.hunt_id ? getHuntSubmissionLink(board.hunt_id) : Promise.resolve({ url: null, label: null, embed: false } as HuntSubmissionLink),
      ]);
      setTeams(sen);
      setSubs(s);
      setMyTeamId(my);
      setSubLink(link);
    } catch (e: any) {
      setErr(e.message || String(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { reload(); /* eslint-disable-next-line */ }, [board.id]);

  const subByTeam = useMemo(() => {
    const m = new Map<string, GroupSubmission>();
    for (const s of subs) m.set(s.team_id, s);
    return m;
  }, [subs]);

  const overdue = !!board.due_date && new Date() > new Date(board.due_date);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between flex-wrap gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-ink-strong">{board.title}</h2>
          {board.description && <p className="text-sm text-ink-muted">{board.description}</p>}
          {board.due_date && (
            <p className={`text-xs mt-1 inline-flex items-center gap-1 ${overdue ? 'text-rose-600' : 'text-ink-faint'}`}>
              <Clock className="w-3.5 h-3.5" />
              {t('boards.quest.dueDate', { tarikh: new Date(board.due_date).toLocaleString(LOKAL[bahasa]) })}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3 text-sm text-ink-faint">
          {board.max_score != null && <span>{t('boards.quest.maxScore')} <b>{board.max_score}</b></span>}
          <button
            type="button"
            onClick={() => reload()}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] border border-hairline text-ink-muted hover:bg-canvas disabled:opacity-50"
            title={t('boards.quest.refreshTitle')}
          >
            <span aria-hidden>↻</span> {t('common.refresh')}
          </button>
        </div>
      </div>

      {err && <div className="p-3 rounded bg-red-50 text-red-700 text-sm">{err}</div>}
      {loading && <div className="text-sm text-ink-faint">{t('common.loading')}</div>}

      {!loading && subLink.url && (
        <a
          href={subLink.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-[14px] border border-kz-line bg-white shadow-sm overflow-hidden hover:shadow-md transition-shadow"
        >
          <div className="p-3 bg-purple-50 flex items-center justify-between gap-2 flex-wrap">
            <div className="font-semibold text-purple-900 text-sm">
              {t('boards.quest.submissionLink')}
            </div>
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 text-white text-sm">
              {t('boards.quest.openNewTab')}
            </span>
          </div>
        </a>
      )}

      {!loading && !subLink.url && teams.length === 0 && (
        <div className="p-8 rounded-[14px] border-2 border-dashed border-hairline bg-canvas text-center">
          <p className="text-ink-muted">{t('boards.quest.noTeams')}</p>
          <p className="text-xs text-ink-faint mt-1">{t('boards.quest.addTeamFirst')}</p>
        </div>
      )}

      {!subLink.url && (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {teams.map(team => {
          const sub = subByTeam.get(team.id) || null;
          const isMyTeam = myTeamId === team.id;
          return (
            <div key={team.id} className="rounded-[14px] border border-kz-line bg-white shadow-sm overflow-hidden hover:border-[#c9b6ff] transition-colors">
              <div className="p-3 border-b border-kz-line bg-canvas flex items-center justify-between">
                <div className="font-semibold truncate">{team.name}</div>
                {sub && (
                  <span className={`text-xs px-2 py-1 rounded-[10px] ${STATUS_COLOR[sub.status]}`}>
                    {labelStatus(sub.status)}
                  </span>
                )}
              </div>
              <div className="p-3 space-y-2 min-h-[140px]">
                {!sub && (
                  <div className="text-sm text-ink-faint">
                    {isMyTeam ? (
                      <button onClick={() => setUploadFor({ teamId: team.id, existing: null })}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] border-2 border-dashed border-hairline bg-canvas text-ink-muted hover:border-[#c9b6ff]">
                        <Plus className="w-4 h-4" /> {t('boards.quest.submitForTeam')}
                      </button>
                    ) : canManage ? (
                      <button onClick={() => setUploadFor({ teamId: team.id, existing: null })}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] border-2 border-dashed border-hairline bg-canvas text-ink-muted hover:border-[#c9b6ff]"
                        title={t('boards.quest.submitBehalfTitle')}>
                        <Plus className="w-4 h-4" /> {t('boards.quest.submitBehalf')}
                      </button>
                    ) : (
                      <span className="text-ink-faint">{t('boards.quest.onlyMembers')}</span>
                    )}
                  </div>
                )}
                {sub && (
                  <div className="space-y-2">
                    <div className="flex items-start gap-2">
                      {sub.file_type === 'image' ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={sub.file_url} alt={sub.file_name} className="w-14 h-14 rounded-[10px] object-cover bg-canvas" />
                      ) : (
                        <div className="w-14 h-14 rounded-[10px] bg-canvas flex items-center justify-center text-ink-faint">
                          <FileText className="w-6 h-6" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-sm truncate">{sub.title}</div>
                        {sub.description && <div className="text-xs text-ink-muted line-clamp-2">{sub.description}</div>}
                        <a href={sub.file_url} target="_blank" rel="noreferrer"
                          className="text-xs text-indigo-600 hover:underline inline-flex items-center gap-1 mt-1">
                          <Download className="w-3 h-3" /> {sub.file_name}
                        </a>
                      </div>
                    </div>
                    {sub.is_late && (
                      <div className="text-[11px] inline-flex items-center gap-1 text-rose-600">
                        <AlertTriangle className="w-3 h-3" /> {t('boards.quest.late')}
                      </div>
                    )}
                    {sub.status === 'complete' && (board.show_scores_publicly || canManage || isMyTeam) && sub.score != null && (
                      <div className="text-sm inline-flex items-center gap-1 text-emerald-700">
                        <Award className="w-4 h-4" /> {t('boards.quest.scoreInline')}<b>{sub.score}</b>{board.max_score ? ` / ${board.max_score}` : ''}
                      </div>
                    )}
                    {sub.feedback && (canManage || isMyTeam) && (
                      <div className="text-xs text-ink-muted bg-canvas rounded-[10px] p-2">
                        <b>{t('boards.quest.feedbackLabel')}</b> {sub.feedback}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {canManage && (
                        <button onClick={() => setGradeFor(sub)}
                          className="text-xs px-2.5 py-1 rounded-[10px] bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 text-white inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> {t('boards.quest.giveScore')}
                        </button>
                      )}
                      {((isMyTeam && (sub.status === 'in_review' || sub.status === 'needs_revision')) || canManage) && (
                        <button onClick={() => setUploadFor({ teamId: team.id, existing: sub })}
                          className="text-xs px-2.5 py-1 rounded-[10px] border border-hairline text-ink-muted hover:bg-canvas inline-flex items-center gap-1"
                          title={canManage && !isMyTeam ? t('boards.quest.editBehalfTitle') : t('boards.quest.resubmitTitle')}>
                          <RefreshCcw className="w-3.5 h-3.5" /> {canManage && !isMyTeam ? t('boards.intro.edit') : t('boards.quest.resubmit')}
                        </button>
                      )}
                      {(canManage || isMyTeam) && (
                        <button onClick={async () => { if ((await confirm({ title: t('boards.quest.deleteConfirm'), tone: 'danger' }))) { await deleteGroupSubmission(sub.id); reload(); } }}
                          className="text-xs px-2.5 py-1 rounded-[10px] border text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
                          title={t('boards.quest.deleteTitle')}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      )}

      {uploadFor && (
        <SubmissionUploadModal
          boardId={board.id}
          teamId={uploadFor.teamId}
          existing={uploadFor.existing}
          onClose={() => setUploadFor(null)}
          onSaved={async () => { setUploadFor(null); await reload(); }}
        />
      )}
      {gradeFor && (
        <GradeModal
          submission={gradeFor}
          maxScore={board.max_score}
          onClose={() => setGradeFor(null)}
          onSaved={async () => { setGradeFor(null); await reload(); }}
        />
      )}
    </div>
  );
}

function SubmissionUploadModal({ boardId, teamId, existing, onClose, onSaved }: {
  boardId: string; teamId: string; existing: GroupSubmission | null;
  onClose: () => void; onSaved: () => void;
}) {
  const fi = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState(existing?.title || "");
  const [desc, setDesc] = useState(existing?.description || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { t } = useBahasa();

  const submit = async () => {
    setErr(null);
    if (!title.trim()) { setErr(t('boards.quest.titleRequired')); return; }
    if (!file && !existing) { setErr(t('boards.quest.fileRequired')); return; }
    setBusy(true);
    try {
      await createOrUpdateGroupSubmission({
        boardId, teamId, title, description: desc, file: file || undefined,
        existingPath: existing?.file_path, existingUrl: existing?.file_url,
        existingFileName: existing?.file_name, existingFileType: existing?.file_type,
        existingFileSize: existing?.file_size_bytes,
      });
      onSaved();
    } catch (e: any) { setErr(e.message || String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-[14px] border border-kz-line max-w-lg w-full max-h-[90vh] overflow-auto">
        <div className="p-4 border-b border-kz-line flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-ink-strong">{existing ? t('boards.quest.resubmit') : t('boards.quest.submitTitle')}</h3>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-3">
          <div onClick={() => fi.current?.click()}
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); setFile(e.dataTransfer.files?.[0] || null); }}
            className="border-2 border-dashed border-hairline bg-canvas rounded-[10px] p-4 text-center cursor-pointer hover:border-[#c9b6ff]">
            {file ? (
              <div className="text-sm"><FileText className="w-6 h-6 mx-auto mb-1 text-[#854fff]" />{file.name}
                <div className="text-xs text-ink-faint">{(file.size/1024).toFixed(1)} KB</div>
              </div>
            ) : existing ? (
              <div className="text-sm text-ink-muted">
                <FileText className="w-6 h-6 mx-auto mb-1" />{t('boards.quest.currentFile', { nama: existing.file_name })}
                <div className="text-xs">{t('boards.quest.clickToReplace')}</div>
              </div>
            ) : (
              <div className="py-4 text-ink-faint">
                <Upload className="w-8 h-8 mx-auto mb-1" />
                <p className="text-sm">{t('boards.quest.dropFile')}</p>
                <p className="text-xs">{t('boards.quest.fileFormats')}</p>
              </div>
            )}
            <input ref={fi} type="file" className="hidden"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,image/*"
              onChange={e => setFile(e.target.files?.[0] || null)} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">{t('certificates.classPage.titleLabel')}</label>
            <input value={title} onChange={e => setTitle(e.target.value)}
              className="w-full px-3 py-2 border border-hairline rounded-[10px]" placeholder={t('boards.quest.titlePlaceholder')} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">{t('boards.quest.descLabel')}</label>
            <textarea value={desc} onChange={e => setDesc(e.target.value)} rows={4}
              className="w-full px-3 py-2 border border-hairline rounded-[10px]" placeholder={t('boards.quest.descPlaceholder')} />
          </div>
          {err && <div className="p-2 bg-red-50 text-red-700 text-sm rounded">{err}</div>}
          <p className="text-xs text-ink-faint">
            {t('boards.quest.scoreFeedbackNote')}
          </p>
        </div>
        <div className="p-4 border-t border-kz-line flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-[10px] border border-hairline text-ink-muted hover:bg-canvas">{t('common.cancel')}</button>
          <button onClick={submit} disabled={busy} className="px-4 py-2 rounded-[10px] bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 text-white disabled:opacity-50 inline-flex items-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}{t('boards.quest.submitBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}

function GradeModal({ submission, maxScore, onClose, onSaved }: {
  submission: GroupSubmission; maxScore: number | null;
  onClose: () => void; onSaved: () => void;
}) {
  const [status, setStatus] = useState<SubmissionStatus>(submission.status);
  const [score, setScore] = useState<string>(submission.score != null ? String(submission.score) : "");
  const [feedback, setFeedback] = useState(submission.feedback || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { t } = useBahasa();

  const submit = async () => {
    setErr(null); setBusy(true);
    try {
      const numScore = score === "" ? null : Number(score);
      if (status === 'complete' && (numScore == null || isNaN(numScore))) {
        setErr(t('boards.quest.scoreRequired')); setBusy(false); return;
      }
      await gradeSubmission(submission.id, { status, score: numScore, feedback });
      onSaved();
    } catch (e: any) { setErr(e.message || String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-[14px] border border-kz-line max-w-md w-full">
        <div className="p-4 border-b border-kz-line flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-ink-strong">{t('boards.quest.giveScore')}</h3>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-3">
          <div className="text-sm text-ink-muted">
            <b>{t('boards.quest.titleLabel')}</b> {submission.title}<br />
            <a href={submission.file_url} target="_blank" rel="noreferrer"
              className="text-indigo-600 hover:underline inline-flex items-center gap-1 mt-1">
              <Download className="w-3.5 h-3.5" /> {submission.file_name}
            </a>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">{t('certificates.classPage.colStatus')}</label>
            <select value={status} onChange={e => setStatus(e.target.value as SubmissionStatus)}
              className="w-full px-3 py-2 border border-hairline rounded-[10px]">
              <option value="in_review">{t('boards.quest.statusInReview')}</option>
              <option value="needs_revision">{t('boards.quest.statusNeedsRevision')}</option>
              <option value="complete">{t('boards.quest.statusComplete')}</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              {t('boards.quest.scoreLabel')} {maxScore != null && <span className="text-ink-faint">(0-{maxScore})</span>}
            </label>
            <input type="number" value={score} onChange={e => setScore(e.target.value)}
              min={0} max={maxScore || undefined}
              className="w-full px-3 py-2 border border-hairline rounded-[10px]"
              disabled={status !== 'complete'}
              placeholder={status === 'complete' ? t('boards.quest.enterScore') : t('boards.quest.onlyComplete')} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">{t('boards.quest.feedbackTitle')}</label>
            <textarea value={feedback} onChange={e => setFeedback(e.target.value)} rows={4}
              className="w-full px-3 py-2 border border-hairline rounded-[10px]" placeholder={t('boards.quest.feedbackPlaceholder')} />
          </div>
          {err && <div className="p-2 bg-red-50 text-red-700 text-sm rounded">{err}</div>}
        </div>
        <div className="p-4 border-t border-kz-line flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-[10px] border border-hairline text-ink-muted hover:bg-canvas">{t('common.cancel')}</button>
          <button onClick={submit} disabled={busy}
            className="px-4 py-2 rounded-[10px] bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-90 text-white disabled:opacity-50 inline-flex items-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}{t('certificates.list.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
