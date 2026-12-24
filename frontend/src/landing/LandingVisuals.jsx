import React from 'react';

export function BrandMark({ size = 30 }) {
  return (
    <svg
      className="lp-brand-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="16" cy="16" r="14.4" stroke="currentColor" strokeOpacity="0.26" strokeWidth="1.1" />
      <path d="M9.1 22.7L16 7.2l6.9 15.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12.3 17.7h7.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="16" cy="7.2" r="2.25" fill="currentColor" className="lp-brand-accent" />
      <circle cx="9.1" cy="22.7" r="1.7" fill="currentColor" />
      <circle cx="22.9" cy="22.7" r="1.7" fill="currentColor" />
    </svg>
  );
}

export function ChevronRight({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ChevronDown({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <path d="M3.5 6L8 10.5 12.5 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ArrowUpRight({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <path d="M4.5 11.5l7-7M6 4.5h5.5V10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const CHAIN_POINTS = Array.from({ length: 10 }, (_, i) => ({
  x: 44 + i * 47.6,
  y: 70 + i * 13.2 + Math.sin(i * 1.1) * 8,
}));

export function PeelingDiagram() {
  const chainPath = CHAIN_POINTS.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  return (
    <svg className="diagram" viewBox="0 0 520 260" role="img" aria-label="A peeling chain of ten transactions with change branching off at each hop">
      <defs>
        <linearGradient id="peelFade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FFA25A" />
          <stop offset="1" stopColor="#FF5C7A" />
        </linearGradient>
      </defs>
      <text x="44" y="34" className="diagram-caption">one wallet Â· ten hops</text>
      <text x="476" y="244" textAnchor="end" className="diagram-caption">~95% forwarded Â· ~5% change</text>

      <path d={chainPath} className="diagram-glow" stroke="url(#peelFade)" />
      <path d={chainPath} className="diagram-path diagram-path-amber" />

      {CHAIN_POINTS.slice(0, 9).map((p, i) => {
        const bx = p.x + 19;
        const by = p.y + 38;
        return (
          <g key={`branch-${i}`}>
            <path d={`M${p.x.toFixed(1)} ${p.y.toFixed(1)} L${bx.toFixed(1)} ${by.toFixed(1)}`} className="diagram-branch" />
            <circle cx={bx} cy={by} r="3" className="diagram-node diagram-node-teal" style={{ '--d': `${260 + i * 55}ms` }} />
          </g>
        );
      })}

      {CHAIN_POINTS.map((p, i) => (
        <g key={`node-${i}`}>
          <circle cx={p.x} cy={p.y} r="14" className="diagram-halo" style={{ '--d': `${120 + i * 75}ms` }} />
          <circle
            cx={p.x}
            cy={p.y}
            r={i === 0 ? 7 : 6.2}
            className={`diagram-node ${i === 0 ? 'diagram-node-dark' : 'diagram-node-amber'}`}
            style={{ '--d': `${100 + i * 75}ms` }}
          />
        </g>
      ))}

      <path d={chainPath} className="diagram-flow" />

      <text x="44" y="58" className="diagram-micro">input</text>
      <text x="451" y="207" textAnchor="middle" className="diagram-micro">change</text>
    </svg>
  );
}

export function ClusterDiagram() {
  const center = { x: 260, y: 128 };
  const outer = Array.from({ length: 5 }, (_, i) => {
    const a = (-90 + i * 72) * (Math.PI / 180);
    return { x: center.x + Math.cos(a) * 88, y: center.y + Math.sin(a) * 88 };
  });
  const proofDots = Array.from({ length: 20 }, (_, i) => {
    const a = (i / 20) * Math.PI * 2;
    return { x: center.x + Math.cos(a) * 42, y: center.y + Math.sin(a) * 42, a };
  });

  return (
    <svg className="diagram" viewBox="0 0 520 260" role="img" aria-label="Five input addresses converging into one resolved entity, backed by twenty transactions">
      <text x="36" y="34" className="diagram-caption">common-input ownership</text>
      <text x="484" y="244" textAnchor="end" className="diagram-caption">20 transactions Â· 1 controller</text>

      <g className="cluster-pull">
        <circle cx={center.x} cy={center.y} r="42" className="diagram-orbit" />
        <circle cx={center.x} cy={center.y} r="66" className="diagram-orbit diagram-orbit-dashed" />

        {outer.map((p, i) => (
          <line
            key={`spoke-${i}`}
            x1={p.x}
            y1={p.y}
            x2={center.x}
            y2={center.y}
            className="diagram-spoke"
            style={{ '--d': `${120 + i * 70}ms` }}
          />
        ))}

        {outer.map((p, i) => (
          <g key={`wallet-${i}`} style={{ '--d': `${80 + i * 70}ms` }} className="diagram-node-group">
            <circle cx={p.x} cy={p.y} r="15" className="diagram-halo diagram-halo-teal" />
            <circle cx={p.x} cy={p.y} r="9" className="diagram-node diagram-node-teal" />
            <circle cx={p.x} cy={p.y} r="2.5" fill="#0b0810" />
          </g>
        ))}

        {proofDots.map((d, i) => (
          <circle
            key={`proof-${i}`}
            cx={d.x}
            cy={d.y}
            r="1.8"
            className="diagram-proof-dot"
            style={{ '--d': `${420 + i * 28}ms` }}
          />
        ))}
      </g>

      <g className="cluster-core">
        <circle cx={center.x} cy={center.y} r="30" className="diagram-halo" />
        <circle cx={center.x} cy={center.y} r="25" className="diagram-node diagram-node-dark" />
        <circle cx={center.x} cy={center.y} r="16" className="diagram-node diagram-node-amber" />
        <circle cx={center.x} cy={center.y} r="4" fill="#0b0810" />
      </g>

      <text x="226" y="30" textAnchor="middle" className="diagram-micro">5 addresses</text>
      <text x="330" y="133" className="diagram-micro diagram-micro-strong">1 entity</text>
    </svg>
  );
}

export function MixedDiagram() {
  const mixerSource = { x: 86, y: 64 };
  const mixerTargets = Array.from({ length: 11 }, (_, i) => {
    const a = (24 + (i * 132) / 10) * (Math.PI / 180);
    const r = 62;
    return { x: mixerSource.x + Math.cos(a) * r, y: mixerSource.y + Math.sin(a) * r };
  });

  const whale = { x: 260, y: 116 };
  const dustCenter = { x: 430, y: 124 };
  const dustInputs = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.17;
    const r = 38 + (i % 4) * 6;
    return { x: dustCenter.x + Math.cos(a) * r, y: dustCenter.y + Math.sin(a) * r * 0.86 };
  });

  return (
    <svg className="diagram" viewBox="0 0 520 260" role="img" aria-label="Three unusual transaction shapes: a mixer fan of equal outputs, a very large transfer, and a dust storm of many tiny inputs">
      <text x="36" y="34" className="diagram-caption">three ways to break the pattern</text>

      {/* Mixer */}
      <g className="diagram-group" style={{ '--d': '80ms' }}>
        {mixerTargets.map((p, i) => (
          <g key={`mix-${i}`}>
            <line x1={mixerSource.x} y1={mixerSource.y} x2={p.x} y2={p.y} className="diagram-spoke" style={{ '--d': `${180 + i * 38}ms` }} />
            <circle cx={p.x} cy={p.y} r="5" className="diagram-node diagram-node-teal" style={{ '--d': `${180 + i * 38}ms` }} />
          </g>
        ))}
        <circle cx={mixerSource.x} cy={mixerSource.y} r="22" className="diagram-halo" />
        <circle cx={mixerSource.x} cy={mixerSource.y} r="11" className="diagram-node diagram-node-amber" />
        <text x={mixerSource.x} y="224" textAnchor="middle" className="diagram-title">Mixer</text>
        <text x={mixerSource.x} y="241" textAnchor="middle" className="diagram-caption">12 equal outputs</text>
      </g>

      {/* Whale */}
      <g className="diagram-group" style={{ '--d': '200ms' }}>
        <circle cx={whale.x} cy={whale.y} r="55" className="diagram-orbit diagram-orbit-dashed" />
        <circle cx={whale.x} cy={whale.y} r="44" className="diagram-orbit" />
        <circle cx={whale.x} cy={whale.y} r="54" className="diagram-halo diagram-halo-red" />
        <circle cx={whale.x} cy={whale.y} r="34" className="diagram-node diagram-node-red" />
        <circle cx={whale.x} cy={whale.y} r="26" className="diagram-node diagram-node-dark" />
        <circle cx={whale.x} cy={whale.y} r="15" className="diagram-node diagram-node-red" />
        <text x={whale.x} y="224" textAnchor="middle" className="diagram-title">Whale</text>
        <text x={whale.x} y="241" textAnchor="middle" className="diagram-caption">50â€“500 BTC</text>
      </g>

      {/* Dust */}
      <g className="diagram-group" style={{ '--d': '320ms' }}>
        {dustInputs.map((p, i) => (
          <g key={`dust-${i}`}>
            <line x1={p.x} y1={p.y} x2={dustCenter.x} y2={dustCenter.y} className="diagram-spoke diagram-spoke-soft" style={{ '--d': `${380 + i * 24}ms` }} />
            <circle cx={p.x} cy={p.y} r="3.1" className="diagram-node diagram-node-amber" style={{ '--d': `${380 + i * 24}ms` }} />
          </g>
        ))}
        <circle cx={dustCenter.x} cy={dustCenter.y} r="20" className="diagram-halo" />
        <circle cx={dustCenter.x} cy={dustCenter.y} r="9" className="diagram-node diagram-node-amber" />
        <text x={dustCenter.x} y="224" textAnchor="middle" className="diagram-title">Dust storm</text>
        <text x={dustCenter.x} y="241" textAnchor="middle" className="diagram-caption">20â€“40 tiny inputs</text>
      </g>
    </svg>
  );
}
