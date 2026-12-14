import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

async function main() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:9';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'ujian-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'ujian-service';

  const { GET, POST } = await import('../src/app/api/portfolio/[huntId]/[classId]/[submissionId]/route');
  const params = { huntId: 'hunt', classId: 'kelas', submissionId: 'hantaran' };
  const originalFetch = globalThis.fetch;
  let penilaian = 0;
  let bacaan = 0;

  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.origin, 'http://127.0.0.1:9');
    if (url.pathname === '/auth/v1/user') {
      const id = new Headers(init?.headers).get('Authorization')?.slice(7);
      return Response.json({ id, aud: 'authenticated' });
    }
    if (url.pathname.endsWith('/qm_portfolio_role')) {
      const body = JSON.parse(String(init?.body));
      if (body.p_class !== 'kelas') return Response.json(null);
      return Response.json(body.p_actor === 'pendidik' ? 'educator' : 'participant');
    }
    if (url.pathname.endsWith('/qm_portfolio_review')) {
      penilaian++;
      const body = JSON.parse(String(init?.body));
      assert.equal(body.p_actor, 'pendidik');
      assert.equal(body.p_submission, 'hantaran');
      assert.equal(body.p_score, 80);
      if (body.p_versi === 1) return Response.json({ code: 'PT409', message: 'Submission version changed' }, { status: 409 });
      assert.equal(body.p_versi, 2);
      return Response.json({ status: 'graded', score: 80, versi: 2 });
    }
    if (url.pathname.endsWith('/qm_portfolio_submissions')) {
      assert.equal(url.searchParams.get('class_id'), 'eq.kelas');
      assert.equal(url.searchParams.get('hunt_id'), 'eq.hunt');
      return Response.json(url.searchParams.get('id') === 'eq.hantaran' ? [{ id: 'hantaran' }] : []);
    }
    if (url.pathname.endsWith('/qm_portfolio_submission_history')) {
      bacaan++;
      assert.equal(url.searchParams.get('submission_id'), 'eq.hantaran');
      assert.equal(url.searchParams.get('id'), 'lt.99');
      return Response.json(Array.from({ length: 21 }, (_, i) => ({ id: 98 - i })));
    }
    throw new Error('Laluan ujian tidak dijangka: ' + url.pathname);
  };

  function request(token?: string, body?: object, query = '') {
    const headers = new Headers();
    if (token) headers.set('Authorization', 'Bearer ' + token);
    if (body) headers.set('Content-Type', 'application/json');
    return new NextRequest('http://localhost/api/portfolio' + query, {
      headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
    });
  }

  try {
    assert.equal((await GET(request(), { params })).status, 401);
    assert.equal((await GET(request('peserta'), { params })).status, 403);
    assert.equal((await GET(request('pendidik'), { params: { ...params, classId: 'lain' } })).status, 403);
    assert.equal((await GET(request('pendidik'), { params: { ...params, submissionId: 'lain' } })).status, 404);
    assert.equal((await GET(request('pendidik', undefined, '?before=0'), { params })).status, 400);
    assert.equal(bacaan, 0);
    const sejarah = await GET(request('pendidik', undefined, '?before=99'), { params });
    assert.equal(sejarah.status, 200);
    const { history, hasMore } = await sejarah.json();
    assert.equal(history.length, 20);
    assert.equal(hasMore, true);

    const grade = { action: 'grade', score: 80 };
    assert.equal((await POST(request('peserta', { ...grade, versi: 2 }), { params })).status, 403);
    assert.equal((await POST(request('pendidik', grade), { params })).status, 400);
    assert.equal((await POST(request('pendidik', { ...grade, score: 7.5, versi: 2 }), { params })).status, 400);
    assert.equal(penilaian, 0);
    assert.equal((await POST(request('pendidik', { ...grade, versi: 1 }), { params })).status, 409);
    const terkini = await POST(request('pendidik', { ...grade, versi: 2 }), { params });
    assert.equal(terkini.status, 200);
    assert.deepEqual(await terkini.json(), { submission: { status: 'graded', score: 80, versi: 2 } });
    assert.equal(penilaian, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
  console.log('LULUS: akses sejarah, halaman sejarah dan konflik versi semakan portfolio.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
