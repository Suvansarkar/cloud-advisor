import React, { useState } from 'react';
import RequirementsForm from './components/RequirementsForm';
import ResultsTable from './components/ResultsTable';
import CostChart from './components/CostChart';

export default function App() {
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  async function handleSubmit(requirements) {
    setLoading(true);
    try {
      const res = await fetch('/api/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requirements),
      });
      const data = await res.json();
      setResults(data);
    } catch (err) {
      alert('Error: ' + err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await fetch('/api/refresh-prices', { method: 'POST' });
      alert('Pricing data refreshed!');
    } catch (err) {
      alert('Refresh failed: ' + err.message);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-6">
      <header className="flex justify-between items-center mb-8">
        <h1 className="text-3xl font-bold text-gray-800">Cloud Cost Advisor</h1>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="px-4 py-2 bg-gray-200 hover:bg-gray-300 rounded text-sm disabled:opacity-50"
        >
          {refreshing ? 'Refreshing...' : 'Refresh Pricing Data'}
        </button>
      </header>

      <RequirementsForm onSubmit={handleSubmit} loading={loading} />

      {results && (
        <div className="mt-10 space-y-8">
          {/* Winner Card */}
          <div className="border-2 border-blue-500 bg-blue-50 rounded-lg p-6 text-center">
            <p className="text-sm text-blue-600 font-medium uppercase">Recommended Provider</p>
            <p className="text-4xl font-bold text-blue-800 mt-1">
              {results.winner.toUpperCase()}
            </p>
            <p className="text-gray-600 mt-2">
              Score: {results.rankings[0].score} | Est. Monthly Cost: ${results.rankings[0].totalMonthlyCost.toFixed(2)}
            </p>
          </div>

          <ResultsTable rankings={results.rankings} />
          <CostChart rankings={results.rankings} />
        </div>
      )}
    </div>
  );
}
