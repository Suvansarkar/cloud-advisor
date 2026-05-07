import fetch from 'node-fetch';
import { clearProvider, insertSkus, markCacheUpdated } from '../cache.js';

const AZURE_BASE = 'https://prices.azure.com/api/retail/prices';

export async function fetchAzurePricing() {
  console.log('[Azure] Fetching pricing data...');
  clearProvider('azure');

  const skus = [];

  // Fetch VMs
  await fetchAzureCategory(
    `serviceName eq 'Virtual Machines' and armRegionName eq 'eastus' and priceType eq 'Consumption'`,
    skus,
    'compute'
  );

  // Fetch Storage
  await fetchAzureCategory(
    `serviceName eq 'Storage' and armRegionName eq 'eastus' and priceType eq 'Consumption'`,
    skus,
    'storage'
  );

  // Fetch Bandwidth (egress)
  await fetchAzureCategory(
    `serviceName eq 'Bandwidth' and armRegionName eq '' and priceType eq 'Consumption'`,
    skus,
    'egress'
  );

  insertSkus(skus);
  markCacheUpdated('azure');
  console.log(`[Azure] Cached ${skus.length} SKUs`);
}

async function fetchAzureCategory(filter, skus, rawCategory) {
  let url = `${AZURE_BASE}?api-version=2023-01-01-preview&$filter=${encodeURIComponent(filter)}&$top=100`;
  let pages = 0;
  const maxPages = 10;

  while (url && pages < maxPages) {
    const res = await fetch(url);
    const data = await res.json();
    
    for (const item of (data.Items || [])) {
      const sku = normalizeAzureItem(item, rawCategory);
      if (sku) skus.push(sku);
    }
    
    url = data.NextPageLink || null;
    pages++;
  }
}

function normalizeAzureItem(item, rawCategory) {
  const name = item.armSkuName || item.meterName || '';
  const product = item.productName || '';
  
  let category = rawCategory;
  let vcpus = null, memoryGb = null, pricePerHour = null, storageGbPrice = null, egressTbPrice = null;
  let os = 'linux';

  if (rawCategory === 'compute') {
    if (product.toLowerCase().includes('windows')) os = 'windows';
    pricePerHour = item.retailPrice;
    // Extract vCPU/mem from name patterns
    const specs = extractAzureVmSpecs(name);
    vcpus = specs.vcpus;
    memoryGb = specs.memoryGb;
    
    // Classify GPU instances
    if (/^Standard_N/i.test(name)) category = 'gpu';
  } else if (rawCategory === 'storage') {
    const meter = (item.meterName || '').toLowerCase();
    if (meter.includes('lrs') || meter.includes('data stored') || meter.includes('capacity')) {
      storageGbPrice = item.retailPrice; // per GB/month
      category = meter.includes('blob') || meter.includes('object') ? 'storage_object' : 'storage_block';
    } else {
      return null;
    }
  } else if (rawCategory === 'egress') {
    if ((item.meterName || '').toLowerCase().includes('data transfer out')) {
      egressTbPrice = item.retailPrice * 1024; // price is per GB, convert to per TB
      category = 'egress';
    } else {
      return null;
    }
  }

  return {
    provider: 'azure',
    category,
    skuName: name,
    vcpus,
    memoryGb,
    pricePerHour,
    pricePerHourReserved1yr: null,
    region: item.armRegionName || 'global',
    os,
    storageGbPrice,
    egressTbPrice,
    attributes: { productName: product, meterName: item.meterName, unit: item.unitOfMeasure }
  };
}

function extractAzureVmSpecs(skuName) {
  // Azure VM naming: Standard_D8s_v3 => 8 vCPUs
  const match = skuName.match(/(\d+)/);
  const vcpus = match ? parseInt(match[1]) : null;
  // Rough memory estimation based on family
  let ratio = 4; // default GB per vCPU
  if (/[Ee]/i.test(skuName)) ratio = 8; // memory optimized
  if (/[Ff]/i.test(skuName)) ratio = 2; // compute optimized
  return { vcpus, memoryGb: vcpus ? vcpus * ratio : null };
}
