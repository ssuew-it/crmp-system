# Zamknięcie skryptów Google dla osób z zewnątrz

Dopóki skrypty nie sprawdzają klucza, każdy, kto zna ich adres, może czytać dane. Adresy są w historii publicznego repo. Kolejność jest ważna — odwrotna wyłączy moduły CRA.

## 1. Wdrożenie CRA
Scal PR z `api/gas.js` i sprawdź na produkcji, że moduły się ładują. Na tym etapie nic jeszcze nie jest zablokowane.

## 2. Klucz w Vercelu
1. Wygeneruj długi losowy ciąg, np. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. Vercel → projekt → Settings → Environment Variables → `GAS_PROXY_KEY` (Production i Preview).
3. Zrób redeploy produkcji.

## 3. Skrypty — po kolei
Skrypty: sprzęt, kalendarz sal, ogłoszenia, dokumenty (Lex), standy, CRED, mapa plakatów, archiwum, projekty / plan sal UEW.

W każdym:
1. Wklej na końcu funkcję z [klucz-cra.gs](klucz-cra.gs).
2. W `doGet(e)` i `doPost(e)` dodaj pierwszą linię: `var blokada = brakKlucza_(e); if (blokada) return blokada;`
3. Wdróż → Zarządzaj wdrożeniami → ołówek → **Nowa wersja** (nie nowe wdrożenie, bo zmieni się adres).
4. Ustawienia projektu → Właściwości skryptu → `CRA_KLUCZ` = wartość z Vercela.
5. Otwórz moduł w CRA. Gdy nie działa, usuń właściwość `CRA_KLUCZ` — blokada znika od razu.

`sale-backend.gs` i `sprzet-backend.gs` mają już te linie. `GAS_updated.js` (mapa) jest starszy niż wersja produkcyjna — nie wklejaj go w całości, dodaj tylko klucz.

## 4. Sprawdzenie
Otwórz adres skryptu w oknie prywatnym. Ma pokazać `{"success":false,"error":"Brak dostępu"}`.
