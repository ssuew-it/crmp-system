import { describe, it, expect, vi, beforeEach } from 'vitest';

const s = vi.hoisted(() => ({ caller: null, doc: null, update: null, send: null }));
vi.mock('../api/_auth.js', () => ({ getCaller: async () => s.caller }));
vi.mock('../api/_firebaseAdmin.js', () => ({
  FieldValue: { serverTimestamp: () => 'teraz' },
  adminDb: () => ({ collection: () => ({ doc: () => ({ get: async () => ({ data: () => s.doc }), update: s.update }) }) }),
}));
vi.mock('resend', () => ({ Resend: class { emails = { send: s.send }; } }));
import ai from '../api/ai.js';
import decision from '../api/access-decision.js';

const call = async (fn, body, method = 'POST') => {
  const res = { status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await fn({ method, headers: {}, body }, res);
  return res;
};
const admin = { kind: 'user', email: 'a@x.pl', role: 'admin' };
const member = { ...admin, role: 'member' };

describe('api/ai', () => {
  const q = { messages: [{ role: 'user', text: 'Pytanie' }], system: 'Zasady' };
  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'tajny';
    s.caller = member;
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ thought: true, text: 'myśl' }, { text: 'Odpowiedź' }] } }] }),
    })));
  });
  it('wymaga logowania', async () => {
    s.caller = null;
    expect((await call(ai, q)).code).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('zwraca odpowiedź bez myśli modelu, klucz tylko w nagłówku', async () => {
    expect((await call(ai, q)).body).toEqual({ text: 'Odpowiedź' });
    const [url, init] = fetch.mock.calls[0];
    expect(url).not.toContain('tajny');
    expect(init.headers['x-goog-api-key']).toBe('tajny');
  });
  it('odrzuca złe i za długie zapytania', async () => {
    expect((await call(ai, {})).code).toBe(400);
    expect((await call(ai, { messages: [{ role: 'user', text: 'a'.repeat(400_001) }] })).code).toBe(413);
  });
  it('nie ujawnia szczegółów błędu Google', async () => {
    fetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: { message: 'projekt 123' } }) });
    const r = await call(ai, q);
    expect(r.code).toBe(502);
    expect(r.body.error).not.toContain('123');
  });
});

describe('api/access-decision', () => {
  beforeEach(() => {
    s.caller = admin;
    s.doc = { status: 'approved', email: 'nowy@x.pl', name: '<b>Ola</b>' };
    s.update = vi.fn(async () => {});
    s.send = vi.fn(async () => ({ error: null }));
  });
  it('tylko admin', async () => {
    s.caller = member;
    expect((await call(decision, { requestId: 'a' })).code).toBe(403);
    s.caller = null;
    expect((await call(decision, { requestId: 'a' })).code).toBe(401);
    expect(s.send).not.toHaveBeenCalled();
  });
  it('wysyła na adres z bazy, z nazwiskiem zabezpieczonym przed HTML', async () => {
    expect((await call(decision, { requestId: 'a', email: 'inny@x.pl' })).code).toBe(200);
    const mail = s.send.mock.calls[0][0];
    expect(mail.to).toBe('nowy@x.pl');
    expect(mail.html).toContain('&lt;b&gt;Ola');
    expect(s.update).toHaveBeenCalled();
  });
  it('nie wysyła bez decyzji ani drugi raz', async () => {
    s.doc = { ...s.doc, status: 'pending' };
    expect((await call(decision, { requestId: 'a' })).code).toBe(409);
    s.doc = { status: 'rejected', email: 'x@x.pl', decisionMailAt: 1 };
    expect((await call(decision, { requestId: 'a' })).body.alreadySent).toBe(true);
    expect(s.send).not.toHaveBeenCalled();
  });
});
