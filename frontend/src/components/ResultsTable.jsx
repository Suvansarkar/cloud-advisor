import React from 'react';

export default function ResultsTable({ rankings }) {
  const categories = ['compute', 'storage', 'objectStorage', 'egress', 'gpu'];
  const catLabels = { compute: 'Compute', storage: 'Block Storage', objectStorage: 'Object Storage', egress: 'Egress', gpu: 'GPU' };

  return (
    <div className="bg-white rounded-lg shadow overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-gray-100 text-left">
            <th className="px-4 py-3 font-medium">Category</th>
            {rankings.map(r => (
              <th key={r.provider} className="px-4 py-3 font-medium uppercase">{r.provider}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {categories.map(cat => (
            <tr key={cat} className="border-t">
              <td className="px-4 py-3 font-medium text-gray-700">{catLabels[cat]}</td>
              {rankings.map(r => {
                const item = r[cat];
                if (!item || item.skuName === 'N/A') {
                  return <td key={r.provider} className="px-4 py-3 text-gray-400">—</td>;
                }
                const cost = r.breakdown[cat] || r.breakdown[cat === 'objectStorage' ? 'objectStorage' : cat] || 0;
                return (
                  <td key={r.provider} className="px-4 py-3">
                    <div className="font-mono text-xs text-gray-500 truncate max-w-[180px]" title={item.skuName}>
                      {item.skuName}
                    </div>
                    <div className="font-semibold text-gray-800">${cost.toFixed(2)}/mo</div>
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="border-t bg-gray-50 font-semibold">
            <td className="px-4 py-3">Total</td>
            {rankings.map(r => (
              <td key={r.provider} className="px-4 py-3 text-lg">
                ${r.totalMonthlyCost.toFixed(2)}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
