// Mail do wnioskodawcy po decyzji w panelu /wnioski. Tylko admin.
// Adres i decyzja pochodzą z bazy, nie z przeglądarki; każdy wniosek dostaje jeden mail.
import { Resend } from 'resend';
import { adminDb, FieldValue } from './_firebaseAdmin.js';
import { getCaller } from './_auth.js';
import { FROM, emailShell, ctaButton, esc } from './_email.js';

const APP = (process.env.APP_URL || 'https://cra-system.vercel.app').replace(/\/$/, '');
const P = 'color:#334155;font-size:16px;line-height:1.6;margin:0 0 12px;';

const approved = (name) => ({
  subject: 'Dostęp do CRA przyznany',
  html: emailShell('Dostęp przyznany — CRA', `
    <p style="${P}">Cześć ${esc(name)}!</p>
    <p style="${P}">Twój wniosek o dostęp do CRA został <strong>zatwierdzony</strong>. Zaloguj się przez Google na adres, który podano we wniosku.</p>
    ${ctaButton('Przejdź do CRA', APP)}`),
});
const rejected = (name) => ({
  subject: 'Wniosek o dostęp do CRA — odrzucony',
  html: emailShell('Wniosek odrzucony — CRA', `
    <p style="${P}">Cześć ${esc(name)},</p>
    <p style="${P}">Twój wniosek o dostęp do CRA nie został zatwierdzony. Jeśli to pomyłka, napisz na
      <a href="mailto:administracja@samorzad.ue.wroc.pl" style="color:#4f46e5;">administracja@samorzad.ue.wroc.pl</a>.</p>`),
});

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metoda niedozwolona' });
  const caller = await getCaller(req);
  if (caller?.kind !== 'user') return res.status(401).json({ error: 'Brak autoryzacji' });
  if (caller.role !== 'admin') return res.status(403).json({ error: 'Brak uprawnień' });

  const requestId = String(req.body?.requestId || '');
  if (!requestId || requestId.includes('/')) return res.status(400).json({ error: 'Nieprawidłowy wniosek' });

  try {
    const ref = adminDb().collection('access_requests').doc(requestId);
    const data = (await ref.get()).data();
    if (!data) return res.status(404).json({ error: 'Nie znaleziono wniosku' });
    if (!['approved', 'rejected'].includes(data.status)) return res.status(409).json({ error: 'Wniosek nie ma decyzji' });
    if (data.decisionMailAt) return res.status(200).json({ ok: true, alreadySent: true });

    const mail = data.status === 'approved' ? approved(data.name) : rejected(data.name);
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({ from: FROM, to: data.email, ...mail });
    if (error) {
      console.error('access-decision resend:', error.name);
      return res.status(502).json({ error: 'Nie udało się wysłać maila' });
    }
    await ref.update({ decisionMailAt: FieldValue.serverTimestamp() });
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('access-decision:', err);
    return res.status(500).json({ error: 'Błąd serwera' });
  }
}
