import { describe, it, expect, vi, beforeEach } from 'vitest';

const caller = vi.hoisted(() => ({ value: null }));
vi.mock('../api/_auth.js', () => ({ getCaller: async () => caller.value }));
import handler from '../api/gas.js';

const call = async (req) => {
  const res = { code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method: 'GET', headers: {}, query: {}, ...req }, res);
  return res;
};
const sent = () => { const [url, init] = fetch.mock.calls[0]; return { url: new URL(url), init }; };

describe('api/gas', () => {
  beforeEach(() => {
    process.env.GAS_PROXY_KEY = 'sekret';
    caller.value = { kind: 'user', email: 'ja@x.pl', role: 'member' };
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 200, text: async () => '{"success":true}' })));
  });
  it('bez logowania 401 i brak zapytania do Google', async () => {
    caller.value = null;
    expect((await call({ query: { target: 'sprzet' } })).code).toBe(401);
    caller.value = { kind: 'system' };
    expect((await call({ query: { target: 'sprzet' } })).code).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('member nie zatwierdzi rezerwacji', async () => {
    const r = await call({ method: 'POST', query: { target: 'kalendarz' }, body: '{"action":"approveBooking"}' });
    expect(r.code).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('nie da się podmienić klucza, payloadu ani powtórzyć akcji', async () => {
    await call({ query: { target: 'mapa', klucz: 'x', payload: '{"action":"removePoster"}' } });
    expect(sent().url.searchParams.get('klucz')).toBe('sekret');
    expect(sent().url.searchParams.has('payload')).toBe(false);
    expect((await call({ query: { target: 'projekty', action: ['getProjekty', 'deleteProjekt'] } })).code).toBe(400);
    expect((await call({ method: 'POST', query: { target: 'sprzet', action: 'zapiszWydanie' }, body: { action: 'nowaRezerwacja' } })).code).toBe(400);
  });
  it('POST dokłada tożsamość z tokenu', async () => {
    const r = await call({ method: 'POST', query: { target: 'kalendarz' }, body: '{"action":"submitBooking","applicantName":"ktoś"}' });
    expect(r.code).toBe(200);
    expect(JSON.parse(sent().init.body).applicantName).toBe('ja@x.pl');
  });
  it('mapa dostaje zapis jako payload w GET', async () => {
    caller.value.role = 'promocja';
    await call({ method: 'POST', query: { target: 'mapa' }, body: { action: 'removePoster', credId: 'a' } });
    expect(sent().init.method).toBeUndefined();
    expect(JSON.parse(sent().url.searchParams.get('payload')).credId).toBe('a');
  });
  it('odpowiedź HTML z Google to 502', async () => {
    fetch.mockResolvedValue({ status: 200, text: async () => '<html>' });
    expect((await call({ query: { target: 'sprzet' } })).code).toBe(502);
  });
});
