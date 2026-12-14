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
  if (teks && Array.from(teks).length > 10000) return null;
  if (fileCode && !/^s5__[A-Za-z0-9_-]+$/.test(fileCode)) return null;
  if (linkUrl) {
    try {
      if (!/^https:\/\//i.test(linkUrl) || new URL(linkUrl).protocol !== 'https:') return null;
    } catch {
      return null;
    }
  }
  return { teks, linkUrl, fileCode };
}

export function parsePortfolioReview(input: unknown) {
  const { action, score, feedback } = asBody(input);
  if (action === 'grade' && typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= 100) {
    return { action, score, feedback: null } as const;
  }
  if (action === 'revise' && typeof feedback === 'string' && feedback.trim()) {
    return { action, score: null, feedback: feedback.trim() } as const;
  }
  return null;
}
