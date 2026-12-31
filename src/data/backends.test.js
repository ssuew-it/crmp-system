import { describe, it, expect } from 'vitest';
import { BACKENDS, checkAccess, redact, stampIdentity } from './backends.js';

const status = (target, method, action, role) => checkAccess({ target, method, action, role })?.status ?? 200;

describe('checkAccess', () => {
  it('member czyta i składa wnioski, ale nie decyduje', () => {
    expect(status('sprzet', 'GET', '', 'member')).toBe(200);
    expect(status('sprzet', 'POST', 'nowaRezerwacja', 'member')).toBe(200);
    expect(status('sprzet', 'POST', 'zapiszWydanie', 'member')).toBe(403);
    expect(status('kalendarz', 'POST', 'submitBooking', 'user')).toBe(200);
    expect(status('kalendarz', 'POST', 'approveBooking', 'user')).toBe(403);
    expect(status('projekty', 'GET', 'deleteProjekt', 'member')).toBe(403);
    expect(status('ogloszenia', 'POST', '', 'member')).toBe(403);
  });
  it('role modułowe działają tylko w swoim module', () => {
    expect(status('sprzet', 'POST', 'zapiszWydanie', 'logitech')).toBe(200);
    expect(status('archiwum', 'POST', 'updateTeczka', 'logitech')).toBe(200);
    expect(status('mapa', 'GET', 'getAllPosters', 'promocja')).toBe(200);
    expect(status('sprzet', 'POST', 'zapiszWydanie', 'promocja')).toBe(403);
  });
  it('admin może wszystko z listy', () => {
    for (const [t, b] of Object.entries(BACKENDS)) {
      for (const a of Object.keys(b.get)) expect(status(t, 'GET', a, 'admin')).toBe(200);
      for (const a of Object.keys(b.post)) expect(status(t, 'POST', a, 'admin')).toBe(200);
    }
  });
  it('odrzuca nieznany moduł i akcję, także z prototypu obiektu', () => {
    expect(status('nic', 'GET', '', 'admin')).toBe(404);
    expect(status('constructor', 'GET', '', 'admin')).toBe(404);
    expect(status('sprzet', 'POST', 'toString', 'admin')).toBe(400);
    expect(status('sprzet', 'GET', 'zapiszWydanie', 'admin')).toBe(400);
  });
});

describe('redact', () => {
  const me = { role: 'member', email: 'ja@x.pl' };
  const sprzet = {
    sprzet: [{ KOD_QR: '1' }],
    wydania: [{ STATUS: 'WYDANE', Kto_wypozyczyl: 'Ktoś', Email: 'k@x.pl', PDF_Wydanie: 'u', Organizacja: 'O' }],
    rezerwacje: [{ ID: 'a', Kontakt: 'Ja | Email: JA@x.pl' }, { ID: 'b', Kontakt: 'Ktoś | Email: k@x.pl' }],
    apteczkiBraki: [{ Osoba: 'ja@x.pl' }, { Osoba: 'k@x.pl' }],
  };
  it('member nie dostaje cudzych danych o sprzęcie', () => {
    const r = redact('sprzet', sprzet, me);
    expect(r.wydania).toEqual([{ STATUS: 'WYDANE', Organizacja: 'O' }]);
    expect(r.rezerwacje).toEqual([sprzet.rezerwacje[0], { ID: 'b' }]);
    expect(r.apteczkiBraki).toEqual([{ Osoba: 'ja@x.pl' }]);
  });
  it('logitech dostaje komplet', () => {
    expect(redact('sprzet', sprzet, { ...me, role: 'logitech' })).toEqual(sprzet);
  });
  it('member widzi zajętość sal, ale tylko swoje decyzje i uzasadnienia', () => {
    const r = redact('kalendarz', {
      sale: [{ room: '1' }],
      pending: [{ id: 1, email: 'k@x.pl', room: '2', justification: 'tajne', notes: 'n' }],
      rejected: [{ id: 2, email: 'k@x.pl' }],
      approved_reqs: [{ id: 3, applicantName: 'ja@x.pl', email: '' }],
    }, me);
    expect(r.sale).toHaveLength(1);
    expect(r.pending).toEqual([{ id: 1, email: 'k@x.pl', room: '2' }]);
    expect(r.rejected).toEqual([]);
    expect(r.approved_reqs).toHaveLength(1);
  });
  it('ogłoszenia administratorów widzi tylko admin', () => {
    const n = [{ target: 'ADMIN' }, { target: 'ALL' }];
    expect(redact('ogloszenia', n, me)).toEqual([{ target: 'ALL' }]);
    expect(redact('ogloszenia', n, { role: 'admin', email: 'a@x.pl' })).toEqual(n);
  });
});

describe('stampIdentity', () => {
  it('nadpisuje podaną tożsamość', () => {
    expect(stampIdentity('kalendarz', { action: 'submitBooking', applicantName: 'ktoś' }, 'ja@x.pl').applicantName).toBe('ja@x.pl');
    expect(stampIdentity('kalendarz', { action: 'approveBooking', actor: 'ktoś' }, 'ja@x.pl').actor).toBe('ja@x.pl');
    expect(stampIdentity('sprzet', { action: 'zglosBrakiApteczki', osoba: 'ktoś' }, 'ja@x.pl').osoba).toBe('ja@x.pl');
  });
});
