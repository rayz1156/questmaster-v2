import type { ModHantar } from './jenis';

export function jenisBaris(mod: ModHantar) {
  if (mod === 'separate') return { kind: 'transcript', include_transcript: false } as const;
  return { kind: 'certificate', include_transcript: mod === 'with_certificate' } as const;
}

export function disahkan(nilai: unknown): boolean {
  return nilai === true;
}

export function tambahanBarisSijil(mod: ModHantar, transcriptId: string | undefined) {
  return mod === 'with_certificate' && transcriptId
    ? { transcript_id: transcriptId, include_transcript: true, delivery_mode: mod }
    : {};
}

