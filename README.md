# Tankora Operations Intelligence (DEMO)

Operations, risk and performance monitoring platform for a Nigerian petroleum haulage company.
**All data is generated sample data. Nothing is connected to live systems.**
Everyone signs in with their own email and password. Records live on a server and are shared. The person who requested or changed a trip cannot approve it, and whoever recorded a delivery cannot approve its shortage.

## Run
Needs Node 22.13 or later.

```bash
npm install
npm run build
npm run start:local
```

Open http://localhost:3000. The first time, the terminal prints a setup code. Enter it to create the first administrator. Then add people under User management and send each one their password link.

While changing code, run `npm run dev:server` in one terminal and `npm run dev` in another.

## Put it online
- It needs one server that is always on, with a disk that is kept. Vercel does not offer that for this design.
- Start it with `npm start`. Set `DATA_FILE` (where the database is kept), `PORT`, `HOST=0.0.0.0` if the host requires it, and `TRUST_PROXY=1` if the host puts a proxy in front.
- It must be served over https. The sign-in cookie is refused otherwise.
- A backup is written once a day to a `backups` folder beside the database, and 14 are kept. Copy that folder somewhere else too.
- Locked out? Stop the server, run `node dist-server/main.js reset-link <email>` with the same `DATA_FILE`, and start it again.

## Architecture
- `server/` holds the database, accounts and every rule about who may do what. `server/commands.ts` lists everything that can be changed.
- `src/domain/forms.ts` holds the form checks. The browser runs them for quick feedback and the server runs them again.
- `src/data/DataContext.tsx` keeps the browser's copy up to date, every 15 seconds and after each save.

## Brand
Logo files are in `public/brand/`. Colours are tokens in `src/index.css`; the typeface is Overpass, which includes the ₦ sign.
The mark is a tanker barrel seen from behind: the T is the product surface and the dipstick that measures it.

## Status
See PROJECT_BLUEPRINT.md section 7.
