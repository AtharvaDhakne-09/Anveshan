/**
 * API client for Bitcoin Transaction Monitoring backend.
 * Vite dev server proxies /api/* to http://localhost:8000/*.
 */
const API_BASE = '/api';

/**
 * Fetch the ranked alert list from the pipeline.
 */
export async function fetchAlerts() {
  const res = await fetch(`${API_BASE}/alerts`);
  if (!res.ok) throw new Error(`Alerts fetch failed: ${res.status}`);
  return res.json();
}

/**
 * Fetch the current NetworkX graph as JSON.
 */
export async function fetchGraph(limit = 200) {
  const res = await fetch(`${API_BASE}/graph?limit=${limit}`);
  if (!res.ok) throw new Error(`Graph fetch failed: ${res.status}`);
  return res.json();
}

/**
 * Fetch the last N rows from the live feed CSV.
 */
export async function feedRecent(limit = 50) {
  const res = await fetch(`${API_BASE}/feed/recent?limit=${limit}`);
  if (!res.ok) throw new Error(`Feed fetch failed: ${res.status}`);
  return res.json();
}
