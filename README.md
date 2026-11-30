# ✈️ Is my flight on time?

A simple web app that tells you whether a flight is on time, delayed, or cancelled.

![status: demo-ready](https://img.shields.io/badge/status-demo--ready-brightgreen)

## Features

- Clean single-page UI with a color-coded status badge (green / amber / red)
- Shows airline, route, and scheduled vs. estimated departure times
- **Zero dependencies** — pure Node.js, no `npm install` needed
- Runs in **demo mode** out of the box (mock data), or **live mode** with an API key

## Run it

```bash
node server.js
```

Then open <http://localhost:3000>, enter a flight number (or click an example), and check its status.

## Demo vs. live data

By default the app runs in **demo mode** with four built-in flights so it works with no setup:

| Flight | Status    |
|--------|-----------|
| AA100  | On Time   |
| DL215  | Delayed   |
| UA88   | On Time   |
| BA249  | Cancelled |

To check **real flights**, get a free [AeroDataBox](https://aerodatabox.com) API key (via RapidAPI) and start the app with it:

```bash
FLIGHT_API_KEY=your_key_here node server.js
```

With the key set, the same UI queries live flight data — no code change needed.

## Project structure

| File         | Purpose                                            |
|--------------|----------------------------------------------------|
| `server.js`  | Zero-dependency Node HTTP server + flight API      |
| `index.html` | Single-page front-end UI                           |

## API

```
GET /api/flight?number=AA100
```

Returns JSON with `flight`, `airline`, `from`, `to`, `scheduled`, `estimated`, and `status`.
