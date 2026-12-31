-- Zamyka tabele skanera sal dla klucza publicznego. Serwer (api/skaner.js) używa
-- klucza serwisowego, którego te reguły nie dotyczą.
-- URUCHOM DOPIERO, gdy nowy skaner działa na produkcji — wcześniej wyłączy stary.
-- Supabase → SQL Editor. Skrypt nie usuwa żadnych danych.

-- KROK 1: obejrzyj obecne reguły i zapisz wynik (przyda się, gdyby trzeba było wrócić).
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where (schemaname = 'public' and tablename in ('rooms', 'room_sessions', 'session_handovers', 'blacklist_violations'))
   or (schemaname = 'storage' and tablename = 'objects');

-- KROK 2: włącz RLS i odbierz dostęp kluczowi publicznemu.
begin;
alter table public.rooms                enable row level security;
alter table public.room_sessions        enable row level security;
alter table public.session_handovers    enable row level security;
alter table public.blacklist_violations enable row level security;
revoke all on public.rooms, public.room_sessions, public.session_handovers, public.blacklist_violations
  from anon, authenticated;
commit;

-- KROK 3: w wyniku kroku 1 znajdź reguły storage.objects z 'room-photos' dla INSERT/UPDATE/DELETE
-- i usuń je (serwer wydaje jednorazowe adresy, więc nie są potrzebne):
--   drop policy "NAZWA_REGULY" on storage.objects;

-- COFNIĘCIE kroku 2:
--   grant select, insert, update on public.rooms, public.room_sessions, public.session_handovers,
--     public.blacklist_violations to anon, authenticated;
-- i ewentualnie "disable row level security", jeśli przed zmianą było wyłączone.
