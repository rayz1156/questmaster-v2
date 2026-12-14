import type { PortfolioStatus } from './types';

export type PortfolioRole = 'participant' | 'educator';
export type PortfolioAction = 'submit' | 'grade' | 'revise';

export function portfolioTransition(
  role: PortfolioRole | null, action: PortfolioAction, ownSubmission: boolean
): PortfolioStatus | null {
  const allowed = action === 'submit' ? role === 'participant' : role === 'educator' && !ownSubmission;
  if (!allowed) return null;
  switch (action) {
    case 'submit': return 'in_review';
    case 'grade': return 'graded';
    case 'revise': return 'needs_revision';
  }
}

export const portfolioLimits = { teks: 10000, linkUrl: 2048, fileCode: 512, feedback: 5000 };

export function portfolioHttpsUrl(value: string | null): string | null {
  if (!value || !/^https:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function asBody(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' ? input as Record<string, unknown> : {};
}

export function parsePortfolioSubmission(input: unknown) {
  const body = asBody(input);
  if ([body.teks, body.linkUrl, body.fileCode].some(value => value != null && typeof value !== 'string')) {
    return null;
  }
  const teks = (body.teks as string | undefined)?.trim() || null;
  const linkUrl = (body.linkUrl as string | undefined)?.trim() || null;
  const fileCode = (body.fileCode as string | undefined)?.trim() || null;
  if (!teks && !linkUrl && !fileCode) return null;
  if (teks && Array.from(teks).length > portfolioLimits.teks) return null;
  if (fileCode && (fileCode.length > portfolioLimits.fileCode || !/^s5__[A-Za-z0-9_-]+$/.test(fileCode))) return null;
  if (linkUrl && (Array.from(linkUrl).length > portfolioLimits.linkUrl || !portfolioHttpsUrl(linkUrl))) return null;
  return { teks, linkUrl, fileCode };
}

export function parsePortfolioReview(input: unknown) {
  const { action, score, feedback, versi } = asBody(input);
  if (typeof versi !== 'number' || !Number.isInteger(versi) || versi < 1 || versi > 2147483647) return null;
  if (action === 'grade' && typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= 100) {
    return { action, score, feedback: null, versi } as const;
  }
  if (action === 'revise' && typeof feedback === 'string') {
    const trimmed = feedback.trim();
    if (trimmed && Array.from(trimmed).length <= portfolioLimits.feedback) {
      return { action, score: null, feedback: trimmed, versi } as const;
    }
  }
  return null;
}
