import React, { useState } from 'react';

const PRIORITY_OPTIONS = [
  { id: 'cost', label: 'Lowest Cost' },
  { id: 'ml_ecosystem', label: 'ML Ecosystem' },
  { id: 'compliance', label: 'Compliance' },
  { id: 'asia_pacific', label: 'Asia-Pacific Region' },
  { id: 'startup_credits', label: 'Startup Credits' },
  { id: 'enterprise_support', label: 'Enterprise Support' },
];

const defaults = {
  vcpus: 8,
  ramGb: 32,
  instanceCount: 1,
  cpuType: 'general',
  os: 'linux',
  pricingModel: 'ondemand',
  blockStorageGb: 100,
  storageType: 'ssd',
  objectStorageTb: 1,
  objectTier: 'standard',
  egressTbPerMonth: 0.5,
  gpu: null,
  priorities: ['cost'],
};

export default function RequirementsForm({ onSubmit, loading }) {
  const [form, setForm] = useState(defaults);
  const [gpuEnabled, setGpuEnabled] = useState(false);
  const [gpuType, setGpuType] = useState('training');
  const [gpuCount, setGpuCount] = useState(1);
  const [gpuHours, setGpuHours] = useState(200);

  function update(field, value) {
    setForm(f => ({ ...f, [field]: value }));
  }

  function togglePriority(id) {
    setForm(f => {
      const has = f.priorities.includes(id);
      return { ...f, priorities: has ? f.priorities.filter(p => p !== id) : [...f.priorities, id] };
    });
  }

  function handleSubmit(e) {
    e.preventDefault();
    const payload = { ...form };
    if (gpuEnabled) {
      payload.gpu = { type: gpuType, count: gpuCount, hoursPerMonth: gpuHours };
    }
    onSubmit(payload);
  }

  const inputCls = "w-full border rounded px-3 py-2 text-sm";
  const labelCls = "block text-xs font-medium text-gray-600 mb-1";

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow p-6 space-y-6">
      <h2 className="text-lg font-semibold text-gray-700">Requirements</h2>

      {/* Compute */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div>
          <label className={labelCls}>vCPUs</label>
          <input type="number" className={inputCls} value={form.vcpus} onChange={e => update('vcpus', +e.target.value)} min={1} />
        </div>
        <div>
          <label className={labelCls}>RAM (GB)</label>
          <input type="number" className={inputCls} value={form.ramGb} onChange={e => update('ramGb', +e.target.value)} min={1} />
        </div>
        <div>
          <label className={labelCls}>Instances</label>
          <input type="number" className={inputCls} value={form.instanceCount} onChange={e => update('instanceCount', +e.target.value)} min={1} />
        </div>
        <div>
          <label className={labelCls}>CPU Type</label>
          <select className={inputCls} value={form.cpuType} onChange={e => update('cpuType', e.target.value)}>
            <option value="general">General Purpose</option>
            <option value="compute">Compute Optimized</option>
            <option value="memory">Memory Optimized</option>
            <option value="arm">ARM</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>OS</label>
          <select className={inputCls} value={form.os} onChange={e => update('os', e.target.value)}>
            <option value="linux">Linux</option>
            <option value="windows">Windows</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>Pricing Model</label>
          <select className={inputCls} value={form.pricingModel} onChange={e => update('pricingModel', e.target.value)}>
            <option value="ondemand">On-Demand</option>
            <option value="reserved1yr">Reserved 1yr</option>
            <option value="spot">Spot</option>
          </select>
        </div>
      </div>

      {/* Storage */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div>
          <label className={labelCls}>Block Storage (GB)</label>
          <input type="number" className={inputCls} value={form.blockStorageGb} onChange={e => update('blockStorageGb', +e.target.value)} min={0} />
        </div>
        <div>
          <label className={labelCls}>Storage Type</label>
          <select className={inputCls} value={form.storageType} onChange={e => update('storageType', e.target.value)}>
            <option value="ssd">SSD</option>
            <option value="hdd">HDD</option>
            <option value="high_iops">High IOPS</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>Object Storage (TB)</label>
          <input type="number" step="0.1" className={inputCls} value={form.objectStorageTb} onChange={e => update('objectStorageTb', +e.target.value)} min={0} />
        </div>
        <div>
          <label className={labelCls}>Object Tier</label>
          <select className={inputCls} value={form.objectTier} onChange={e => update('objectTier', e.target.value)}>
            <option value="standard">Standard</option>
            <option value="infrequent">Infrequent Access</option>
            <option value="archive">Archive</option>
          </select>
        </div>
      </div>

      {/* Egress */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div>
          <label className={labelCls}>Egress (TB/month)</label>
          <input type="number" step="0.1" className={inputCls} value={form.egressTbPerMonth} onChange={e => update('egressTbPerMonth', +e.target.value)} min={0} />
        </div>
      </div>

      {/* GPU */}
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={gpuEnabled} onChange={e => setGpuEnabled(e.target.checked)} />
          <span className="font-medium text-gray-700">Need GPU</span>
        </label>
        {gpuEnabled && (
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>GPU Use</label>
              <select className={inputCls} value={gpuType} onChange={e => setGpuType(e.target.value)}>
                <option value="training">Training</option>
                <option value="inference">Inference</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>GPU Count</label>
              <input type="number" className={inputCls} value={gpuCount} onChange={e => setGpuCount(+e.target.value)} min={1} />
            </div>
            <div>
              <label className={labelCls}>Hours/Month</label>
              <input type="number" className={inputCls} value={gpuHours} onChange={e => setGpuHours(+e.target.value)} min={1} />
            </div>
          </div>
        )}
      </div>

      {/* Priorities */}
      <div>
        <label className={labelCls}>Priorities</label>
        <div className="flex flex-wrap gap-2 mt-1">
          {PRIORITY_OPTIONS.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => togglePriority(p.id)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
                form.priorities.includes(p.id)
                  ? 'bg-blue-100 border-blue-400 text-blue-700'
                  : 'bg-gray-100 border-gray-300 text-gray-600'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 rounded-lg disabled:opacity-50"
      >
        {loading ? 'Analyzing...' : 'Get Recommendations'}
      </button>
    </form>
  );
}
