# Frontend Design — Bitcoin Transaction Monitoring

**Audience:** NTRO (National Technical Research Organisation) — investigative/forensic analysts
**Project:** Bitcoin Transaction Monitoring Prototype
**Design date:** 2026-09-06

---

## 1. Design Philosophy

This is a forensic command center, not a consumer dashboard. Every pixel serves an investigative purpose. The interface should feel like a mission briefing screen — dense, functional, and authoritative.

**What this is NOT:**
- Not a KPI-card dashboard with metric tiles
- Not a SaaS product with gradient cards and rounded corners
- Not a hacker terminal with neon-green matrix rain
- Not a dark-mode-with-glow-everything pattern
- Not a product with ALL-CAPS section eyebrows and arrow buttons

**What this IS:**
- A deep-ink command center with a triptych layout
- A ledger-style data presentation where forensic data reads as data
- A focused investigative tool where every element earns its place

---

## 2. Color Palette

| Role | Color | Hex | Usage |
|------|-------|-----|-------|
| Base (ink) | Deep ink | `#0F1420` | Page background |
| Surface | Panel surface | `#171D2B` | Card/panel backgrounds — NOT pure black |
| Text primary | Warm off-white | `#E7E3DA` | Headings, primary content |
| Text secondary | Muted slate | `#8A919E` | Labels, timestamps, secondary info |
| Severity: flagged | Amber | `#E8A33D` | Under-review items, watch status |
| Severity: cleared | Muted teal | `#3E8E7E` | Cleared/normal status |
| Severity: high-risk | Restrained red | `#C1443C` | High-severity flags only |
| Accent border | Subtle slate | `#2A3040` | Divider lines, subtle borders |

**Rules:**
- Colors are functional — severity coding, not decoration
- No neon greens, no electric blues, no purple gradients
- The amber/teal/red palette should feel like a status light panel, not a theme

---

## 3. Typography

### Data face: JetBrains Mono
**Used for:** txids, addresses, amounts, scores, any forensic data
**Rationale:** Ledger data should look like ledger data. Monospace signals precision and record-keeping, not a design flourish.

### Humanist sans: IBM Plex Sans
**Used for:** navigation labels, section headings, body copy, buttons
**Rationale:** A clean, professional humanist face that reads well at any size — institutional, not tech-startup.

**Font loading:** Both fonts from Google Fonts. IBM Plex Sans as primary, JetBrains Mono as data display.

---

## 4. Layout — Command Center Triptych

The page is divided into three vertical panels:

```
┌─────────────┬──────────────────────────┬──────────────┐
│             │                          │              │
│  LIVE FEED  │                          │   ALERTS     │
│  TICKER     │   TRANSACTION GRAPH      │   RANKED     │
│  (left      │   (center hero)          │   (right)    │
│   rail)     │                          │              │
│             │                          │              │
│  scrolling  │  Force-directed layout   │  Expandable  │
│  transactions│  with node interaction   │  alert rows  │
│  as they    │  Click node → filter     │  with reason │
│  arrive     │  alerts to entity        │  and evidence│
│             │                          │              │
└─────────────┴──────────────────────────┴──────────────┘
```

### Left Panel — Live Feed Ticker
- Vertical scrolling list of recent transactions
- Real-time updates as feed data arrives
- Each row shows: timestamp, txid (truncated), geo flag
- Functional motion: new items slide in from top
- Compact, dense, no wasted space

### Center Panel — Transaction Graph
- The hero element. Force-directed layout via D3-force
- Nodes are categorized: wallet nodes vs transaction nodes
- Color-coded by severity: amber (flagged), teal (cleared), red (high-risk)
- Click a node → filters the alert list to that entity
- Force-directed layout is interactive — nodes draggable
- Graph refreshes less frequently than feed/alerts

### Right Panel — Ranked Alerts
- Top 20 ranked anomalies from the pipeline
- Each alert shows: rank, txid, amount, score, short reason
- Expandable rows: click to reveal full reason and evidence path
- Severity color coding: amber/teal/red based on classification
- Alerts can be filtered by entity (triggered by graph node click)

---

## 5. Motion Principles

**One deliberate moment only.** No ambient animation, no hover-glow-everything, no fade-up-on-scroll.

### The single motion moment:
When a new high-severity alert lands:
1. The corresponding graph node **pulses once** (a brief scale-up then settle)
2. The alert **slides into** the ranked alerts list from the top

That's it. Everything else is static or responds only to direct user interaction.

### Interaction states:
- Hover on graph node: subtle border highlight (not glow)
- Click on graph node: filters alerts panel
- Expand alert row: smooth height animation, no fade
- Feed ticker: new items slide in from top, existing items shift down

---

## 6. Component Specifications

### Graph Node
- Wallet nodes: small circles, amber border if flagged, teal if cleared
- Transaction nodes: small rectangles with txid label
- Node label shows truncated txid/address
- Click selection state: highlighted border, entity_id shown

### Alert Row
- Rank badge (1-20) as monospace number
- Txid in JetBrains Mono
- Amount in BTC (monospace)
- Score in monospace (lower = more anomalous)
- Severity indicator dot (amber/teal/red)
- Expand button: downward chevron, no arrow on button text

### Feed Ticker Item
- Timestamp (monospace, small)
- Txid (monospace, truncated to first 12 chars)
- Country flag (two-letter code)

---

## 7. Data Flow

```
Frontend (React/Vite)
    │
    ├── Polls /api/alerts every 5s
    ├── Polls /api/feed/recent every 3s
    ├── Fetches /api/graph on mount + every 30s
    │
    ▼
FastAPI Backend (api.py)
    │
    ├── /alerts → top20_anomalies.csv
    ├── /graph → NetworkX graph → JSON nodes+edges
    └── /feed/recent → data/live_transactions.csv (last 50)
```

---

## 8. Responsive

Target: reasonable laptop width (1280px+ minimum). Not designed for phones — this is a desktop forensic tool.

Breakpoints:
- 1280px+: Full triptych layout
- 1024-1279px: Compressed triptych, narrower side panels
- Below 1024px: Stack panels vertically (feed on top, graph center, alerts below)

---

## 9. Technology Decisions

- **Framework:** React 18+ via Vite
- **Graph library:** react-force-graph (or d3-force) for force-directed layouts
- **State management:** React hooks (useState, useEffect) — no Redux needed
- **Styling:** CSS modules or plain CSS with design tokens in CSS variables
- **Data fetching:** fetch API with polling intervals
- **No UI library dependency** — build components directly to avoid template drift

---

## 10. Anti-Patterns to Avoid

| Avoid | Instead |
|-------|---------|
| Neon green text on black | Warm off-white on deep ink |
| Gradient cards | Flat panel surfaces with subtle borders |
| Rounded cards with soft shadows | Clean panel edges with sharp corners |
| ALL-CAPS section eyebrows | Title case or sentence case headings |
| Arrow buttons (→) | Chevron or plain text labels |
| Hover glow on every element | Hover border highlight only |
| Fade-in on scroll | Static layout, only deliberate motion |
| Metric KPI tiles | Functional data display |
| Consumer SaaS aesthetics | Forensic command center aesthetic |

---

## 11. Verification Checklist

Before considering complete:
- [ ] All three API endpoints return real data (not mocked)
- [ ] Graph renders with actual NetworkX data from /graph
- [ ] Feed ticker scrolls with live data from /feed/recent
- [ ] Alerts panel shows ranked data from /alerts
- [ ] Clicking graph node filters alerts
- [ ] High-severity alert triggers pulse + slide-in motion
- [ ] Color palette matches DESIGN.md exactly
- [ ] Typography uses JetBrains Mono for data, IBM Plex Sans for labels
- [ ] No generic SaaS template drift
- [ ] No neon/glow aesthetic
- [ ] Screenshot matches DESIGN.md intent

---

*This document is the source of truth for all frontend implementation. Any deviation must be justified as intentional.*