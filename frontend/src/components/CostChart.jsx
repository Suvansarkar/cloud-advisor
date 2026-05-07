import React from 'react';

const COLORS = { compute: '#3b82f6', storage: '#10b981', objectStorage: '#8b5cf6', egress: '#f59e0b', gpu: '#ef4444' };
const LABELS = { compute: 'Compute', storage: 'Block Storage', objectStorage: 'Object Storage', egress: 'Egress', gpu: 'GPU' };

export default function CostChart({ rankings }) {
  const maxCost = Math.max(...rankings.map(r => r.totalMonthlyCost), 1);
  const categories = ['compute', 'storage', 'objectStorage', 'egress', 'gpu'];

  return (
    <div className="bg-white rounded-lg shadow p-6">
      <h3 className="text-lg font-semibold text-gray-700 mb-4">Cost Breakdown</h3>
      
      <div className="space-y-4">
        {rankings.map(r => (
          <div key={r.provider} className="space-y-1">
            <div className="flex justify-between text-sm font-medium text-gray-700">
              <span className="uppercase">{r.provider}</span>
              <span>${r.totalMonthlyCost.toFixed(2)}/mo (Score: {r.score})</span>
            </div>
            <div className="flex h-8 rounded overflow-hidden bg-gray-100">
              {categories.map(cat => {
                const cost = r.breakdown[cat] || 0;
                if (cost === 0) return null;
                const width = (cost / maxCost) * 100;
                return (
                  <div
                    key={cat}
                    style={{ width: `${width}%`, backgroundColor: COLORS[cat] }}
                    className="h-full flex items-center justify-center text-white text-xs font-medium"
                    title={`${LABELS[cat]}: $${cost.toFixed(2)}`}
                  >
                    {width > 8 ? `$${cost.toFixed(0)}` : ''}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 mt-4 text-xs">
        {categories.map(cat => (
          <div key={cat} className="flex items-center gap-1">
            <div className="w-3 h-3 rounded" style={{ backgroundColor: COLORS[cat] }}></div>
            <span>{LABELS[cat]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
