// Jedyna droga z CRA do skryptów Google Apps Script: /api/gas?target=<moduł>.
// Weryfikuje logowanie i rolę, dokłada klucz GAS_PROXY_KEY (parametr `klucz`),
// a z odpowiedzi usuwa dane, których rola nie potrzebuje. Zasady: src/data/backends.js.
import { getCaller } from './_auth.js';
import { getBackend, checkAccess, redact, stampIdentity } from '../src/data/backends.js';

const exec = (id) => `https://script.google.com/macros/s/${id}/exec`;
const URLS = {
  sprzet: () => exec('AKfycbyRZFBR-7Lo2I-hXnFykVV5Bose6Z4tv7Hp7Si5LGV9lsiVdx8pCIKXBy_Z5eytRHQzGg'),
  kalendarz: () => exec('AKfycbwy2oHgy_tsWrrSQ39XRteKuxjRK46yiMvsYDqT-Z4xOUUhfkCAzGMLzXs-i8ckIIBxhg'),
  ogloszenia: () => exec('AKfycbxiFv70EvHp709-j4Lrxm7mbnxgybCXuzkgUubNQedCuc4EuanK3lxUttQwpvgE1UGyng'),
  dokumenty: () => exec('AKfycby06P_0sI4H0PMMrBQgTwp9fF_ftGrNFUMpEdYcWOrQMqPqdsT9-CmbE1Ir-2a1DlldiQ'),
  standy: () => exec('AKfycbwNtQx8na9KJnx6RvdwgzcmPM07Vym5dqgjrGJCXTxOMxdv2Q2kGqquME3uqpgSTBs'),
  cred: () => exec('AKfycbzAvKdBA-8C773HeI9AjGsGh-xtzplOwnHrlXEkqS7ELN2FkRnlRGFgpkAAmZGDeWRkvA'),
  mapa: () => exec('AKfycbyO_eJLtdAs63yScKpVuIzbkCQoQKqQTcWgBN_nlfjg__nAkzXXVYuuisKm_MHmoQ5rNw'),
  archiwum: () => process.env.GAS_ARCHIWUM_URL,
  projekty: () => process.env.VITE_AS_URL || process.env.VITE_AS_SALA_URL,
  planSal: () => process.env.VITE_AS_SALA_URL || process.env.VITE_AS_URL,
};

function parseBody(body) {
  if (body && typeof body === 'object' && !Buffer.isBuffer(body)) return body;
  try {
    const parsed = JSON.parse(String(body || ''));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Metoda niedozwolona' });

  const caller = await getCaller(req);
  if (caller?.kind !== 'user') return res.status(401).json({ error: 'Brak autoryzacji' });

  const isPost = req.method === 'POST';
  const { target: rawTarget, klucz: _ignored, payload: _payload, ...query } = req.query;
  const target = String(rawTarget || '');
  let body = isPost ? parseBody(req.body) : null;
  if (isPost && !body) return res.status(400).json({ error: 'Nieprawidłowe dane' });

  // Powtórzony parametr (?action=a&action=b) przychodzi jako tablica — nie zgadujemy, który obowiązuje.
  if (Object.values(query).some(Array.isArray)) return res.status(400).json({ error: 'Powtórzony parametr' });
  if (isPost && query.action) return res.status(400).json({ error: 'Akcja musi być w treści' });

  const denied = checkAccess({ target, method: req.method, action: isPost ? body.action : query.action, role: caller.role });
  if (denied) return res.status(denied.status).json({ error: denied.error });

  const base = URLS[target]();
  if (!base) return res.status(503).json({ error: 'Moduł nie jest skonfigurowany' });

  const url = new URL(base);
  if (!isPost) Object.entries(query).forEach(([k, v]) => url.searchParams.set(k, v));
  if (process.env.GAS_PROXY_KEY) url.searchParams.set('klucz', process.env.GAS_PROXY_KEY);

  const init = { redirect: 'follow' };
  if (isPost) {
    const json = JSON.stringify(stampIdentity(target, body, caller.email));
    if (getBackend(target).postAsGet) url.searchParams.set('payload', json);
    else Object.assign(init, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: json });
  }

  try {
    const gasRes = await fetch(url, init);
    const text = await gasRes.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      console.error(`gas ${target}: odpowiedź nie jest JSON-em, HTTP ${gasRes.status}`);
      return res.status(502).json({ error: 'Skrypt Google zwrócił nieprawidłową odpowiedź' });
    }
    return res.status(200).json(isPost ? data : redact(target, data, caller));
  } catch (err) {
    console.error(`gas ${target}:`, err.name);
    return res.status(502).json({ error: 'Brak połączenia ze skryptem Google' });
  }
}
