import { s5KeyFromFileCode } from '@/lib/s5';
import { getServiceSupabase } from '@/lib/supabase-route';

export async function publicS5Key(fileCode: string): Promise<string | null> {
  const key = s5KeyFromFileCode(fileCode);
  if (!key || !/^qm\/[A-Za-z0-9._-]+$/.test(key) || key === 'qm/.' || key === 'qm/..') return null;

  // Fail portfolio terdahulu berkongsi awalan papan, termasuk fail dalam sejarah.
  const { data, error } = await getServiceSupabase().rpc('qm_portfolio_fail_lama', { p_file: fileCode });
  return !error && data === false ? key : null;
}
