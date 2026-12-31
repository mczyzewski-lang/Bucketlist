# BucketPact (bucketpact.com)

- `index.html`, `img/`, `fanfara.mp3` – prywatna lista (artefakt w Claude).
- `web/` – publiczna aplikacja: statyczne pliki, bez kroku budowania.
- `supabase/schema.sql` – baza i reguły dostępu.

## Uruchomienie publicznej wersji

1. Załóż projekt na supabase.com i uruchom `supabase/schema.sql` w SQL Editor.
2. Authentication → Providers: włącz Email (magic link) i Google (wymaga Client ID i Secret z Google Cloud Console).
3. Authentication → URL Configuration: wpisz adres strony jako Site URL i Redirect URL.
4. Settings → API: skopiuj Project URL i klucz `anon` do `web/config.js`.
5. Railway: w katalogu głównym jest `Dockerfile` (Caddy serwujący `web/` na porcie `$PORT`); w ustawieniach usługi wybierz gałąź z kodem. Inny hosting: wystaw katalog `web/` na dowolnym hostingu statycznym (Vercel, Netlify, Cloudflare Pages: katalog główny `web`, bez komendy budowania).

Bez kluczy w `web/config.js` aplikacja działa w trybie podglądu: lista zapisuje się tylko w przeglądarce.

## Newsletter

W Supabase → SQL Editor:

```sql
select email, name, newsletter_at from public.profiles where newsletter order by newsletter_at;
```
