'use strict';

/**
 * Flight status app.
 *
 * Runs with zero dependencies. By default it serves MOCK flight data so you can
 * try it immediately. To use real live data, set an AeroDataBox API key:
 *
 *   FLIGHT_API_KEY=your_key_here node server.js
 *
 * Get a free key at https://aerodatabox.com (via RapidAPI).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const https = require('https');

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.FLIGHT_API_KEY || '';
const USE_MOCK = !API_KEY;

// ---------------------------------------------------------------------------
// Mock data (used when no API key is configured)
// ---------------------------------------------------------------------------

const MOCK_FLIGHTS = {
  AA100: {
    flight: 'AA100',
    airline: 'American Airlines',
    from: 'JFK (New York)',
    to: 'LHR (London)',
    scheduled: '18:30',
    estimated: '18:30',
    status: 'On Time',
  },
  DL215: {
    flight: 'DL215',
    airline: 'Delta Air Lines',
    from: 'ATL (Atlanta)',
    to: 'LAX (Los Angeles)',
    scheduled: '09:15',
    estimated: '09:58',
    status: 'Delayed',
  },
  UA88: {
    flight: 'UA88',
    airline: 'United Airlines',
    from: 'SFO (San Francisco)',
    to: 'NRT (Tokyo)',
    scheduled: '11:45',
    estimated: '11:45',
    status: 'On Time',
  },
  BA249: {
    flight: 'BA249',
    airline: 'British Airways',
    from: 'LHR (London)',
    to: 'GRU (São Paulo)',
    scheduled: '21:50',
    estimated: '—',
    status: 'Cancelled',
  },
};

function lookupMock(flightNumber) {
  const key = flightNumber.toUpperCase().replace(/\s+/g, '');
  const flight = MOCK_FLIGHTS[key];
  if (!flight) {
    return { found: false };
  }
  return { found: true, source: 'mock', ...flight };
}

// ---------------------------------------------------------------------------
// Real data via AeroDataBox (used when FLIGHT_API_KEY is set)
// ---------------------------------------------------------------------------

function fetchJson(options) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(body || 'null') });
        } catch (err) {
          reject(new Error('Invalid JSON from flight API: ' + err.message));
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(10000, () => req.destroy(new Error('Flight API request timed out')));
    req.end();
  });
}

function normalizeStatus(raw) {
  const s = (raw || '').toLowerCase();
  if (s.includes('cancel')) return 'Cancelled';
  if (s.includes('delay')) return 'Delayed';
  if (s.includes('expected') || s.includes('scheduled') || s.includes('on time')) return 'On Time';
  if (s.includes('arrived') || s.includes('landed')) return 'Landed';
  if (s.includes('departed') || s.includes('enroute') || s.includes('active')) return 'In Air';
  return raw || 'Unknown';
}

function timePart(iso) {
  if (!iso) return '—';
  // AeroDataBox returns "2024-01-01 18:30+01:00" style strings; take HH:MM.
  const m = String(iso).match(/(\d{2}:\d{2})/);
  return m ? m[1] : '—';
}

async function lookupReal(flightNumber) {
  const key = flightNumber.toUpperCase().replace(/\s+/g, '');
  const options = {
    hostname: 'aerodatabox.p.rapidapi.com',
    path: `/flights/number/${encodeURIComponent(key)}?withAircraftImage=false&withLocation=false`,
    method: 'GET',
    headers: {
      'X-RapidAPI-Key': API_KEY,
      'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com',
    },
  };

  const { status, data } = await fetchJson(options);
  if (status === 404 || !Array.isArray(data) || data.length === 0) {
    return { found: false };
  }
  if (status >= 400) {
    throw new Error(`Flight API error (HTTP ${status})`);
  }

  const f = data[0];
  const dep = f.departure || {};
  const arr = f.arrival || {};
  const status_raw = f.status || dep.status || '';

  return {
    found: true,
    source: 'live',
    flight: f.number || key,
    airline: (f.airline && f.airline.name) || 'Unknown airline',
    from: `${(dep.airport && dep.airport.iata) || '??'} (${(dep.airport && dep.airport.municipalityName) || 'Unknown'})`,
    to: `${(arr.airport && arr.airport.iata) || '??'} (${(arr.airport && arr.airport.municipalityName) || 'Unknown'})`,
    scheduled: timePart(dep.scheduledTime && (dep.scheduledTime.local || dep.scheduledTime.utc)),
    estimated: timePart(
      (dep.revisedTime && (dep.revisedTime.local || dep.revisedTime.utc)) ||
        (dep.predictedTime && (dep.predictedTime.local || dep.predictedTime.utc)) ||
        (dep.scheduledTime && (dep.scheduledTime.local || dep.scheduledTime.utc))
    ),
    status: normalizeStatus(status_raw),
  };
}

// ---------------------------------------------------------------------------
// HTTP server
// ---------------------------------------------------------------------------

function sendJson(res, statusCode, obj) {
  const payload = JSON.stringify(obj);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  // API: GET /api/flight?number=AA100
  if (url.pathname === '/api/flight') {
    const number = (url.searchParams.get('number') || '').trim();
    if (!number) {
      return sendJson(res, 400, { error: 'Please provide a flight number, e.g. AA100.' });
    }
    try {
      const result = USE_MOCK ? lookupMock(number) : await lookupReal(number);
      if (!result.found) {
        return sendJson(res, 404, {
          found: false,
          message: USE_MOCK
            ? `No demo flight named "${number}". Try AA100, DL215, UA88 or BA249.`
            : `No flight found for "${number}".`,
        });
      }
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 502, { error: err.message });
    }
  }

  // Static: index.html
  if (url.pathname === '/' || url.pathname === '/index.html') {
    const file = path.join(__dirname, 'index.html');
    return fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(500);
        return res.end('Could not load index.html');
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`Flight status app running at http://localhost:${PORT}`);
  console.log(USE_MOCK
    ? 'Mode: DEMO (mock data). Set FLIGHT_API_KEY to use live flight data.'
    : 'Mode: LIVE (AeroDataBox).');
});
