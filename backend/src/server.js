import express from 'express';
import cors from 'cors';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { isCacheValid, invalidateCache } from './cache.js';
import { fetchAzurePricing } from './fetchers/azure.js';
import { fetchAwsPricing } from './fetchers/aws.js';
import { fetchGcpPricing } from './fetchers/gcp.js';
import { recommend } from './recommender.js';

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;

// Initialize pricing cache
async function initCache() {
  const fetches = [];
  if (!isCacheValid('azure')) fetches.push(fetchAzurePricing().catch(e => console.error('[Azure]', e.message)));
  if (!isCacheValid('gcp')) fetches.push(fetchGcpPricing().catch(e => console.error('[GCP]', e.message)));
  if (!isCacheValid('aws')) fetches.push(fetchAwsPricing().catch(e => console.error('[AWS]', e.message)));
  
  if (fetches.length > 0) {
    console.log('Initializing pricing cache...');
    await Promise.allSettled(fetches);
    console.log('Cache initialization complete.');
  } else {
    console.log('Pricing cache is valid, skipping fetch.');
  }
}

// Routes
app.post('/api/recommend', (req, res) => {
  try {
    const result = recommend(req.body);
    result.requirements = req.body;
    res.json(result);
  } catch (err) {
    console.error('Recommendation error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/refresh-prices', async (req, res) => {
  try {
    invalidateCache();
    await Promise.allSettled([
      fetchAzurePricing(),
      fetchGcpPricing(),
      fetchAwsPricing()
    ]);
    res.json({ success: true, message: 'Pricing data refreshed' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve frontend static files in production
const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', 'public');
app.use(express.static(publicDir));
app.get('*', (req, res) => {
  res.sendFile(join(publicDir, 'index.html'));
});

app.listen(PORT, async () => {
  console.log(`Cloud Advisor API running on port ${PORT}`);
  await initCache();
});
