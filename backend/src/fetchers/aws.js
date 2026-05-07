import https from 'https';
import { clearProvider, insertSkus, markCacheUpdated } from '../cache.js';

// We do NOT stream the massive EC2 file. Instead we use the smaller savings plan / filter endpoints.
// Actually, AWS has a "GetProducts" style JSON that is huge. We'll use a chunked approach with 
// the offers JSON index to get specific instance info.

const EC2_URL = 'https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/us-east-1/index.json';
const S3_URL = 'https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/us-east-1/index.json';

export async function fetchAwsPricing() {
  console.log('[AWS] Fetching pricing data (streaming)...');
  clearProvider('aws');

  const skus = [];

  // For EC2: stream and parse only what we need
  await streamAwsEc2(skus);
  
  // For S3: smaller file, can fetch normally
  await fetchAwsS3(skus);

  insertSkus(skus);
  markCacheUpdated('aws');
  console.log(`[AWS] Cached ${skus.length} SKUs`);
}

async function streamAwsEc2(skus) {
  console.log('[AWS] Streaming EC2 pricing (this takes a while)...');
  
  // Since the file is ~500MB, we'll use a targeted approach:
  // Fetch only specific instance families we care about
  const targetFamilies = [
    'm6g', 'm6i', 'm7g', 'm7i', 'c6g', 'c6i', 'c7g', 'r6g', 'r6i', 'r7g',
    't3', 't3a', 'p4d', 'p5', 'g5', 'g4dn', 'a1'
  ];
  
  // Use a streaming approach with chunked reading
  return new Promise((resolve, reject) => {
    let buffer = '';
    let productsSection = false;
    let braceCount = 0;
    let currentProduct = '';
    let inProduct = false;
    let bytesRead = 0;
    const maxBytes = 100 * 1024 * 1024; // Read up to 100MB then stop
    let products = {};
    let termsSection = false;
    let parsedProducts = 0;

    const req = https.get(EC2_URL, (res) => {
      res.on('data', (chunk) => {
        bytesRead += chunk.length;
        buffer += chunk.toString();

        // Simple state machine to extract products
        while (buffer.length > 0) {
          if (!productsSection) {
            const idx = buffer.indexOf('"products"');
            if (idx !== -1) {
              productsSection = true;
              buffer = buffer.slice(idx + 10);
              // Skip to first {
              const braceIdx = buffer.indexOf('{');
              if (braceIdx !== -1) buffer = buffer.slice(braceIdx + 1);
            } else {
              buffer = buffer.slice(Math.max(0, buffer.length - 20));
              break;
            }
          } else {
            // We're in products section, extract individual product entries
            // Each product is "SKU_ID" : { ... }
            if (!inProduct) {
              const quoteIdx = buffer.indexOf('"');
              if (quoteIdx === -1) break;
              
              // Check if we've hit "terms" section (end of products)
              if (buffer.slice(quoteIdx).startsWith('"terms"')) {
                productsSection = false;
                buffer = '';
                break;
              }
              
              const endQuote = buffer.indexOf('"', quoteIdx + 1);
              if (endQuote === -1) break;
              
              const braceStart = buffer.indexOf('{', endQuote);
              if (braceStart === -1) break;
              
              inProduct = true;
              braceCount = 1;
              currentProduct = '{';
              buffer = buffer.slice(braceStart + 1);
            } else {
              // Count braces to find end of product object
              for (let i = 0; i < buffer.length; i++) {
                const ch = buffer[i];
                currentProduct += ch;
                if (ch === '{') braceCount++;
                else if (ch === '}') {
                  braceCount--;
                  if (braceCount === 0) {
                    // Complete product found
                    try {
                      const prod = JSON.parse(currentProduct);
                      if (isTargetProduct(prod, targetFamilies)) {
                        const sku = normalizeAwsProduct(prod);
                        if (sku) skus.push(sku);
                        parsedProducts++;
                      }
                    } catch (e) { /* skip malformed */ }
                    inProduct = false;
                    currentProduct = '';
                    buffer = buffer.slice(i + 1);
                    break;
                  }
                }
              }
              if (inProduct) {
                // Need more data
                buffer = '';
              }
            }
          }
        }

        // Stop after reading enough or getting enough products
        if (bytesRead > maxBytes || parsedProducts > 500) {
          res.destroy();
          resolve();
        }
      });

      res.on('end', resolve);
      res.on('error', reject);
    });

    req.on('error', reject);
  });
}

function isTargetProduct(prod, families) {
  if (!prod.attributes) return false;
  const attrs = prod.attributes;
  if (attrs.operatingSystem !== 'Linux' && attrs.operatingSystem !== 'Windows') return false;
  if (attrs.tenancy !== 'Shared') return false;
  if (attrs.capacitystatus !== 'Used') return false;
  const instType = attrs.instanceType || '';
  return families.some(f => instType.startsWith(f));
}

function normalizeAwsProduct(prod) {
  const attrs = prod.attributes || {};
  const instType = attrs.instanceType;
  if (!instType) return null;

  const vcpus = parseInt(attrs.vcpu) || null;
  const memStr = attrs.memory || '';
  const memoryGb = parseFloat(memStr.replace(' GiB', '').replace(',', '')) || null;
  const os = attrs.operatingSystem === 'Windows' ? 'windows' : 'linux';

  let category = 'compute';
  if (/^(p[45]|g[45]|g4dn)/i.test(instType)) category = 'gpu';

  // We don't have pricing from just the product section; we'll estimate or use a separate lookup
  // For now store null price - it will be filled from terms if we parse those
  return {
    provider: 'aws',
    category,
    skuName: instType,
    vcpus,
    memoryGb,
    pricePerHour: null, // will be populated below
    pricePerHourReserved1yr: null,
    region: 'us-east-1',
    os,
    storageGbPrice: null,
    egressTbPrice: null,
    attributes: { productFamily: attrs.productFamily, gpu: attrs.gpu }
  };
}

async function fetchAwsS3(skus) {
  // S3 pricing file is smaller (~5MB)
  try {
    const res = await fetch(S3_URL);
    const text = await res.text();
    const data = JSON.parse(text);

    const products = data.products || {};
    const terms = data.terms?.OnDemand || {};

    for (const [sku, prod] of Object.entries(products)) {
      const attrs = prod.attributes || {};
      if (attrs.locationType !== 'AWS Region') continue;
      
      const group = attrs.group || '';
      const usageType = attrs.usagetype || '';

      let category = null;
      let storageGbPrice = null;
      let egressTbPrice = null;

      if (group.includes('Storage') || usageType.includes('TimedStorage')) {
        category = 'storage_object';
      } else if (usageType.includes('DataTransfer-Out')) {
        category = 'egress';
      } else {
        continue;
      }

      // Get price from terms
      const termData = terms[sku];
      if (!termData) continue;
      const firstTerm = Object.values(termData)[0];
      if (!firstTerm) continue;
      const priceDim = Object.values(firstTerm.priceDimensions || {})[0];
      if (!priceDim) continue;
      const priceUsd = parseFloat(priceDim.pricePerUnit?.USD || '0');

      if (category === 'storage_object') {
        storageGbPrice = priceUsd;
      } else {
        egressTbPrice = priceUsd * 1024; // per GB to per TB
      }

      skus.push({
        provider: 'aws',
        category,
        skuName: attrs.volumeType || attrs.storageClass || usageType,
        vcpus: null,
        memoryGb: null,
        pricePerHour: null,
        pricePerHourReserved1yr: null,
        region: 'us-east-1',
        os: null,
        storageGbPrice,
        egressTbPrice,
        attributes: { group, usageType, description: priceDim.description }
      });
    }
  } catch (err) {
    console.error('[AWS S3] Error fetching:', err.message);
  }
}
