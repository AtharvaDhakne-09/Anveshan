import React, { useRef, useEffect, useState, useCallback } from 'react';

/**
 * Graph panel — 2D force-directed visualization using D3.
 * Canvas-based rendering for performance with large graphs.
 */
export default function GraphPanel2D({ nodes, edges, onNodeClick, selectedEntity }) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const simulationRef = useRef(null);
  const dataRef = useRef({ nodes: [], edges: [] });
  const transformRef = useRef({ x: 0, y: 0, k: 1 });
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

    // Prepare nodes with positions
    const graphNodes = nodes.map((n, i) => ({
      ...n,
      x: w / 2 + (Math.random() - 0.5) * w * 0.8,
      y: h / 2 + (Math.random() - 0.5) * h * 0.8,
      vx: 0,
      vy: 0,
    }));

    // Prepare links
    const nodeMap = new Map(graphNodes.map(n => [n.id, n]));
    const graphLinks = edges
      .filter(e => nodeMap.has(e.source) && nodeMap.has(e.target))
      .map(e => ({
        source: nodeMap.get(e.source),
        target: nodeMap.get(e.target),
        type: e.type,
      }));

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

      // Draw edges
      graphLinks.forEach(link => {
        const src = link.source;
        const tgt = link.target;
        if (!src || !tgt) return;

        const isHighlighted =
          selectedRef.current &&
          (src.id === selectedRef.current || tgt.id === selectedRef.current);

        ctx.beginPath();
        ctx.moveTo(src.x || 0, src.y || 0);
        ctx.lineTo(tgt.x || 0, tgt.y || 0);
        ctx.strokeStyle = isHighlighted ? '#E8A33D' :
          link.type === 'spends' ? '#ff7b72' : '#79c0ff';
        ctx.lineWidth = isHighlighted ? 1.5 : 0.5;
        ctx.globalAlpha = isHighlighted ? 0.8 : 0.25;
        ctx.stroke();
        ctx.globalAlpha = 1;
      });

      // Draw nodes
      graphNodes.forEach(node => {
        const isSelected = selectedRef.current === node.id;
        const isHovered = hoveredRef.current === node.id;
        const isWallet = node.type === 'wallet';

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

        const color = getNodeColor(node.type, node.id, selectedRef.current);
        ctx.fillStyle = color;
        ctx.fill();

        // Border for selected/hovered
        if (isSelected || isHovered) {
          ctx.strokeStyle = isSelected ? '#E8A33D' : '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Label
        if (node.type === 'tx') {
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

      ctx.restore();
    }

    // Zoom and pan
    const zoom = d3.zoom()
      .scaleExtent([0.1, 4])
      .on('zoom', (event) => {
        transformRef.current = event.transform;
        render();
      });

    d3.select(canvas).call(zoom);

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

    // Initial render
    render();

    return () => {
      simulation.stop();
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('click', handleClick);
    };
  }, [nodes, edges, d3Ready, dims]);

  function getNodeColor(type, id, selected) {
    if (selected === id) return '#E8A33D';
    if (selected && selected !== id) return '#3a4455';
    return type === 'wallet' ? '#3fb950' : '#58a6ff';
  }

  return (
    <div className="graph-panel" ref={containerRef}>
      <div className="panel-header">
        <h2>Transaction Graph</h2>
        <div className="graph-legend">
          <LegendItem color="#3fb950" label="Wallet" />
          <LegendItem color="#58a6ff" label="Transaction" />
        </div>
      </div>
      <div className="graph-container">
        {!d3Ready ? (
          <div className="graph-loading">
            <span className="ui-text-secondary">Loading visualization…</span>
          </div>
        ) : nodes.length === 0 ? (
          <div className="graph-loading">
            <span className="ui-text-secondary">No graph data. Run detect.py to generate entity_map.pkl.</span>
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
