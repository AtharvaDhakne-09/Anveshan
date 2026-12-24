import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { fetchAllAlerts, fetchGraph, fetchLiveGraph, fetchSubgraph, fetchLiveSubgraph, feedRecent } from './api';
import GraphPanel from './components/GraphPanel2D';
import AlertsPanel from './components/AlertsPanel';
import FeedTicker from './components/FeedTicker';

const basePollAlertsMs = 5000;
const basePollFeedMs = 3000;
const basePollGraphMs = 30000;
const basePollLiveGraphMs = 30000;
const liveGraphTxs = 300;
const liveFeedItems = 1000;

export default function App() {
  const [pollIntervals, setPollIntervals] = useState({
    alerts: basePollAlertsMs,
    feed: basePollFeedMs,
    graph: basePollGraphMs,
    live: basePollLiveGraphMs
  });

  useEffect(() => {
    const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setPollIntervals({
        alerts: 15000,
        feed: 8000,
        graph: 60000,
        live: 60000
      });
    }
  }, []);

  const [alerts, setAlerts] = useState([]);
  const [graphData, setGraphData] = useState({ nodes: [], edges: [] });
  const [liveGraphData, setLiveGraphData] = useState({ nodes: [], edges: [] });
  const [feedItems, setFeedItems] = useState([]);
  const [selectedEntity, setSelectedEntity] = useState(null);
  const [graphMode, setGraphMode] = useState('base');
  const [focusTx, setFocusTx] = useState(null);
  const [focusSource, setFocusSource] = useState('anomaly');
  const [focusGraph, setFocusGraph] = useState({ nodes: [], edges: [] });

  // Load and poll alerts (all flagged anomalies, not just top 20)
  const loadAlerts = useCallback(async () => {
    try {
      const data = await fetchAllAlerts();
      setAlerts(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Failed to load alerts:', e);
    }
  }, []);

  // Load graph — skip when unchanged so the simulation is not rebuilt
  const loadGraph = useCallback(async () => {
    try {
      const data = await fetchGraph();
      setGraphData(prev => {
        if (prev && prev.nodes.length && data.nodes.length &&
            prev.nodes.length === data.nodes.length &&
            prev.edges.length === data.edges.length &&
            prev.nodes[0].id === data.nodes[0].id) {
          return prev;
        }
        return data;
      });
    } catch (e) {
      console.error('Failed to load graph:', e);
    }
  }, []);

  // Load the live-feed graph (most recent transactions).
  // Skip the state update when the snapshot is unchanged so the force
  // simulation is not rebuilt on every poll.
  const loadLiveGraph = useCallback(async () => {
    try {
      const data = await fetchLiveGraph(LIVE_GRAPH_TXS);
      setLiveGraphData(prev => {
        if (prev && prev.nodes.length && data.nodes.length &&
            prev.nodes.length === data.nodes.length &&
            prev.edges.length === data.edges.length &&
            prev.nodes[0].id === data.nodes[0].id &&
            prev.nodes[prev.nodes.length - 1].id === data.nodes[data.nodes.length - 1].id) {
          return prev;
        }
        return data;
      });
    } catch (e) {
      console.error('Failed to load live graph:', e);
    }
  }, []);

  // Load feed
  const loadFeed = useCallback(async () => {
    try {
      const data = await feedRecent(LIVE_FEED_ITEMS);
      setFeedItems(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Failed to load feed:', e);
    }
  }, []);

  // Focus the graph on an anomaly's neighborhood (from an alert click) — synthetic dataset
  const handleAlertClick = useCallback(async (txid) => {
    if (!txid) return;
    setFocusTx(txid);
    setFocusSource('anomaly');
    try {
      const sub = await fetchSubgraph(txid, 2);
      setFocusGraph({ nodes: sub.nodes.map(n => ({ ...n, live: false })), edges: sub.edges });
    } catch (e) {
      console.error('Failed to load subgraph:', e);
      setFocusGraph({ nodes: [], edges: [] });
    }
  }, []);

  // Focus the graph on a live node's neighborhood (from clicking a live graph node)
  const focusLiveNode = useCallback(async (nodeId, nodeType) => {
    if (!nodeId) return;
    setFocusTx(nodeId);
    setFocusSource(nodeType === 'wallet' ? 'live-wallet' : 'live');
    try {
      const sub = await fetchLiveSubgraph(nodeId, 2);
      setFocusGraph({ nodes: sub.nodes.map(n => ({ ...n, live: true })), edges: sub.edges });
    } catch (e) {
      console.error('Failed to load live subgraph:', e);
      setFocusGraph({ nodes: [], edges: [] });
    }
  }, []);

  const clearFocus = useCallback(() => {
    setFocusTx(null);
    setFocusSource('anomaly');
    setFocusGraph({ nodes: [], edges: [] });
  }, []);

  // Keep a focused live view fresh — new live transactions land every 30s.
  // Guard: skip the state update when the snapshot is unchanged so the
  // force simulation is not rebuilt.
  const refreshFocus = useCallback(async () => {
    const nodeType = focusSource === 'live-wallet' ? 'wallet' : 'tx';
    const sub = await fetchLiveSubgraph(focusTx, 2);
    setFocusGraph(prev => {
      const next = { nodes: sub.nodes.map(n => ({ ...n, live: true })), edges: sub.edges };
      if (prev && prev.nodes.length === next.nodes.length &&
          prev.edges.length === next.edges.length &&
          JSON.stringify(prev.nodes) === JSON.stringify(next.nodes) &&
          JSON.stringify(prev.edges) === JSON.stringify(next.edges)) {
        return prev;
      }
      return next;
    });
  }, [focusTx, focusSource]);

  useEffect(() => {
    if (!focusTx || focusSource === 'anomaly') return undefined;
    let alive = true;
    const poll = async () => {
      if (!alive) return;
      try { await refreshFocus(); } catch (e) { console.error('Live focus refresh failed:', e); }
    };
    const iv = setInterval(poll, 30000);
    return () => { alive = false; clearInterval(iv); };
  }, [focusTx, focusSource, refreshFocus]);

  // Show focus subgraph when an alert is clicked; otherwise base/live graph
  const displayGraph = useMemo(() => {
    if (focusTx) return focusGraph;
    if (graphMode === 'live') {
      const live = liveGraphData || { nodes: [], edges: [] };
      return live;
    }
    const base = graphData || { nodes: [], edges: [] };
    return { nodes: base.nodes.map(n => ({ ...n, live: false })), edges: base.edges };
  }, [graphData, liveGraphData, graphMode, focusTx, focusGraph]);

  // Initial loads
  useEffect(() => {
    loadAlerts();
    loadGraph();
    loadLiveGraph();
    loadFeed();
  }, [loadAlerts, loadGraph, loadLiveGraph, loadFeed]);

  // Polling intervals - respect reduced-motion preference
  useEffect(() => {
    const alertsInterval = setInterval(loadAlerts, POLL_ALERTS_MS);
    const feedInterval = setInterval(loadFeed, POLL_FEED_MS);
    const graphInterval = setInterval(loadGraph, POLL_GRAPH_MS);
    const liveInterval = setInterval(loadLiveGraph, POLL_LIVE_GRAPH_MS);
    return () => {
      clearInterval(alertsInterval);
      clearInterval(feedInterval);
      clearInterval(graphInterval);
      clearInterval(liveInterval);
    };
  }, [loadAlerts, loadFeed, loadGraph, loadLiveGraph]);

  // Clicking a live node drills into its real live-data neighborhood;
  // clicking a base node just highlights it (selected).
  const handleNodeClick = useCallback((node) => {
    if (!node || !node.id) return;
    if (node.live) {
      focusLiveNode(node.id, node.type);
    } else {
      setSelectedEntity(prev => prev === node.id ? null : node.id);
    }
  }, [focusLiveNode]);

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-brand">
          <a className="header-home" href="/" title="Back to the Anveshan landing page">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M14.5 6.5L9 12l5.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Anveshan</span>
          </a>
          <div className="header-title">
            <span className="header-label">Bitcoin Transaction Monitor</span>
            <span className="header-subtitle">NTRO Forensic Analysis Platform</span>
          </div>
        </div>
        <div className="header-status">
          <span className="status-dot"></span>
          <span className="status-text">Live</span>
          <span className="status-count">{alerts.length} alerts</span>
          <span className="status-count">· {feedItems.length} feed</span>
        </div>
      </header>

      <main className="triptych">
        <aside className="panel-left">
          <FeedTicker items={feedItems} />
        </aside>

        <section className="panel-center">
          <GraphPanel
            nodes={displayGraph.nodes}
            edges={displayGraph.edges}
            graphMode={focusTx ? 'live' : graphMode}
            onGraphMode={setGraphMode}
            onNodeClick={handleNodeClick}
            selectedEntity={selectedEntity}
            focusTx={focusTx}
            focusSource={focusSource}
            onClearFocus={clearFocus}
          />
        </section>

        <aside className="panel-right">
          <AlertsPanel
            alerts={alerts}
            selectedEntity={selectedEntity}
            focusedTxid={focusTx}
            onAlertClick={handleAlertClick}
          />
        </aside>
      </main>
    </div>
  );
}
