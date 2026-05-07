import Database from 'better-sqlite3';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, '..', 'pricing.db');
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

let db;

export function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.exec(`
      CREATE TABLE IF NOT EXISTS skus (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider TEXT NOT NULL,
        category TEXT NOT NULL,
        skuName TEXT,
        vcpus REAL,
        memoryGb REAL,
        pricePerHour REAL,
        pricePerHourReserved1yr REAL,
        region TEXT,
        os TEXT,
        storageGbPrice REAL,
        egressTbPrice REAL,
        attributes TEXT,
        updatedAt INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_provider_category ON skus(provider, category);
      CREATE INDEX IF NOT EXISTS idx_skuName ON skus(skuName);
      
      CREATE TABLE IF NOT EXISTS cache_meta (
        provider TEXT PRIMARY KEY,
        lastFetchedAt INTEGER NOT NULL
      );
    `);
  }
  return db;
}

export function isCacheValid(provider) {
  const d = getDb();
  const row = d.prepare('SELECT lastFetchedAt FROM cache_meta WHERE provider = ?').get(provider);
  if (!row) return false;
  return (Date.now() - row.lastFetchedAt) < CACHE_TTL_MS;
}

export function markCacheUpdated(provider) {
  const d = getDb();
  d.prepare('INSERT OR REPLACE INTO cache_meta (provider, lastFetchedAt) VALUES (?, ?)').run(provider, Date.now());
}

export function clearProvider(provider) {
  const d = getDb();
  d.prepare('DELETE FROM skus WHERE provider = ?').run(provider);
}

export function insertSkus(skus) {
  const d = getDb();
  const stmt = d.prepare(`
    INSERT INTO skus (provider, category, skuName, vcpus, memoryGb, pricePerHour, pricePerHourReserved1yr, region, os, storageGbPrice, egressTbPrice, attributes, updatedAt)
    VALUES (@provider, @category, @skuName, @vcpus, @memoryGb, @pricePerHour, @pricePerHourReserved1yr, @region, @os, @storageGbPrice, @egressTbPrice, @attributes, @updatedAt)
  `);
  const tx = d.transaction((rows) => {
    for (const r of rows) {
      stmt.run({
        ...r,
        attributes: r.attributes ? JSON.stringify(r.attributes) : null,
        updatedAt: Date.now()
      });
    }
  });
  tx(skus);
}

export function querySkus(filters) {
  const d = getDb();
  let where = [];
  let params = {};
  if (filters.provider) { where.push('provider = @provider'); params.provider = filters.provider; }
  if (filters.category) { where.push('category = @category'); params.category = filters.category; }
  if (filters.os) { where.push('os = @os'); params.os = filters.os; }
  if (filters.region) { where.push('region = @region'); params.region = filters.region; }
  if (filters.minVcpus) { where.push('vcpus >= @minVcpus'); params.minVcpus = filters.minVcpus; }
  if (filters.maxVcpus) { where.push('vcpus <= @maxVcpus'); params.maxVcpus = filters.maxVcpus; }
  if (filters.minMemory) { where.push('memoryGb >= @minMemory'); params.minMemory = filters.minMemory; }

  const sql = `SELECT * FROM skus ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY pricePerHour ASC LIMIT 500`;
  return d.prepare(sql).all(params);
}

export function invalidateCache() {
  const d = getDb();
  d.prepare('DELETE FROM cache_meta').run();
}
