// Zasady dostępu do skryptów Google Apps Script (egzekwuje je serwer: api/gas.js).
//   'any'            — każdy zalogowany użytkownik CRA
//   'equipment' itd. — role zarządzające modułem (src/data/roles.js); nieznany moduł = tylko admin
// Akcja spoza listy jest odrzucana. '' to zapytanie bez parametru action.
import { canManage } from './roles.js';

export const BACKENDS = {
  sprzet: {
    get: { '': 'any', getNextNumber: 'equipment' },
    post: {
      nowaRezerwacja: 'any', zglosBrakiApteczki: 'any',
      zapiszWydanie: 'equipment', zapiszZwrot: 'equipment', updateRezerwacjaStatus: 'equipment',
      zamknijZgloszenieApteczki: 'equipment', setSerwisStatus: 'equipment', zapiszProtokolSzkody: 'equipment',
    },
  },
  kalendarz: {
    get: { '': 'any' },
    post: { submitBooking: 'any', approveBooking: 'sale', rejectBooking: 'sale', addExtension: 'sale' },
  },
  ogloszenia: { get: { '': 'any' }, post: { '': 'admin', delete: 'admin' } },
  dokumenty: { get: { '': 'any' }, post: {} },
  standy: { get: { '': 'any' }, post: { add: 'stands', updateStatus: 'stands' } },
  cred: { get: { '': 'any' }, post: {} },
  mapa: {
    postAsGet: true, // skrypt mapy odbiera zapisy jako ?payload=
    get: { '': 'any', getHistory: 'map', getAllPosters: 'map' },
    post: { addPosterMulti: 'map', removePoster: 'map', updateLocation: 'map', updatePoster: 'map' },
  },
  archiwum: { postAsGet: true, get: { getPlan: 'any' }, post: { updateTeczka: 'archive' } },
  projekty: {
    get: { getProjekty: 'any', addProjekt: 'projekty', updateProjekt: 'projekty', deleteProjekt: 'projekty' },
    post: {},
  },
  planSal: { get: { getSalaList: 'any', getSalaSchedule: 'any' }, post: {} },
};

const own = (obj, key) => (Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined);
export const getBackend = (target) => own(BACKENDS, String(target || ''));

// Zwraca { status, error } albo null, gdy akcja jest dozwolona.
export function checkAccess({ target, method, action, role }) {
  const backend = getBackend(target);
  if (!backend) return { status: 404, error: 'Nieznany moduł' };
  const rule = own(method === 'POST' ? backend.post : backend.get, String(action || ''));
  if (!rule) return { status: 400, error: 'Nieznana akcja' };
  if (rule !== 'any' && !canManage(role, rule)) return { status: 403, error: 'Brak uprawnień' };
  return null;
}

// Tożsamość w zapisie pochodzi z tokenu, nie z przeglądarki.
export function stampIdentity(target, body, email) {
  if (target === 'kalendarz') {
    return body.action === 'submitBooking'
      ? { ...body, applicantName: email }
      : { ...body, actor: email };
  }
  if (target === 'sprzet' && body.action === 'zglosBrakiApteczki') return { ...body, osoba: email };
  return body;
}

const isOwn = (row, email) =>
  Object.values(row || {}).some((v) => typeof v === 'string' && v.toLowerCase().includes(email));
const without = (row, keys) =>
  Object.fromEntries(Object.entries(row).filter(([k]) => !keys.includes(k)));
const rows = (v) => (Array.isArray(v) ? v : []);

// Usuwa dane innych osób, których dana rola nie potrzebuje.
export function redact(target, data, { role, email }) {
  if (!data || typeof data !== 'object') return data;
  const me = String(email).toLowerCase();
  if (target === 'sprzet' && !canManage(role, 'equipment')) {
    if (!('sprzet' in data)) return data;
    return {
      ...data,
      wydania: rows(data.wydania).map((w) => without(w, ['Kto_wypozyczyl', 'Email', 'PDF_Wydanie', 'PDF_Zwrot'])),
      rezerwacje: rows(data.rezerwacje).map((r) => (isOwn({ k: r.Kontakt }, me) ? r : without(r, ['Kontakt']))),
      apteczkiBraki: rows(data.apteczkiBraki).filter((r) => isOwn(r, me)),
    };
  }
  if (target === 'kalendarz' && !canManage(role, 'sale')) {
    const mine = (list) => rows(list).filter((r) => isOwn({ a: r.email, b: r.applicantName }, me));
    return {
      ...data,
      pending: rows(data.pending).map((r) =>
        (isOwn({ a: r.email, b: r.applicantName }, me) ? r : without(r, ['justification', 'notes']))),
      rejected: mine(data.rejected),
      approved_reqs: mine(data.approved_reqs),
    };
  }
  if (target === 'ogloszenia' && role !== 'admin' && Array.isArray(data)) {
    return data.filter((n) => n?.target !== 'ADMIN');
  }
  return data;
}
