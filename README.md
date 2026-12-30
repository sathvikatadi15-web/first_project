# Keywise

A privacy-first password strength checker and secure password generator with optional user accounts for saving generator preferences.

## Run locally

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
```

Open the Vite URL printed in the terminal. The React app runs on Vite and proxies `/api` requests to the Express API on port `3001`.

For a production build, run `npm run build`, then start the server with `npm start`. Set `NODE_ENV=production` and a long, random `SESSION_SECRET` before starting. `PORT` and `DATABASE_PATH` can optionally be set to customize the server port and SQLite database location.

## Privacy and security

- Password analysis is performed by the API in memory; submitted passwords are not logged or persisted.
- Generated passwords use Node's cryptographic random-number generator and are returned with `Cache-Control: no-store`.
- Account passwords are stored only as bcrypt hashes. Passwords checked or generated are never saved.
- User preferences and expiring HTTP-only session records are stored in SQLite. Preference endpoints are scoped to the signed-in user.
- Session cookies use `SameSite=Lax`; production cookies are also `Secure`. Configure HTTPS in production.

The SQLite database is created automatically at `server/passwords.db` by default.
