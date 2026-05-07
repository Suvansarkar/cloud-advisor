import { querySkus } from './cache.js';

/**
 * Recommendation engine that finds the best cloud provider for given requirements.
 */
export function recommend(requirements) {
  const {
    vcpus = 4,
    ramGb = 16,
    instanceCount = 1,
    cpuType = 'general',
    os = 'linux',
    pricingModel = 'ondemand',
    blockStorageGb = 0,
    storageType = 'ssd',
    objectStorageTb = 0,
    objectTier = 'standard',
    egressTbPerMonth = 0,
    gpu = null,
    priorities = ['cost']
  } = requirements;

  const providers = ['aws', 'gcp', 'azure'];
  const results = {};

  for (const provider of providers) {
    results[provider] = {
      provider,
      compute: findBestCompute(provider, vcpus, ramGb, os, cpuType, gpu),
      storage: findBestStorage(provider, blockStorageGb, storageType),
      objectStorage: findBestObjectStorage(provider, objectStorageTb, objectTier),
      egress: findBestEgress(provider, egressTbPerMonth),
      gpu: gpu ? findBestGpu(provider, gpu) : null,
    };

    // Calculate total monthly cost
    const r = results[provider];
    const computeCost = r.compute.pricePerHour 
      ? r.compute.pricePerHour * 730 * instanceCount 
      : 0;
    const storageCost = r.storage.pricePerMonth || 0;
    const objectCost = r.objectStorage.pricePerMonth || 0;
    const egressCost = r.egress.pricePerMonth || 0;
    const gpuCost = r.gpu ? (r.gpu.pricePerHour * (gpu?.hoursPerMonth || 0) * (gpu?.count || 1)) : 0;

    r.totalMonthlyCost = computeCost + storageCost + objectCost + egressCost + gpuCost;
    r.breakdown = { compute: computeCost, storage: storageCost, objectStorage: objectCost, egress: egressCost, gpu: gpuCost };
  }

  // Score and rank
  const ranked = scoreAndRank(results, priorities);
  return ranked;
}

function findBestCompute(provider, vcpus, ramGb, os, cpuType, gpu) {
  const skus = querySkus({
    provider,
    category: 'compute',
    os,
    minVcpus: Math.max(1, vcpus - 2),
    maxVcpus: vcpus * 2,
  });

  // Filter by cpuType patterns
  let filtered = skus;
  if (cpuType === 'compute') {
    filtered = skus.filter(s => /[cC]/.test(s.skuName.charAt(0)) || s.skuName.includes('cpu'));
  } else if (cpuType === 'memory') {
    filtered = skus.filter(s => /[rRmM]/.test(s.skuName.charAt(0)) || s.skuName.includes('ram'));
  } else if (cpuType === 'arm') {
    filtered = skus.filter(s => /g\d/.test(s.skuName) || s.skuName.includes('arm') || s.skuName.includes('Ampere'));
  }

  if (filtered.length === 0) filtered = skus;
  
  // Find closest match by vCPU count
  filtered.sort((a, b) => {
    const diffA = Math.abs((a.vcpus || 0) - vcpus) + Math.abs((a.memoryGb || 0) - ramGb) * 0.1;
    const diffB = Math.abs((b.vcpus || 0) - vcpus) + Math.abs((b.memoryGb || 0) - ramGb) * 0.1;
    return diffA - diffB;
  });

  const best = filtered[0];
  return {
    skuName: best?.skuName || 'N/A',
    vcpus: best?.vcpus || vcpus,
    memoryGb: best?.memoryGb || ramGb,
    pricePerHour: best?.pricePerHour || estimateComputePrice(provider, vcpus),
    source: best ? 'cached' : 'estimated'
  };
}

function findBestStorage(provider, gb, type) {
  if (gb === 0) return { skuName: 'N/A', pricePerMonth: 0 };
  
  const skus = querySkus({ provider, category: 'storage_block' });
  // Fallback to object storage SKUs if no block storage found
  const allStorage = skus.length > 0 ? skus : querySkus({ provider, category: 'storage_object' });

  const best = allStorage.find(s => s.storageGbPrice && s.storageGbPrice > 0) || allStorage[0];
  const price = best?.storageGbPrice || estimateStoragePrice(provider, type);
  
  return {
    skuName: best?.skuName || `${provider}-block-storage`,
    pricePerMonth: price * gb,
    pricePerGb: price
  };
}

function findBestObjectStorage(provider, tb, tier) {
  if (tb === 0) return { skuName: 'N/A', pricePerMonth: 0 };

  const skus = querySkus({ provider, category: 'storage_object' });
  const gb = tb * 1024;

  // Filter by tier name
  let filtered = skus;
  if (tier === 'infrequent') {
    filtered = skus.filter(s => {
      const name = (s.skuName || '').toLowerCase();
      return name.includes('infrequent') || name.includes('nearline') || name.includes('cool');
    });
  } else if (tier === 'archive') {
    filtered = skus.filter(s => {
      const name = (s.skuName || '').toLowerCase();
      return name.includes('archive') || name.includes('glacier') || name.includes('coldline');
    });
  }
  if (filtered.length === 0) filtered = skus;

  const best = filtered.find(s => s.storageGbPrice > 0) || filtered[0];
  const price = best?.storageGbPrice || estimateObjectPrice(provider, tier);

  return {
    skuName: best?.skuName || `${provider}-object-storage`,
    pricePerMonth: price * gb,
    pricePerGb: price
  };
}

function findBestEgress(provider, tbPerMonth) {
  if (tbPerMonth === 0) return { skuName: 'N/A', pricePerMonth: 0 };

  const skus = querySkus({ provider, category: 'egress' });
  const best = skus.find(s => s.egressTbPrice > 0) || skus[0];
  const price = best?.egressTbPrice || estimateEgressPrice(provider);

  return {
    skuName: best?.skuName || `${provider}-egress`,
    pricePerMonth: price * tbPerMonth,
    pricePerTb: price
  };
}

function findBestGpu(provider, gpuReq) {
  const skus = querySkus({ provider, category: 'gpu' });
  
  // Filter by training vs inference
  let filtered = skus;
  if (gpuReq.type === 'training') {
    filtered = skus.filter(s => {
      const name = (s.skuName || '').toLowerCase();
      return name.includes('a100') || name.includes('h100') || name.includes('p4') || name.includes('p5');
    });
  } else {
    filtered = skus.filter(s => {
      const name = (s.skuName || '').toLowerCase();
      return name.includes('t4') || name.includes('l4') || name.includes('g4') || name.includes('g5');
    });
  }
  if (filtered.length === 0) filtered = skus;

  const best = filtered.find(s => s.pricePerHour > 0) || filtered[0];
  
  return {
    skuName: best?.skuName || `${provider}-gpu`,
    pricePerHour: best?.pricePerHour || estimateGpuPrice(provider, gpuReq.type),
  };
}

// Fallback estimation when cached data unavailable
function estimateComputePrice(provider, vcpus) {
  const rates = { aws: 0.048, gcp: 0.045, azure: 0.05 }; // per vCPU/hr approx
  return (rates[provider] || 0.05) * vcpus;
}
function estimateStoragePrice(provider, type) {
  if (type === 'ssd') return { aws: 0.10, gcp: 0.085, azure: 0.095 }[provider] || 0.10;
  return { aws: 0.045, gcp: 0.04, azure: 0.043 }[provider] || 0.045;
}
function estimateObjectPrice(provider, tier) {
  if (tier === 'standard') return { aws: 0.023, gcp: 0.020, azure: 0.018 }[provider] || 0.023;
  if (tier === 'infrequent') return { aws: 0.0125, gcp: 0.01, azure: 0.01 }[provider] || 0.0125;
  return { aws: 0.004, gcp: 0.004, azure: 0.002 }[provider] || 0.004;
}
function estimateEgressPrice(provider) {
  return { aws: 92, gcp: 85, azure: 87 }[provider] || 90; // per TB
}
function estimateGpuPrice(provider, type) {
  if (type === 'training') return { aws: 32.77, gcp: 26.0, azure: 30.0 }[provider] || 30;
  return { aws: 4.10, gcp: 3.50, azure: 3.80 }[provider] || 4;
}

function scoreAndRank(results, priorities) {
  const providers = Object.values(results);
  
  // Sort by cost to assign cost rank
  const byCost = [...providers].sort((a, b) => a.totalMonthlyCost - b.totalMonthlyCost);
  
  for (let i = 0; i < byCost.length; i++) {
    byCost[i].score = (3 - i) * 30; // 90, 60, 30 for cheapest to most expensive
  }

  // Apply priority bonuses
  const bonuses = {
    cost: { aws: 0, gcp: 5, azure: 0 },
    ml_ecosystem: { aws: 5, gcp: 20, azure: 5 },
    compliance: { aws: 10, gcp: 5, azure: 20 },
    startup_credits: { aws: 15, gcp: 15, azure: 5 },
    enterprise_support: { aws: 10, gcp: 5, azure: 15 },
    asia_pacific: { aws: 10, gcp: 10, azure: 5 },
    multi_cloud: { aws: 5, gcp: 10, azure: 5 },
  };

  for (const p of providers) {
    for (const priority of priorities) {
      const bonus = bonuses[priority];
      if (bonus) {
        p.score += bonus[p.provider] || 0;
      }
    }
  }

  // Sort by score descending
  providers.sort((a, b) => b.score - a.score);

  return {
    winner: providers[0].provider,
    rankings: providers,
    requirements: null // will be filled in by caller
  };
}
