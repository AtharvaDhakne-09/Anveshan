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
 * Fetch ALL flagged anomalies (with explanations) from all_ranked.csv.
 */
export async function fetchAllAlerts() {
  const res = await fetch(`${API_BASE}/alerts/all`);
  if (!res.ok) throw new Error(`All alerts fetch failed: ${res.status}`);
  const data = await res.json();
  if (Array.isArray(data)) return data;
  return Array.isArray(data.records) ? data.records : [];
}

/**
 * Fetch the subgraph centered on a transaction (ego network, default radius 2).
 */
export async function fetchSubgraph(txid, radius = 2) {
  const res = await fetch(`${API_BASE}/graph/subgraph/${encodeURIComponent(txid)}?radius=${radius}`);
  if (!res.ok) throw new Error(`Subgraph fetch failed: ${res.status}`);
  const data = await res.json();
  if (data.error) return { nodes: [], edges: [], center: txid };
  return { nodes: data.nodes || [], edges: data.edges || [], center: txid };
}

/**
 * Fetch the live-data subgraph centered on a node (tx or wallet),
 * built from data/live_transactions.csv.
 */
export async function fetchLiveSubgraph(nodeId, radius = 2) {
  const res = await fetch(`${API_BASE}/graph/live/subgraph/${encodeURIComponent(nodeId)}?radius=${radius}`);
  if (!res.ok) throw new Error(`Live subgraph fetch failed: ${res.status}`);
  const data = await res.json();
  if (data.error) return { nodes: [], edges: [], center: nodeId };
  return { nodes: data.nodes || [], edges: data.edges || [], center: nodeId };
}

/**
 * Fetch a graph built from the most recent live-feed transactions.
 * Every node is tagged live=true.
 */
export async function fetchLiveGraph(limit = 100) {
  const res = await fetch(`${API_BASE}/graph/live?limit=${limit}`);
  if (!res.ok) throw new Error(`Live graph fetch failed: ${res.status}`);
  const data = await res.json();
  if (Array.isArray(data)) return { nodes: [], edges: [] };
  return { nodes: data.nodes || [], edges: data.edges || [] };
}

/**
 * Fetch the last N rows from the live feed CSV.
 */
export async function feedRecent(limit = 100) {
  const res = await fetch(`${API_BASE}/feed/recent?limit=${limit}`);
  if (!res.ok) throw new Error(`Feed fetch failed: ${res.status}`);
  return res.json();
}
