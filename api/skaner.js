// Skaner sal: jedyna droga do Supabase. Klucz serwisowy zostaje na serwerze,
// a użytkownik pochodzi z tokenu Firebase. Tabele są zamknięte dla klucza publicznego
// (docs/supabase/skaner-zamkniecie.sql).
import { createClient } from '@supabase/supabase-js';
import { randomInt, randomUUID } from 'node:crypto';
import { getCaller } from './_auth.js';

const BUCKET = 'room-photos';
const PIN_TTL_MS = 15 * 60 * 1000;
const MAX_FILES = 10;
const EXT = /^[a-z0-9]{1,5}$/;

class UserError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const must = ({ data, error }) => { if (error) throw error; return data; };
const isHost = (s, email) => String(s.host_id).toLowerCase() === email;
const publicSession = (s) => s && { id: s.id, status: s.status };

const folder = (roomId, email, type) => `${roomId}/${email.replace(/[^a-zA-Z0-9]/g, '_')}_${type}_`;

async function findRoom(db, qrHash) {
  if (typeof qrHash !== 'string' || !qrHash) throw new UserError(400, 'Nieprawidłowy kod QR sali.');
  const room = must(await db.from('rooms').select('id, name').eq('qr_hash', qrHash).maybeSingle());
  if (!room) throw new UserError(404, 'Nieprawidłowy kod QR sali.');
  return room;
}
const ongoing = async (db, roomId) =>
  must(await db.from('room_sessions').select('*').eq('room_id', roomId).eq('status', 'ONGOING').limit(1))[0] || null;

async function mySession(db, qrHash, email) {
  const room = await findRoom(db, qrHash);
  const session = await ongoing(db, room.id);
  if (!session || !isHost(session, email)) throw new UserError(403, 'Nie jesteś gospodarzem tej sali.');
  return { room, session };
}

// Przyjmujemy tylko pliki, dla których serwer sam wydał ścieżkę temu użytkownikowi.
function photoUrls(db, paths, prefix) {
  const ok = Array.isArray(paths) && paths.length > 0 && paths.length <= MAX_FILES
    && paths.every((p) => typeof p === 'string' && p.startsWith(prefix) && !p.includes('..') && !p.slice(prefix.length).includes('/'));
  if (!ok) throw new UserError(400, 'Dodaj przynajmniej jedno zdjęcie lub wideo.');
  return paths.map((p) => db.storage.from(BUCKET).getPublicUrl(p).data.publicUrl).join(',');
}

const actions = {
  async scan(db, email, { qrHash }) {
    const room = await findRoom(db, qrHash);
    const session = await ongoing(db, room.id);
    if (!session) return { room };
    if (isHost(session, email)) return { room, activeSession: publicSession(session) };
    return { room, occupiedSession: { ...publicSession(session), occupant: String(session.host_id).split('@')[0] } };
  },

  async uploadUrls(db, email, { qrHash, type, extensions }) {
    if (!['checkin', 'checkout'].includes(type)) throw new UserError(400, 'Nieprawidłowy typ pliku.');
    if (!Array.isArray(extensions) || !extensions.length || extensions.length > MAX_FILES
      || !extensions.every((x) => typeof x === 'string' && EXT.test(x))) throw new UserError(400, 'Nieprawidłowe pliki.');
    const room = type === 'checkout' ? (await mySession(db, qrHash, email)).room : await findRoom(db, qrHash);
    return {
      uploads: await Promise.all(extensions.map(async (ext) => {
        const path = `${folder(room.id, email, type)}${randomUUID()}.${ext}`;
        const { token } = must(await db.storage.from(BUCKET).createSignedUploadUrl(path));
        return { path, token };
      })),
    };
  },

  async checkIn(db, email, { qrHash, purpose, paths }) {
    const room = await findRoom(db, qrHash);
    const why = String(purpose || '').trim().slice(0, 500);
    if (!why) throw new UserError(400, 'Podaj cel wejścia.');
    const urls = photoUrls(db, paths, folder(room.id, email, 'checkin'));
    if (await ongoing(db, room.id)) throw new UserError(409, 'Sala jest już zajęta. Zeskanuj kod ponownie.');
    const session = must(await db.from('room_sessions')
      .insert([{ room_id: room.id, host_id: email, purpose: why, check_in_photo_url: urls }]).select().single());
    return { activeSession: publicSession(session) };
  },

  async checkOut(db, email, { qrHash, paths, checks }) {
    if (!checks?.trash || !checks?.dishes || !checks?.lights) throw new UserError(400, 'Zaznacz wszystkie pola kontrolne!');
    const { room, session } = await mySession(db, qrHash, email);
    must(await db.from('room_sessions').update({
      check_out_time: new Date().toISOString(),
      check_out_photo_url: photoUrls(db, paths, folder(room.id, email, 'checkout')),
      checklist_completed: true,
      status: 'COMPLETED',
    }).eq('id', session.id));
    return { ok: true };
  },

  async startHandover(db, email, { qrHash }) {
    const { session } = await mySession(db, qrHash, email);
    const row = must(await db.from('session_handovers').insert([{
      original_session_id: session.id, from_user_id: email, handover_pin: String(randomInt(1000, 10000)),
      status: 'PENDING', requested_at: new Date().toISOString(),
    }]).select().single());
    return { id: row.id, handover_pin: row.handover_pin, status: row.status };
  },

  async handoverStatus(db, email, { id }) {
    const row = must(await db.from('session_handovers').select('status').eq('id', id).eq('from_user_id', email).maybeSingle());
    if (!row) throw new UserError(404, 'Nie znaleziono przekazania.');
    return { status: row.status };
  },

  async acceptHandover(db, email, { qrHash, pin }) {
    if (!/^\d{4}$/.test(String(pin || ''))) throw new UserError(400, 'PIN musi mieć 4 cyfry.');
    const room = await findRoom(db, qrHash);
    const session = await ongoing(db, room.id);
    const handover = session && must(await db.from('session_handovers').select('id')
      .eq('original_session_id', session.id).eq('handover_pin', String(pin)).eq('status', 'PENDING')
      .gte('requested_at', new Date(Date.now() - PIN_TTL_MS).toISOString()).limit(1))[0];
    if (!handover) throw new UserError(403, 'Błędny lub nieaktualny PIN.');

    const now = new Date().toISOString();
    // Warunek na status sprawia, że przekazanie zadziała tylko raz.
    const taken = must(await db.from('session_handovers')
      .update({ status: 'ACCEPTED', to_user_id: email, resolved_at: now })
      .eq('id', handover.id).eq('status', 'PENDING').select('id'));
    if (!taken.length) throw new UserError(409, 'Sala została już przejęta.');
    must(await db.from('room_sessions').update({ status: 'HANDED_OVER', check_out_time: now }).eq('id', session.id));
    const next = must(await db.from('room_sessions').insert([{
      room_id: room.id, host_id: email,
      purpose: `Przejęcie sali po: ${String(session.host_id).split('@')[0]}`,
      check_in_photo_url: session.check_in_photo_url,
    }]).select().single());
    return { activeSession: publicSession(next) };
  },
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metoda niedozwolona' });
  const caller = await getCaller(req);
  if (caller?.kind !== 'user') return res.status(401).json({ error: 'Zaloguj się, aby korzystać ze skanera.' });

  const { action, ...input } = req.body || {};
  const run = Object.prototype.hasOwnProperty.call(actions, String(action)) ? actions[action] : null;
  if (!run) return res.status(400).json({ error: 'Nieznana akcja' });

  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return res.status(503).json({ error: 'Skaner nie jest skonfigurowany. Skontaktuj się z administratorem systemu.' });

  try {
    const db = createClient(url, key, { auth: { persistSession: false } });
    const blocked = must(await db.from('blacklist_violations').select('user_id')
      .eq('user_id', caller.email).gte('valid_until', new Date().toISOString()).limit(1));
    if (blocked.length) return res.status(403).json({ error: 'Odmowa dostępu. Masz aktywną blokadę nałożoną przez Zarząd.', blocked: true });
    return res.status(200).json(await run(db, caller.email, input));
  } catch (err) {
    if (err instanceof UserError) return res.status(err.status).json({ error: err.message });
    console.error(`skaner ${action}:`, err.code || '', err.message);
    return res.status(500).json({ error: 'Błąd serwera. Spróbuj ponownie.' });
  }
}
