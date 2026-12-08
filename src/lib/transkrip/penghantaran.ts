import type { ModHantar } from './jenis';

export function jenisBaris(mod: ModHantar) {
  if (mod === 'separate') return { kind: 'transcript', include_transcript: false } as const;
  return { kind: 'certificate', include_transcript: mod === 'with_certificate' } as const;
}

export function disahkan(nilai: unknown): boolean {
  return nilai === true;
}

export function topengEmel(emel: string): string | null {
  const padan = /^([^@\s])[^@\s]*@([^@.\s])[^@\s]*\.([a-z0-9-]+)$/i.exec(emel);
  return padan ? padan[1] + '***@' + padan[2] + '***.' + padan[3] : null;
}

export function tambahanBarisSijil(mod: ModHantar, transcriptId: string | undefined) {
  return mod === 'with_certificate'
    ? { transcript_id: transcriptId ?? null, include_transcript: true, delivery_mode: mod }
    : {};
}
