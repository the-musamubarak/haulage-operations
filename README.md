# Litremark Operations Intelligence

**[Try the live demo](https://haulage-operations.vercel.app)**. There is no password, and you get your own private copy.

[![The demo's landing page, with tankers moving along Nigeria's highways](docs/screenshots/landing.png)](https://haulage-operations.vercel.app)

An operations app for petroleum haulage companies in Nigeria. It follows every vehicle, trip and load, shows where product goes missing, and lists what needs a decision today.

Designed and built by [Zorbit Technology](https://www.zorbittechnology.com.ng).

![Dashboard with the fleet by status and the problems that need attention](docs/screenshots/dashboard.png)

Every vehicle, trip, person and figure in the app and in these pictures is made up.

## What it does
- **Trips:** request, approve, load, dispatch and deliver. The person who requested a trip cannot approve it.
- **Checks before dispatch:** papers, open safety faults, the driver's licence, and whether the vehicle can carry the product and quantity.
- **Losses:** compares what was loaded with what was delivered, applies a tolerance for each product, and keeps normal variance apart from shortages.
- **Live 3D map:** satellite and street views, 3D terrain and buildings, vehicles moving along real highways, and every new trip, theft report, incident or depot shown the moment it is saved.
- **Theft, incidents, risks and corrective actions**, each with its own register.
- **Vehicles, drivers, maintenance and document expiry**, with alerts for anything overdue.
- **Reports** and CSV files that open correctly in Excel.
- **Accounts:** a password for each person, 11 roles, and an audit log of every change.

## Screenshots

| Losses and shortages | Dispatch approvals |
|---|---|
| ![Shortage value, trend and causes](docs/screenshots/losses.png) | ![Trips waiting for approval](docs/screenshots/dispatch.png) |
| **Live map, whole country** | **Live map, street level** |
| ![Nigeria in 3D with depots, vehicles on highways and theft by state](docs/screenshots/map.png) | ![3D buildings around the Lagos depot](docs/screenshots/map-street.png) |
| **Following a vehicle** | **Sign in** |
| ![A vehicle and its route to Owerri](docs/screenshots/map-vehicle.png) | ![Sign-in page](docs/screenshots/sign-in.png) |

<img src="docs/screenshots/phone.png" alt="The dashboard on a phone" width="280">

## Run
Needs Node 22.13 or later.

```bash
npm install
npm run build
npm run start:local
```

Open http://localhost:3000. The first time, the terminal prints a setup code. Enter it to create the first administrator. Then add people under User management and send each one their password link.

While changing code, run `npm run dev:server` in one terminal and `npm run dev` in another.

## The demo
A copy for people to try: the same code with made-up data and no passwords. Visitors pick administrator, operations manager or dispatch officer.

| One load, from Lagos to Abuja | Choosing a role |
|---|---|
| ![A tanker passing a road sign that shows the distance to Ilorin and Abuja](docs/screenshots/landing-load.png) | ![A road sign with the three roles](docs/screenshots/landing-roles.png) |

The landing page is in `src/landing/`. The opening map uses the same OpenStreetMap highways as the app, thinned out to 20 KB, and the distances on the road signs are measured on them. All of its movement stops for people who ask their device for less motion, except what they scroll themselves. The map film is a recording of the app. If the map changes a lot, record it again.

**In the browser, for a website or portfolio.** `npm run build:demo` makes plain files in `dist-demo`. They run the server's own rules (`server/commands.ts`) inside the visitor's browser, so there is no server to wait for or pay for. Each visitor gets a private copy that starts fresh when the page is reloaded. To put it on [Vercel](https://vercel.com/new), import this repository. `vercel.json` holds the settings.

**On a server, shared by everyone.** This shows two people working together and keeps changes until the next morning.

```bash
npm run build
npm run demo
```

Open http://localhost:3001. To put it online, run this repository with `DEMO=1` and its own `DATA_FILE`.

- Accounts, settings, passwords and the sample data button are switched off. `server/demo.ts` lists what visitors may do.
- It starts fresh at 3 am, Lagos time. Until then visitors can see what others enter.
- The demo will not open a database it did not make, and the real app will not open a demo database.
- Each address may make 200 changes in 15 minutes, and the demo takes 3,000 a day. Behind a proxy, set `TRUST_PROXY=1`, or all visitors share one limit.

## Put it online
- It needs one server that is always on, with a disk that is kept. Vercel does not offer that for this design, so it only suits the browser demo.
- Start it with `npm start`. Set `DATA_FILE` (where the database is kept), `PORT`, `HOST=0.0.0.0` if the host requires it, and `TRUST_PROXY=1` if the host puts a proxy in front.
- It must be served over https. The sign-in cookie is refused otherwise.
- A backup is written once a day to a `backups` folder beside the database, and 14 are kept. Copy that folder somewhere else too.
- Locked out? Stop the server, run `node dist-server/main.js reset-link <email>` with the same `DATA_FILE`, and start it again.

## The map
- Vehicle positions are worked out from each trip's schedule and follow the highway. There is no GPS feed yet.
- Backgrounds come from free services that need no key: satellite from EOX (Sentinel-2, 2016 to 2017, about 10 metres a pixel), streets and buildings from OpenFreeMap, and heights from the Terrain Tiles on AWS. A browser with the map open asks them for the area on screen. Records are never sent. If they cannot be reached, highways, borders and records still show.
- Highways and borders are stored in `src/data/geo/` and come from OpenStreetMap. To allow another picture service, add it to `MAP` in `server/app.ts` and to `src/features/map/engine.ts`.
- If a proxy sits in front of the server, it must not hold back `/api/live`. If it does, updates still arrive every 15 seconds.

## Architecture
- `server/` holds the database, accounts and every rule about who may do what. `server/commands.ts` lists everything that can be changed.
- `src/domain/forms.ts` holds the form checks. The browser runs them for quick feedback and the server runs them again.
- `src/data/DataContext.tsx` keeps the browser's copy up to date, every 15 seconds and after each save.

## Brand
Logo files are in `public/brand/`. Colours are tokens in `src/index.css`; the typeface is Overpass, which includes the ₦ sign.
The mark is a tanker barrel seen from behind: the gap forms an L, made by the dipstick and the litre line it measures.

## Status
Working, with sample data. It cannot yet start empty or import a company's own records. Two-step sign-in and sending links by email are not built. [PROJECT_BLUEPRINT.md](PROJECT_BLUEPRINT.md), section 7, has the full history and what comes next.

Run the tests with `npm test`.

## Licence
[MIT](LICENSE). You may use, change and sell this code if you keep the copyright notice. It comes without a warranty. Built by [Zorbit Technology](https://www.zorbittechnology.com.ng).

It uses these packages, which keep their own licences:

| Package | Licence |
|---|---|
| [@fontsource/overpass](https://www.npmjs.com/package/@fontsource/overpass) | OFL-1.1 |
| [clsx](https://www.npmjs.com/package/clsx) | MIT |
| [maplibre-gl](https://www.npmjs.com/package/maplibre-gl) | BSD-3-Clause |
| [lucide-react](https://www.npmjs.com/package/lucide-react) | ISC |
| [react](https://www.npmjs.com/package/react) | MIT |
| [react-dom](https://www.npmjs.com/package/react-dom) | MIT |
| [react-router-dom](https://www.npmjs.com/package/react-router-dom) | MIT |
| [recharts](https://www.npmjs.com/package/recharts) | MIT |
| [zod](https://www.npmjs.com/package/zod) | MIT |

The map data in `src/data/geo/`, `src/landing/network.json` and `server/sampleRoutes.json` is © OpenStreetMap contributors under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/), not MIT.
