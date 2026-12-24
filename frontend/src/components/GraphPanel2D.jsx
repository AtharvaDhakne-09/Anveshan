import React, { useRef, useEffect, useState, useCallback } from 'react';

/**
 * Graph panel — 2D force-directed visualization using D3.
 * Canvas-based rendering for performance with large graphs.
 */

// Flow colors by leg of the payment:
//   red  = value leaving a wallet, into the transaction (wallet → tx)
//   blue = value leaving the transaction, into a receiving wallet (tx → wallet)
const FLOW_TO_TX = '#ff7b72';
const FLOW_TO_WALLET = '#79c0ff';

export default function GraphPanel2D({ nodes, edges, graphMode, onGraphMode, onNodeClick, selectedEntity, focusTx, onClearFocus }) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const simulationRef = useRef(null);
  const dataRef = useRef({ nodes: [], edges: [] });
  const transformRef = useRef({ x: 0, y: 0, k: 1 });
  const userInteractedRef = useRef(false);
  const lastModeRef = useRef(graphMode);
  const selectedRef = useRef(selectedEntity);
  const hoveredRef = useRef(null);
  const [dims, setDims] = useState({ w: 800, h: 600 });
  const [d3Ready, setD3Ready] = useState(false);

  // Keep refs in sync
  useEffect(() => {
    selectedRef.current = selectedEntity;
  }, [selectedEntity]);

  // Load D3 dynamically
  useEffect(() => {
    if (window.d3) {
      setD3Ready(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/d3@7';
    script.onload = () => setD3Ready(true);
    document.head.appendChild(script);
  }, []);

  // Measure container
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver(entries => {
      const entry = entries[0];
      if (entry) {
        setDims({
          w: entry.contentRect.width,
          h: entry.contentRect.height,
        });
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // Initialize and update simulation when data changes
  useEffect(() => {
    if (!canvasRef.current || !d3Ready || nodes.length === 0) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const { w, h } = dims;

    canvas.width = w;
    canvas.height = h;

    // Preserve positions of nodes already on screen so updates don't jump
    const prevPos = new Map(dataRef.current.nodes.map(n => [n.id, n]));
    const prevIds = new Set(dataRef.current.nodes.map(n => n.id));

    // Prepare nodes with positions; mark newly-arrived live txs for a pop-in ring
    const now0 = performance.now();
    const graphNodes = nodes.map(n => {
      const prev = prevPos.get(n.id);
      const isNewLive = n.live && !prevIds.has(n.id);
      return {
        ...n,
        x: prev?.x ?? w / 2 + (Math.random() - 0.5) * w * 0.8,
        y: prev?.y ?? h / 2 + (Math.random() - 0.5) * h * 0.8,
        vx: 0,
        vy: 0,
        _isNewLive: isNewLive,
        _bornAt: isNewLive ? now0 : 0,
      };
    });

    // Prepare links, and seed a flowing "coin" per link (denser on live edges)
    const nodeMap = new Map(graphNodes.map(n => [n.id, n]));
    const graphLinks = edges
      .filter(e => nodeMap.has(e.source) && nodeMap.has(e.target))
      .map(e => ({
        source: nodeMap.get(e.source),
        target: nodeMap.get(e.target),
        type: e.type,
      }));

    // Neighbor lookup so hover dimming is O(1) per node (not O(edges))
    const neighborOf = new Map();
    graphLinks.forEach(l => {
      const a = l.source.id, b = l.target.id;
      if (!neighborOf.has(a)) neighborOf.set(a, new Set());
      if (!neighborOf.has(b)) neighborOf.set(b, new Set());
      neighborOf.get(a).add(b);
      neighborOf.get(b).add(a);
    });

    // Coins: small packets that travel source -> target along each edge.
    // Edges are shuffled before seeding so the packets are spread across the
    // whole graph instead of clustering on the first few edges. Live edges get
    // a second packet. The total is capped so the animation loop stays smooth.
    const COIN_CAP = 800;
    const coins = [];
    const pushCoin = (l, p) => coins.push({
      link: l,
      p,
      speed: 0.004 + Math.random() * 0.004,
      r: 2.5 + Math.random() * 2,
    });
    const shuffledLinks = graphLinks.slice();
    for (let i = shuffledLinks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledLinks[i], shuffledLinks[j]] = [shuffledLinks[j], shuffledLinks[i]];
    }
    shuffledLinks.forEach(l => {
      if (coins.length >= COIN_CAP) return;
      pushCoin(l, Math.random());
      if ((l.source?.live || l.target?.live) && coins.length < COIN_CAP) {
        pushCoin(l, Math.random());
      }
    });

    dataRef.current = { nodes: graphNodes, edges: graphLinks };

    // Stop old simulation
    if (simulationRef.current) {
      simulationRef.current.stop();
    }

    // Create new simulation
    const simulation = d3.forceSimulation(graphNodes)
      .force('link', d3.forceLink(graphLinks).id(d => d.id).distance(50).strength(0.3))
      .force('charge', d3.forceManyBody().strength(-60))
      .force('center', d3.forceCenter(w / 2, h / 2).strength(0.05))
      .force('collision', d3.forceCollide().radius(15))
      .alphaDecay(0.02)
      .on('tick', render);

    simulationRef.current = simulation;

    // Render function
    function render() {
      if (!ctx) return;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#171D2B';
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      const t = transformRef.current;
      ctx.translate(t.x, t.y);
      ctx.scale(t.k, t.k);

      const hoverId = hoveredRef.current;

      // Quick check: does this edge touch the hovered node?
      const edgeTouchesHover = (link) =>
        !hoverId || link.source.id === hoverId || link.target.id === hoverId;

      // Draw edges — dim to near-invisible unless they touch the hovered node
      graphLinks.forEach(link => {
        const src = link.source;
        const tgt = link.target;
        if (!src || !tgt) return;

        const isHighlighted =
          selectedRef.current &&
          (src.id === selectedRef.current || tgt.id === selectedRef.current);
        const isDimmed = !edgeTouchesHover(link);

        ctx.beginPath();
        ctx.moveTo(src.x || 0, src.y || 0);
        ctx.lineTo(tgt.x || 0, tgt.y || 0);
        ctx.strokeStyle = isHighlighted ? '#E8A33D' :
          link.type === 'spends' ? '#ff7b72' : '#79c0ff';
        ctx.lineWidth = isHighlighted ? 1.5 : 0.5;
        ctx.globalAlpha = isDimmed ? 0.04 : (isHighlighted ? 0.8 : 0.25);
        ctx.stroke();
        ctx.globalAlpha = 1;
      });

      // Draw nodes — dim unrelated nodes when hovering
      graphNodes.forEach(node => {
        const isSelected = selectedRef.current === node.id;
        const isHovered = hoverId === node.id;
        const isWallet = node.type === 'wallet';

        const isDimmed = !!(hoverId && !isHovered && !(neighborOf.get(hoverId) || new Set()).has(node.id));

        ctx.globalAlpha = isDimmed ? 0.12 : 1;

        // Glow for selected
        if (isSelected) {
          ctx.beginPath();
          const radius = isWallet ? 8 : 10;
          ctx.arc(node.x || 0, node.y || 0, radius + 4, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(232, 163, 61, 0.2)';
          ctx.fill();
        }

        // Node circle
        ctx.beginPath();
        const radius = isWallet ? 6 : 8;
        ctx.arc(node.x || 0, node.y || 0, radius, 0, Math.PI * 2);

        const color = getNodeColor(node.type, node.id, node.live, selectedRef.current);
        ctx.fillStyle = color;
        ctx.fill();

        // Border for selected/hovered
        if (isSelected || isHovered) {
          ctx.strokeStyle = isSelected ? '#E8A33D' : '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Label — skip on large graphs to keep the render loop fast
        if (node.type === 'tx' && !isDimmed && graphNodes.length <= 400) {
          ctx.font = '9px JetBrains Mono, monospace';
          ctx.fillStyle = '#8A919E';
          ctx.textAlign = 'center';
          ctx.fillText(
            (node.id || '').slice(0, 10) + '…',
            node.x || 0,
            (node.y || 0) + radius + 12
          );
        }
      });
      ctx.globalAlpha = 1;

      // Flowing coins: drawn at a constant *screen* size (independent of the
      // current zoom) so the motion stays visible even when the graph is
      // auto-fit to a small scale. When hovering, only the hovered node's
      // edges animate so the local flow is obvious.
      // Each leg of a payment has its own color so direction reads at a glance:
      //   red  = leaving a wallet (into the transaction)
      //   blue = leaving the transaction (into a receiving wallet)
      const invK = 1 / (t.k || 1);
      coins.forEach(coin => {
        const s = coin.link.source;
        const tgt = coin.link.target;
        if (!s || !tgt) return;
        if (hoverId && s.id !== hoverId && tgt.id !== hoverId) return;
        const x = s.x + (tgt.x - s.x) * coin.p;
        const y = s.y + (tgt.y - s.y) * coin.p;
        if (x == null || y == null) return;
        const color = coin.link.type === 'spends' ? FLOW_TO_TX : FLOW_TO_WALLET;
        const glow = coin.link.type === 'spends' ? 'rgba(255,123,114,0.25)' : 'rgba(121,192,255,0.22)';

        ctx.beginPath();
        ctx.arc(x, y, (coin.r + 3) * invK, 0, Math.PI * 2);
        ctx.fillStyle = glow;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(x, y, coin.r * invK, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      });

      // Pop-in rings for freshly-arrived live transactions (also screen-sized)
      const now = performance.now();
      graphNodes.forEach(node => {
        if (!node._isNewLive) return;
        const age = (now - node._bornAt) / 1000;
        if (age > 1.6) { node._isNewLive = false; return; }
        const ringR = (8 + age * 34) * invK;
        const alpha = Math.max(0, 1 - age / 1.6) * 0.7;
        ctx.beginPath();
        ctx.arc(node.x || 0, node.y || 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(232,163,61,${alpha})`;
        ctx.lineWidth = 2 * invK;
        ctx.stroke();
      });

      ctx.restore();
    }

    // Zoom and pan — stop auto-fitting once the user takes control
    let programmaticZoom = false;
    const zoom = d3.zoom()
      .scaleExtent([0.1, 4])
      .on('zoom', (event) => {
        if (!programmaticZoom) userInteractedRef.current = true;
        transformRef.current = event.transform;
        render();
      });

    d3.select(canvas).call(zoom);

    // Re-fit when the view source changes (mode switch or alert focus),
    // but not when new data arrives for the same view
    const viewKey = focusTx ? `focus:${focusTx}` : graphMode;
    if (lastModeRef.current !== viewKey) {
      userInteractedRef.current = false;
      lastModeRef.current = viewKey;
    }

    // Auto-fit the whole graph into the visible area (skipped after user interaction)
    function fitToView() {
      if (!graphNodes.length || userInteractedRef.current) return;
      const pad = 40;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, anyPos = false;
      graphNodes.forEach(n => {
        if (n.x == null || n.y == null) return;
        anyPos = true;
        if (n.x < minX) minX = n.x;
        if (n.x > maxX) maxX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.y > maxY) maxY = n.y;
      });
      if (!anyPos) return;
      const bw = (maxX - minX) || 1;
      const bh = (maxY - minY) || 1;
      const k = Math.max(0.1, Math.min((w - pad * 2) / bw, (h - pad * 2) / bh, 2.5));
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const t = d3.zoomIdentity.translate(w / 2 - cx * k, h / 2 - cy * k).scale(k);
      programmaticZoom = true;
      d3.select(canvas).call(zoom.transform, t);
      programmaticZoom = false;
    }

    // Fit during the initial settling window, and again when the simulation ends
    simulation.on('end', fitToView);
    let fitTicks = 0;
    const fitInterval = setInterval(() => {
      fitToView();
      fitTicks++;
      if (fitTicks >= 10) clearInterval(fitInterval);
    }, 600);

    // Mouse interactions
    const getNodeAtPoint = (ex, ey) => {
      const t = transformRef.current;
      const tx = (ex - t.x) / t.k;
      const ty = (ey - t.y) / t.k;
      return graphNodes.find(n => {
        const dx = (n.x || 0) - tx;
        const dy = (n.y || 0) - ty;
        return Math.sqrt(dx * dx + dy * dy) < 14;
      });
    };

    const handleMouseMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const node = getNodeAtPoint(e.clientX - rect.left, e.clientY - rect.top);
      hoveredRef.current = node?.id || null;
      canvas.style.cursor = node ? 'pointer' : 'grab';
      render();
    };

    const handleClick = (e) => {
      const rect = canvas.getBoundingClientRect();
      const node = getNodeAtPoint(e.clientX - rect.left, e.clientY - rect.top);
      if (node) {
        onNodeClick?.(node);
        render();
      }
    };

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('click', handleClick);

    // Animation loop: advance coins along edges and re-render every frame
    let rafId = 0;
    function animate() {
      coins.forEach(coin => {
        coin.p += coin.speed;
        if (coin.p >= 1) {
          coin.p -= 1;
          coin.speed = 0.004 + Math.random() * 0.004;
        }
      });
      render();
      rafId = requestAnimationFrame(animate);
    }
    rafId = requestAnimationFrame(animate);

    // Initial render
    render();

    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(fitInterval);
      simulation.stop();
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('click', handleClick);
    };
  }, [nodes, edges, d3Ready, dims, graphMode]);

  function getNodeColor(type, id, live, selected) {
    if (selected === id) return '#E8A33D';
    if (selected && selected !== id) return '#3a4455';
    if (live) return type === 'wallet' ? '#3E8E7E' : '#E8A33D';
    return type === 'wallet' ? '#3fb950' : '#58a6ff';
  }

  return (
    <div className="graph-panel" ref={containerRef}>
      <div className="panel-header">
        <div className="graph-header-row">
          <h2>Transaction Graph</h2>
          {focusTx ? (
            <div className="graph-focus-chip">
              <span className="graph-focus-label">
                Focused on {focusTx.slice(0, 10)}…
              </span>
              <button type="button" className="graph-focus-back" onClick={onClearFocus}>
                Back
              </button>
            </div>
          ) : (
            <div className="graph-mode-toggle">
              <button
                type="button"
                className={`mode-btn${graphMode === 'base' ? ' active' : ''}`}
                onClick={() => onGraphMode('base')}
              >
                Base
              </button>
              <button
                type="button"
                className={`mode-btn${graphMode === 'live' ? ' active' : ''}`}
                onClick={() => onGraphMode('live')}
              >
                Live
              </button>
            </div>
          )}
        </div>
        <div className="graph-legend">
          {graphMode === 'live' ? (
            <>
              <LegendItem color="#3E8E7E" label="Live Wallet" />
              <LegendItem color="#E8A33D" label="Live Tx" />
              <LegendItem color="#ff7b72" label="To Tx" />
              <LegendItem color="#79c0ff" label="To Wallet" />
            </>
          ) : (
            <>
              <LegendItem color="#3fb950" label="Wallet" />
              <LegendItem color="#58a6ff" label="Transaction" />
              <LegendItem color="#ff7b72" label="To Tx" />
              <LegendItem color="#79c0ff" label="To Wallet" />
            </>
          )}
        </div>
      </div>
      <div className="graph-container">
        {!d3Ready ? (
          <div className="graph-loading">
            <span className="ui-text-secondary">Loading visualization…</span>
          </div>
        ) : nodes.length === 0 ? (
          <div className="graph-loading">
            <span className="ui-text-secondary">
              {graphMode === 'live'
                ? 'No live transactions yet. Run live_feed.py to capture data.'
                : 'No graph data. Run detect.py to generate entity_map.pkl.'}
            </span>
          </div>
        ) : (
          <canvas ref={canvasRef} className="graph-canvas" />
        )}
      </div>
    </div>
  );
}

function LegendItem({ color, label }) {
  return (
    <div className="legend-item">
      <div className="legend-color" style={{ backgroundColor: color }}></div>
      <span className="data-text-secondary">{label}</span>
    </div>
  );
}
