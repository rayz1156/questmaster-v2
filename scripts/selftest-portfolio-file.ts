import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

async function main() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:14001';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'ujian-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'ujian-service';
  process.env.FILELU_S5_ENDPOINT = 'http://127.0.0.1:14002';
  process.env.FILELU_S5_ACCESS_KEY = 'ujian';
  process.env.FILELU_S5_SECRET_KEY = 'ujian';

  const { GET } = await import('../src/app/api/portfolio/[huntId]/[classId]/[submissionId]/file/route');
  const { GET: boardFile } = await import('../src/app/api/learning-boards/[classId]/file-redirect/[fileCode]/route');
  const { GET: submissionFile } = await import('../src/app/api/submission-boards/[huntId]/[classId]/file-redirect/[fileCode]/route');
  const { GET: profileFile } = await import('../src/app/api/profile/image/[fileCode]/route');
  const { GET: introFile } = await import('../src/app/api/intro-boards/[boardId]/image/[fileCode]/route');
  const { s5FileCode } = await import('../src/lib/s5');
  const params = { huntId: 'hunt', classId: 'class', submissionId: 'submission' };
  const fileCode = s5FileCode('qm-portfolio/hunt/peserta/fail.pdf');
  const oldCode = s5FileCode('qm/portfolio-lama.pdf');
  const publicCode = s5FileCode('qm/papan.pdf');
  const roles: Record<string, string> = {
    peserta: 'participant', rakan: 'participant', pendidik: 'educator', 'ko-semasa': 'educator',
  };

  const originalFetch = globalThis.fetch;
  let storageReads = 0;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const token = new Headers(init?.headers).get('authorization')?.slice(7);
    if (url.port === '14002') {
      storageReads++;
      return new Response('Fail ujian', { headers: { 'content-type': 'application/pdf' } });
    }
    if (url.pathname === '/auth/v1/user') {
      if (!token || token === 'tidak-sah') return Response.json({ message: 'Invalid token' }, { status: 401 });
      return Response.json({ id: token, aud: 'authenticated' });
    }
    if (url.pathname.endsWith('/rpc/qm_portfolio_role')) {
      const scope = JSON.parse(String(init?.body));
      return Response.json(roles[scope.p_actor] ?? null);
    }
    if (url.pathname.endsWith('/rpc/qm_portfolio_fail_lama')) {
      return Response.json(JSON.parse(String(init?.body)).p_file === oldCode);
    }
    if (url.pathname.endsWith('/qm_portfolio_submissions')) {
      const found = url.searchParams.get('id') === 'eq.submission'
        && url.searchParams.get('hunt_id') === 'eq.hunt'
        && url.searchParams.get('class_id') === 'eq.class';
      return Response.json(found ? [{ user_id: 'peserta', file_code: fileCode }] : []);
    }
    throw new Error('Laluan ujian tidak dijangka: ' + url.pathname);
  };

  function request(token?: string) {
    return new NextRequest('http://localhost/api/fail', {
      headers: token ? { Authorization: 'Bearer ' + token } : undefined,
    });
  }

  try {
    for (const [token, expected] of [
      [undefined, 401], ['tidak-sah', 401], ['rakan', 403], ['luar', 403], ['bekas-ko', 403],
    ] as const) {
      assert.equal((await GET(request(token), { params })).status, expected);
    }
    for (const [field, value] of [['huntId', 'lain'], ['classId', 'lain'], ['submissionId', 'lain']] as const) {
      assert.equal((await GET(request('pendidik'), { params: { ...params, [field]: value } })).status, 404);
    }
    for (const code of [fileCode, oldCode]) {
      const fileParams = { ...params, boardId: 'board', fileCode: code };
      for (const handler of [boardFile, submissionFile, profileFile, introFile]) {
        assert.equal((await handler(request(), { params: fileParams })).status, 404);
      }
    }
    assert.equal(storageReads, 0);
    for (const token of ['peserta', 'pendidik', 'ko-semasa']) {
      const response = await GET(request(token), { params });
      assert.equal(response.status, 200);
      assert.equal(await response.text(), 'Fail ujian');
      assert.equal(response.headers.get('location'), null);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      assert.match(response.headers.get('content-disposition') ?? '', /^attachment;/);
    }
    assert.equal((await boardFile(request(), { params: { classId: 'class', fileCode: publicCode } })).status, 200);
    assert.equal(storageReads, 4);
  } finally {
    globalThis.fetch = originalFetch;
  }
  console.log('LULUS: Bearer, skop hantaran dan empat laluan awam fail portfolio.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
