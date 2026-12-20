import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { fetchAlerts, fetchGraph, fetchLiveGraph, feedRecent } from './api';
import GraphPanel from './components/GraphPanel2D';
import AlertsPanel from './components/AlertsPanel';
import FeedTicker from './components/FeedTicker';

const POLL_ALERTS_MS = 5000;
const POLL_FEED_MS = 3000;
const POLL_GRAPH_MS = 30000;
const LIVE_GRAPH_TXS = 30;

export default function App() {
  const [alerts, setAlerts] = useState([]);
  const [graphData, setGraphData] = useState({ nodes: [], edges: [] });
  const [liveGraphData, setLiveGraphData] = useState({ nodes: [], edges: [] });
  const [feedItems, setFeedItems] = useState([]);
  const [selectedEntity, setSelectedEntity] = useState(null);
  const [graphMode, setGraphMode] = useState('base');

  // Load and poll alerts
  const loadAlerts = useCallback(async () => {
    try {
      const data = await fetchAlerts();
      setAlerts(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Failed to load alerts:', e);
    }
  }, []);

  // Load graph
  const loadGraph = useCallback(async () => {
    try {
      const data = await fetchGraph();
      setGraphData(data);
    } catch (e) {
      console.error('Failed to load graph:', e);
    }
  }, []);

  // Load the live-feed graph (most recent transactions)
  const loadLiveGraph = useCallback(async () => {
    try {
      const data = await fetchLiveGraph(LIVE_GRAPH_TXS);
      setLiveGraphData(data);
    } catch (e) {
      console.error('Failed to load live graph:', e);
    }
  }, []);

  // Load feed
  const loadFeed = useCallback(async () => {
    try {
      const data = await feedRecent(50);
      setFeedItems(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Failed to load feed:', e);
    }
  }, []);

  // Show either the synthetic base graph or the live-feed graph, based on mode
  const displayGraph = useMemo(() => {
    if (graphMode === 'live') {
      const live = liveGraphData || { nodes: [], edges: [] };
      return live;
    }
    const base = graphData || { nodes: [], edges: [] };
    return { nodes: base.nodes.map(n => ({ ...n, live: false })), edges: base.edges };
  }, [graphData, liveGraphData, graphMode]);

  // Initial loads
  useEffect(() => {
    loadAlerts();
    loadGraph();
    loadLiveGraph();
    loadFeed();
  }, [loadAlerts, loadGraph, loadLiveGraph, loadFeed]);

  // Polling intervals
  useEffect(() => {
    const alertsInterval = setInterval(loadAlerts, POLL_ALERTS_MS);
    const feedInterval = setInterval(loadFeed, POLL_FEED_MS);
    const graphInterval = setInterval(() => {
      loadGraph();
      loadLiveGraph();
    }, POLL_GRAPH_MS);
    return () => {
      clearInterval(alertsInterval);
      clearInterval(feedInterval);
      clearInterval(graphInterval);
    };
  }, [loadAlerts, loadFeed, loadGraph, loadLiveGraph]);

  const handleNodeClick = useCallback((node) => {
    if (node && node.id) {
      setSelectedEntity(prev => prev === node.id ? null : node.id);
    }
  }, []);

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-title">
          <span className="header-label">Bitcoin Transaction Monitor</span>
          <span className="header-subtitle">NTRO Forensic Analysis Platform</span>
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
            graphMode={graphMode}
            onGraphMode={setGraphMode}
            onNodeClick={handleNodeClick}
            selectedEntity={selectedEntity}
          />
        </section>

        <aside className="panel-right">
          <AlertsPanel
            alerts={alerts}
            selectedEntity={selectedEntity}
          />
        </aside>
      </main>
    </div>
  );
}
