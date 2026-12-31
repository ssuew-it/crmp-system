// fetch do /api/gas z tokenem zalogowanego użytkownika. Błąd HTTP = wyjątek,
// żeby odrzucony zapis nie wyglądał w interfejsie na udany.
import { auth } from './firebase';

export async function gasFetch(url, init = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Niezalogowany');
  const token = await user.getIdToken();
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({}));
    throw new Error(error || `HTTP ${res.status}`);
  }
  return res;
}
