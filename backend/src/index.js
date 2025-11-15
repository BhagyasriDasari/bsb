// src/index.js
const express = require("express");
const axios = require("axios");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

const GHIBLI_BASES = [
  "https://ghibliapi.vercel.app/films",        // primary
  "https://ghibliapi.herokuapp.com/films"      // fallback
];

let cache = { data: null, expires: 0 };

function now() { return Date.now(); }

process.on('unhandledRejection', (reason, p) => {
  console.error('UNHANDLED REJECTION at:', p, 'reason:', reason && reason.stack ? reason.stack : reason);
});
process.on('uncaughtException', (err) => {
  console.error('UNCAUGHT EXCEPTION:', err && err.stack ? err.stack : err);
});

async function fetchAllFilms() {
  // return from cache if fresh (TTL 60s)
  if (cache.data && cache.expires > now()) {
    console.log('fetchAllFilms: returning data from cache');
    return cache.data;
  }

  for (let i = 0; i < GHIBLI_BASES.length; i++) {
    const url = GHIBLI_BASES[i];
    console.log(`fetchAllFilms: attempting request to ${url} (attempt ${i+1}/${GHIBLI_BASES.length})`);
    try {
      const res = await axios.get(url, { timeout: 15000 });
      if (!Array.isArray(res.data)) {
        throw new Error(`Unexpected response shape from ${url}`);
      }
      cache = { data: res.data, expires: now() + 60_000 }; // cache 60s
      console.log(`fetchAllFilms: success from ${url} (cached for 60s)`);
      return res.data;
    } catch (err) {
      console.error(`fetchAllFilms: request to ${url} failed.`);
      console.error('  message:', err.message);
      if (err.code) console.error('  code:', err.code);
      if (err.response) {
        console.error('  status:', err.response.status);
        try {
          const snippet = JSON.stringify(err.response.data).slice(0, 800);
          console.error('  response snippet:', snippet);
        } catch(e) {}
      }
      if (i < GHIBLI_BASES.length - 1) {
        console.error('  trying next fallback URL...');
      } else {
        console.error('  no more fallbacks; throwing error up');
        throw err;
      }
    }
  }
  throw new Error('fetchAllFilms: unreachable');
}

app.get('/', (req, res) => res.send('Ghibli backend is running'));

function addScore(f) { return { ...f, rt_score_num: Number(f.rt_score || 0) }; }

app.get('/api/movies/popular', async (req, res) => {
  console.log('/api/movies/popular called');
  try {
    const films = await fetchAllFilms();
    const sorted = films.map(addScore).sort((a,b)=>b.rt_score_num - a.rt_score_num).slice(0,10);
    res.json({ page: 1, results: sorted, total_results: sorted.length });
  } catch (err) {
    console.error('/api/movies/popular -> Failed to fetch popular:', err.message || err);
    const diag = err.code || (err.response && err.response.status) || undefined;
    res.status(500).json({ error: "Failed to fetch popular movies", details: diag });
  }
});

app.get('/api/movies/top_rated', async (req, res) => {
  console.log('/api/movies/top_rated called');
  try {
    const films = await fetchAllFilms();
    const sorted = films.map(addScore).sort((a,b)=>b.rt_score_num - a.rt_score_num).slice(0,20);
    res.json({ page: 1, results: sorted, total_results: sorted.length });
  } catch (err) {
    console.error('/api/movies/top_rated ->', err.message || err);
    res.status(500).json({ error: "Failed to fetch top rated", details: err.code || (err.response && err.response.status) });
  }
});

function pickRandom(arr, n=6) {
  const copy = arr.slice();
  for (let i = copy.length-1; i>0; i--) {
    const j = Math.floor(Math.random() * (i+1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

app.get('/api/movies/now_playing', async (req, res) => {
  console.log('/api/movies/now_playing called');
  try {
    const films = await fetchAllFilms();
    const shuffled = pickRandom(films, 6);
    res.json({ page: 1, results: shuffled, total_results: shuffled.length });
  } catch (err) {
    console.error('/api/movies/now_playing ->', err.message || err);
    res.status(500).json({ error: "Failed to fetch now playing", details: err.code || (err.response && err.response.status) });
  }
});

app.get('/api/movies/:id', async (req, res) => {
  console.log('/api/movies/:id called for', req.params.id);
  try {
    const r = await axios.get(`${GHIBLI_BASES[0]}/${req.params.id}`, { timeout: 10000 });
    res.json(r.data);
  } catch (err) {
    console.error('/api/movies/:id ->', err.message || err);
    if (err.response && err.response.status === 404) return res.status(404).json({ error: "Movie not found" });
    res.status(500).json({ error: "Failed to fetch movie", details: err.code || (err.response && err.response.status) });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Ghibli backend running on port ${PORT}`));
