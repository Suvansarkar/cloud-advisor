import fetch from 'node-fetch';
import { clearProvider, insertSkus, markCacheUpdated } from '../cache.js';

const GCP_KEY = process.env.GCP_API_KEY || 'AIzaSyAXJLV8U0LcJYTa1m0hxlk3SDl63nOCtVs';
const COMPUTE_SERVICE_ID = '6F81-5844-456A';
const STORAGE_SERVICE_ID = '95FF-2EF5-5EA1';

export async function fetchGcpPricing() {
  console.log('[GCP] Fetching pricing data...');
  clearProvider('gcp');

  const skus = [];

  await fetchGcpService(COMPUTE_SERVICE_ID, 'compute', skus);
  await fetchGcpService(STORAGE_SERVICE_ID, 'storage', skus);

  insertSkus(skus);
  markCacheUpdated('gcp');
  console.log(`[GCP] Cached ${skus.length} SKUs`);
}

async function fetchGcpService(serviceId, rawCategory, skus) {
  let url = `https://cloudbilling.googleapis.com/v1/services/${serviceId}/skus?key=${GCP_KEY}&pageSize=200`;
  let pages = 0;
  const maxPages = 15;

  while (url && pages < maxPages) {
    const res = await fetch(url);
    if (!res.ok) {
      console.error(`[GCP] Error: ${res.status} ${await res.text()}`);
      return;
    }
    const data = await res.json();

    for (const sku of (data.skus || [])) {
      const normalized = normalizeGcpSku(sku, rawCategory);
      if (normalized) skus.push(normalized);
    }

    const nextToken = data.nextPageToken;
    url = nextToken 
      ? `https://cloudbilling.googleapis.com/v1/services/${serviceId}/skus?key=${GCP_KEY}&pageSize=200&pageToken=${nextToken}`
      : null;
    pages++;
  }
}

function normalizeGcpSku(sku, rawCategory) {
  const desc = (sku.description || '').toLowerCase();
  const regions = sku.serviceRegions || [];
  const region = regions.includes('us-east1') ? 'us-east1' : (regions[0] || 'global');

  // Only include us regions for manageable data
  if (!regions.some(r => r.startsWith('us-'))) return null;

  const pricing = sku.pricingInfo?.[0]?.pricingExpression;
  if (!pricing) return null;

  const tieredRates = pricing.tieredRates || [];
  if (tieredRates.length === 0) return null;
  
  // Use first non-zero rate (skip free tier)
  const rate = tieredRates.length > 1 ? tieredRates[1] : tieredRates[0];
  const nanos = rate.unitPrice?.nanos || 0;
  const units = parseInt(rate.unitPrice?.units || '0');
  const priceUsd = units + nanos / 1_000_000_000;

  if (priceUsd === 0) return null;

  const usageUnit = pricing.usageUnit || '';

  if (rawCategory === 'compute') {
    return normalizeGcpCompute(sku, desc, priceUsd, usageUnit, region);
  } else {
    return normalizeGcpStorage(sku, desc, priceUsd, usageUnit, region);
  }
}

function normalizeGcpCompute(sku, desc, priceUsd, usageUnit, region) {
  // Filter to predefined instance types
  const category = sku.category?.resourceGroup || '';

  if (desc.includes('network') || desc.includes('egress') || desc.includes('data transfer')) {
    if (desc.includes('egress') || desc.includes('data transfer')) {
      return {
        provider: 'gcp', category: 'egress', skuName: sku.description,
        vcpus: null, memoryGb: null, pricePerHour: null, pricePerHourReserved1yr: null,
        region, os: null, storageGbPrice: null, egressTbPrice: priceUsd * 1024,
        attributes: { description: sku.description }
      };
    }
    return null;
  }

  // Compute instances - cores and RAM
  if (category === 'N2' || category === 'N2D' || category === 'E2' || category === 'C2' || 
      category === 'N1Standard' || category === 'CPU') {
    // Per-hour pricing for vCPUs or RAM
    if (desc.includes('core') || desc.includes('cpu') || desc.includes('vcpu')) {
      return {
        provider: 'gcp', category: 'compute',
        skuName: `${category}-cpu`,
        vcpus: 1, memoryGb: null, pricePerHour: priceUsd, pricePerHourReserved1yr: null,
        region, os: 'linux', storageGbPrice: null, egressTbPrice: null,
        attributes: { description: sku.description, resourceGroup: category, type: 'cpu' }
      };
    }
    if (desc.includes('ram') || desc.includes('memory')) {
      return {
        provider: 'gcp', category: 'compute',
        skuName: `${category}-ram`,
        vcpus: null, memoryGb: 1, pricePerHour: priceUsd, pricePerHourReserved1yr: null,
        region, os: 'linux', storageGbPrice: null, egressTbPrice: null,
        attributes: { description: sku.description, resourceGroup: category, type: 'ram' }
      };
    }
  }

  // GPU instances
  if (desc.includes('gpu') || desc.includes('nvidia') || desc.includes('a100') || desc.includes('h100') || desc.includes('t4')) {
    return {
      provider: 'gcp', category: 'gpu',
      skuName: sku.description,
      vcpus: null, memoryGb: null, pricePerHour: priceUsd, pricePerHourReserved1yr: null,
      region, os: 'linux', storageGbPrice: null, egressTbPrice: null,
      attributes: { description: sku.description }
    };
  }

  return null;
}

function normalizeGcpStorage(sku, desc, priceUsd, usageUnit, region) {
  if (desc.includes('download') || desc.includes('egress')) {
    return {
      provider: 'gcp', category: 'egress', skuName: sku.description,
      vcpus: null, memoryGb: null, pricePerHour: null, pricePerHourReserved1yr: null,
      region, os: null, storageGbPrice: null, egressTbPrice: priceUsd * 1024,
      attributes: { description: sku.description }
    };
  }

  if (desc.includes('storage') || desc.includes('data stored') || desc.includes('capacity')) {
    const category = desc.includes('nearline') || desc.includes('coldline') || desc.includes('archive')
      ? 'storage_object' : 'storage_object';
    return {
      provider: 'gcp', category, skuName: sku.description,
      vcpus: null, memoryGb: null, pricePerHour: null, pricePerHourReserved1yr: null,
      region, os: null, storageGbPrice: priceUsd, egressTbPrice: null,
      attributes: { description: sku.description }
    };
  }

  return null;
}
