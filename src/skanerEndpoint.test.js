import { describe, it, expect, vi, beforeEach } from 'vitest';

const s = vi.hoisted(() => ({ caller: null, t: {}, n: 0 }));
vi.mock('../api/_auth.js', () => ({ getCaller: async () => s.caller }));
// Minimalna atrapa zapytań Supabase działająca na tablicach w pamięci.
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    storage: { from: () => ({
      createSignedUploadUrl: async (path) => ({ data: { token: 'tok', path }, error: null }),
      getPublicUrl: (p) => ({ data: { publicUrl: `https://f/${p}` } }),
    }) },
    from(name) {
      const table = (s.t[name] ??= []);
      const f = []; let op = 'select'; let patch; let one = false;
      const q = {
        select: () => q, limit: () => q,
        eq: (k, v) => { f.push((r) => r[k] === v); return q; },
        gte: (k, v) => { f.push((r) => r[k] >= v); return q; },
        insert: ([row]) => { op = 'insert'; patch = row; return q; },
        update: (p) => { op = 'update'; patch = p; return q; },
        single: () => { one = true; return q; }, maybeSingle: () => { one = true; return q; },
        then(ok) {
          let out;
          if (op === 'insert') { out = [{ id: ++s.n, status: 'ONGOING', ...patch }]; table.push(out[0]); }
          else { out = table.filter((r) => f.every((x) => x(r))); if (op === 'update') out.forEach((r) => Object.assign(r, patch)); }
          ok({ data: one ? out[0] || null : out.map((r) => ({ ...r })), error: null });
        },
      };
      return q;
    },
  }),
}));
import handler from '../api/skaner.js';

const as = (email) => { s.caller = email && { kind: 'user', email, role: 'member' }; };
const call = async (action, input) => {
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method: 'POST', headers: {}, body: { action, ...input } }, res);
  return res;
};
const qrHash = 'qr';
const checks = { trash: true, dishes: true, lights: true };
const enter = async () => {
  const { uploads } = (await call('uploadUrls', { qrHash, type: 'checkin', extensions: ['webp'] })).body;
  return call('checkIn', { qrHash, purpose: 'Praca', paths: uploads.map((u) => u.path) });
};

describe('api/skaner', () => {
  beforeEach(() => {
    process.env.VITE_SUPABASE_URL = 'https://x'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k';
    s.t = { rooms: [{ id: 'r1', name: '110 L', qr_hash: qrHash }] };
    as('ja@x.pl');
  });
  it('wymaga logowania', async () => {
    as(null);
    expect((await call('scan', { qrHash })).code).toBe(401);
  });
  it('odrzuca nieznaną akcję, także z prototypu', async () => {
    expect((await call('constructor', {})).code).toBe(400);
  });
  it('wejście, wyjście i zwolnienie sali', async () => {
    expect((await enter()).code).toBe(200);
    expect((await call('scan', { qrHash })).body.activeSession).toBeTruthy();
    expect((await enter()).code).toBe(409);
    const { uploads } = (await call('uploadUrls', { qrHash, type: 'checkout', extensions: ['webp'] })).body;
    const paths = uploads.map((u) => u.path);
    expect((await call('checkOut', { qrHash, paths, checks: { trash: true } })).code).toBe(400);
    expect((await call('checkOut', { qrHash, paths, checks })).code).toBe(200);
    expect((await call('scan', { qrHash })).body).toEqual({ room: { id: 'r1', name: '110 L', qr_hash: qrHash } });
  });
  it('obca osoba nie zwolni sali i nie zobaczy PIN-u', async () => {
    await enter();
    const { handover_pin: pin } = (await call('startHandover', { qrHash })).body;
    as('ktos@x.pl');
    expect((await call('checkOut', { qrHash, paths: ['a'], checks })).code).toBe(403);
    expect((await call('startHandover', { qrHash })).code).toBe(403);
    expect(JSON.stringify((await call('scan', { qrHash })).body)).not.toContain(pin);
  });
  it('przekazanie działa raz i tylko z dobrym PIN-em', async () => {
    await enter();
    const { id, handover_pin: pin } = (await call('startHandover', { qrHash })).body;
    as('nowy@x.pl');
    expect((await call('acceptHandover', { qrHash, pin: pin === '1234' ? '1235' : '1234' })).code).toBe(403);
    expect((await call('acceptHandover', { qrHash, pin })).code).toBe(200);
    expect((await call('acceptHandover', { qrHash, pin })).code).toBe(403);
    expect((await call('handoverStatus', { id })).code).toBe(404);
    as('ja@x.pl');
    expect((await call('handoverStatus', { id })).body.status).toBe('ACCEPTED');
  });
  it('stary PIN wygasa', async () => {
    await enter();
    const { handover_pin: pin } = (await call('startHandover', { qrHash })).body;
    s.t.session_handovers[0].requested_at = new Date(Date.now() - 3600_000).toISOString();
    as('nowy@x.pl');
    expect((await call('acceptHandover', { qrHash, pin })).code).toBe(403);
  });
  it('nie przyjmuje cudzych ścieżek plików', async () => {
    for (const p of ['r1/ktos_x_pl_checkin_a.webp', 'r1/ja_x_pl_checkin_/../b', 'https://zly.pl/a.png']) {
      expect((await call('checkIn', { qrHash, purpose: 'x', paths: [p] })).code).toBe(400);
    }
  });
  it('blokada Zarządu działa na serwerze', async () => {
    s.t.blacklist_violations = [{ user_id: 'ja@x.pl', valid_until: '2999-01-01' }];
    expect((await call('scan', { qrHash })).code).toBe(403);
  });
});
