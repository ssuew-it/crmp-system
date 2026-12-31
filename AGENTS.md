# AGENTS.md — Wytyczne pracy nad repozytorium `crmp-system`

Zasady ustalone dla współpracy w zespole i pracy z asystentem AI:

## 1. Git i gałęzie (Branching)
- **Przed każdym nowym zadaniem** pobierz aktualną gałąź główną (`git fetch origin main` / `git pull origin main` — uwaga: w tym repozytorium główna gałąź nazywa się `main`, a nie `master`) i utwórz z niej **nową gałąź** (`git checkout -b feat/nazwa-zadania origin/main`).
- **Nie dopisuj nowych zmian do starych gałęzi** (np. po zmergowanym/wycofanym PR), ponieważ mogą bazować na nieaktualnym kodzie.

## 2. Pull Requesty (PR)
- Po wypchnięciu gałęzi na GitHuba (`git push -u origin <gałąź>`) utwórz **Pull Request** (*Compare & pull request*) z opisem wprowadzonych zmian i daj znać Mikołajowi, że PR czeka na review.
- Jeśli AI ma dostęp do tworzenia PR (np. przez `gh pr create` lub API GitHuba), powinno utworzyć PR z czytelnym opisem zmian; jeśli nie ma dostępu sieciowego lub `gh`, należy wypchnąć gałąź i podać gotowy opis PR do wklejenia na GitHubie.

## 3. Baza danych, SQL i uprawnienia
- Jeśli zmiana dodaje **usuwanie danych, nowe uprawnienia, nowe kolekcje/tabele lub zmiany w schemacie bazy (Supabase / Firestore / Google Apps Script)** — **koniecznie poinformuj o tym Mikołaja** przed lub razem z PR, aby zaktualizować bazę (SQL / reguły) i nie dublować zmian.
- Przed usunięciem pliku lub elementu powiązanego z bazą sprawdź, czy baza/backend potwierdza zmianę i nie ma aktywnych odwołań.

## 4. Testowanie i weryfikacja przed oddaniem zmian
- Na końcu pracy uruchom dostępne sprawdzenia:
  - `npm run test` (`vitest run`)
  - `npm run build` (`vite build`)
  *(Uwaga: projekt używa JavaScript/JSX bez TypeScriptu, więc nie ma osobnego kroku `typecheck`.)*
- Jeśli w środowisku brakuje `node_modules`, poinformuj użytkownika o konieczności uruchomienia `npm install` lub weryfikacji na CI.
- Przy testowaniu uprawnień w aplikacji warto sprawdzać widok zarówno z konta administratora, jak i zwykłego członka systemu (np. `administracja@`).
