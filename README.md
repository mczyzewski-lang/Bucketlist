# Lista marzeń (BucketPact.com)

- `web/` – aplikacja w przeglądarce (statyczne pliki, bez kroku budowania).
- `server.js` – serwer Node: wystawia `web/` i API kont, sesji i list na Postgresie. Tabele tworzy sam przy starcie.
- `Dockerfile` – obraz, który buduje Railway.
- `index.html`, `img/`, `fanfara.mp3` – prywatna lista (artefakt w Claude), nie trafia do obrazu.

## Zmienne środowiskowe usługi

| Zmienna | Po co |
| --- | --- |
| `DATABASE_URL` | Połączenie z Postgresem. W Railway: `${{Postgres.DATABASE_URL}}`. Bez niej aplikacja działa w trybie podglądu (lista tylko w przeglądarce). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Opcjonalnie: włącza przycisk „Zarejestruj się przez Google”. Redirect URI w Google Cloud: `https://TWOJA-DOMENA/api/auth/google/callback`. |
| `PORT` | Ustawia Railway. |

## Lokalnie

```
npm install
DATABASE_URL=postgres://user:haslo@localhost:5432/baza npm start
```

## Newsletter

```sql
select email, name, newsletter_at from users where newsletter order by newsletter_at;
```
