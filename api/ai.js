// Pośrednik do Gemini — klucz GEMINI_API_KEY zostaje na serwerze. Tylko dla zalogowanych.
import { getCaller } from './_auth.js';

const URL_GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const MAX_CHARS = 400_000;

const isText = (t) => typeof t === 'string' && t.trim() !== '';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metoda niedozwolona' });
  const caller = await getCaller(req);
  if (caller?.kind !== 'user') return res.status(401).json({ error: 'Zaloguj się ponownie.' });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'Asystent AI nie jest skonfigurowany. Skontaktuj się z administratorem systemu.' });

  const { messages, system } = req.body || {};
  const valid = Array.isArray(messages) && messages.length > 0
    && messages.every((m) => ['user', 'model'].includes(m?.role) && isText(m.text))
    && (system === undefined || typeof system === 'string');
  if (!valid) return res.status(400).json({ error: 'Nieprawidłowe zapytanie' });
  const size = messages.reduce((n, m) => n + m.text.length, (system || '').length);
  if (size > MAX_CHARS) return res.status(413).json({ error: 'Zapytanie jest za długie.' });

  try {
    const r = await fetch(URL_GEMINI, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: messages.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error('gemini:', r.status, data.error?.status, data.error?.message);
      return res.status(502).json({ error: 'Asystent AI jest chwilowo niedostępny. Spróbuj ponownie później.' });
    }
    const candidate = data.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const text = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('');
    if (!text) {
      return res.status(502).json({
        error: candidate?.finishReason === 'SAFETY'
          ? 'Zapytanie odrzucono ze względów bezpieczeństwa. Uprość opis.'
          : 'Asystent AI zwrócił pustą odpowiedź. Spróbuj ponownie.',
      });
    }
    return res.status(200).json({ text });
  } catch (err) {
    console.error('gemini:', err.name);
    return res.status(502).json({ error: 'Brak połączenia z asystentem AI.' });
  }
}
