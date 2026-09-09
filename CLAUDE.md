# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Quick Start

### Prerequisites

```bash
pip install pandas networkx scikit-learn streamlit pyvis websockets
```

### Development Commands

| Action | Command |
|--------|---------|
| Generate synthetic dataset | `python generate_data.py` |
| Run pipeline (ingest + graph + detect) | `python run_all.py` |
| Run detection pipeline only | `python detect.py` |
| Generate data then run detection | `python generate_data.py && python detect.py` |
| Start full system (FastAPI + Vite frontend) | `python app.py` |
| Streamlit-only dashboard | `python app.py --streamlit` |
| Or: `streamlit run streamlit_app.py` |
| Start live Bitcoin transaction feed | `python live_feed.py` |
| Start backend API only | `python api.py` |
| Start frontend dev server | `cd frontend && npm run dev` |

## Architecture Overview

This project is a Bitcoin transaction monitoring pipeline with these layers:

### Pipeline Flow (downstream → upstream)

```
Live Feed (WebSocket) → data/live_transactions.csv → ingest.py → graph.py → detect.py → API (api.py) → Frontend (React)
          ↑                                                                     |
      transactions.csv  ───────────────────────────────────────────────────────┘
```

### Core Components

| File | Role |
|------|------|
| `generate_data.py` | Synthetic data generator — ~2030 transactions with 3 planted anomaly patterns (peeling chain, CIO cluster, unusual txs) |
| `ingest.py` | CSV loader — parses semicolon-separated fields, computes `total_in`, `total_out`, `n_inputs`, `n_outputs` |
| `graph.py` | Transaction graph builder — NetworkX DiGraph + Union-Find CIO entity resolution, saves `entity_map.pkl` |
| `detect.py` | Anomaly detection — IsolationForest (`n_estimators=200`, `contamination=0.02`), ranks transactions, generates plain-English explanations for top 20 |
| `api.py` | FastAPI backend — endpoints: `/health`, `/alerts`, `/graph`, `/graph/subgraph/{txid}`, `/feed/recent` |
| `live_feed.py` | Live feed — WebSocket client to `wss://ws.blockchain.info/inv`, enriches with synthetic metadata, appends to `data/live_transactions.csv` |
| `frontend/` | React + Vite app — triptych layout: live feed ticker + transaction graph + ranked alerts |

## Project Structure

```
bitcoin/
├── generate_data.py      # Synthetic data generator
├── ingest.py             # Data loader
├── graph.py              # Transaction graph builder
├── detect.py             # Anomaly detection engine
├── api.py                # FastAPI backend
├── app.py                # Master launcher (full pipeline + FastAPI + Vite)
├── streamlit_app.py      # Original Streamlit dashboard launcher
├── live_feed.py          # Live Bitcoin transaction WebSocket feed
├── README.md             # Detailed documentation
├── transactions.csv      # Generated dataset (output)
├── top20_anomalies.csv   # Ranked top-20 alerts (output)
├── all_ranked.csv        # Full ranked list (output)
├── entity_map.pkl        # Address → entity mapping (output)
├── data/
│   └── live_transactions.csv  # Live feed output
└── frontend/
    ├── src/              # React components
    ├── package.json      # React + Vite deps
    └── vite.config.js    # Vite config, proxies /api/* → http://localhost:8000
```

## File-Specific Guidance

### `generate_data.py`

- Config constants at top: `NUM_NORMAL`, `NUM_PEEL_CHAIN`, `NUM_CIO_TXS`, `NUM_UNUSUAL`, `TOTAL`
- Three anomaly patterns embedded: peeling chain (10 txs), CIO cluster (20 txs), unusual txs (30 total: 6 large, 5 mixing, 4 dust)
- `main()` writes `transactions.csv`; shuffles anomalies among normal txs
- To add new anomaly patterns: add `make_*_txs()` function, include in `main()` assembly

### `ingest.py`

- `load()` reads `transactions.csv`, parses semicolon-separated `input_addresses`, `output_addresses`, `input_amounts`, `output_amounts` into Python lists
- Computes derived columns: `total_in`, `total_out`, `n_inputs`, `n_outputs`
- `CSV_FILE = 'transactions.csv'` — hardcoded filename

### `graph.py`

- `UnionFind` class for CIO entity clustering — merges addresses appearing together as inputs on any transaction
- `build_graph(df)` constructs NetworkX DiGraph; each tx node has attributes: `ntype='tx'`, `total_in`, `total_out`, `n_inputs`, `n_outputs`, `timestamp`
- Wallet nodes get `ntype='wallet'`, `entity_id`, `tx_count`
- Saves `entity_map.pkl` = `(dict(entity_map), uf)` for use in `detect.py`
- `entity(addr)` helper resolves address → canonical entity ID

### `detect.py`

- `engineer_tx_features(df)` computes feature matrix with columns: `log_amount`, `n_inputs`, `n_outputs`, `out_mean`, `out_var`, `out_cv`, `mixing_score`
- `detect(df, X, feature_cols)` runs IsolationForest (`n_estimators=200`, `contamination=0.02`, `random_state=42`, `n_jobs=-1`), ranks by `if_score` (lower = more anomalous)
- `explain(df_ranked, feature_cols)` generates plain-English reasons for top-20 anomalies by comparing each feature against dataset mean ± 2 std dev
- Outputs: `top20_anomalies.csv` (display columns: `rank`, `txid`, `amount`, `n_inputs`, `n_outputs`, `if_score`, `anomaly_score`, `reason`), `all_ranked.csv`

### `api.py`

- FastAPI app with CORS for `localhost:3000`
- Graph cached in `_graph_cache` to avoid rebuilding on every request
- Endpoints:
  - `GET /health` — `{"status": "healthy", "service": "Bitcoin Transaction Monitoring API"}`
  - `GET /alerts` — returns records from `top20_anomalies.csv`
  - `GET /graph?limit=N` — NetworkX graph as JSON nodes+edges, limited to N transactions
  - `GET /graph/subgraph/{txid}?radius=N` — subgraph centered on transaction
  - `GET /feed/recent?limit=N` — last N rows from `data/live_transactions.csv`

### `live_feed.py`

- Connects to `wss://ws.blockchain.info/inv`, subscribes to `unconfirmed_sub`
- Parses blockchain.info transaction objects, enriches with synthetic IP/port/country metadata
- Appends rows to `data/live_transactions.csv` (same schema as `generate_data.py`)
- Exponential backoff reconnection (1s → 60s max)
- Run: `python live_feed.py` — runs until Ctrl+C

### `app.py`

- Master launcher for full mode: checks pipeline outputs, runs generation if needed, starts FastAPI on `:8000`, Vite on `:3000`, opens browser
- Modes: full (default) or `--streamlit` for Streamlit-only dashboard
- Watchdog: monitors both processes, clean shutdown on Ctrl+C

### `streamlit_app.py`

- Same as `app.py` but launches only Streamlit dashboard at `:8501` (original/unchanged behavior)
- Usage: `python streamlit_app.py` or `streamlit run streamlit_app.py`

### `frontend/src/App.jsx`

- React component triptych layout
- Polls: `/api/alerts` every 5s, `/api/feed/recent` every 3s, `/api/graph` every 30s
- State: `alerts`, `graphData`, `feedItems`, `selectedEntity`
- Components: `FeedTicker`, `GraphPanel2D`, `AlertsPanel`

### `frontend/styles.css`

- Design tokens: `--ink-deep`, `--ink-surface`, `--text-primary`, `--text-secondary`, severity colors
- Triptych layout with responsive breakpoints at 1280px, 1024px
- No SaaS patterns, no neon/glow, functional data display

## Common Issues & Troubleshooting

| Problem | Diagnosis | Fix |
|---------|-----------|-----|
| `ModuleNotFoundError` | Missing dependency | `pip install pandas networkx scikit-learn streamlit pyvis websockets` |
| `FileNotFoundError: transactions.csv` | Data not generated | Run `python generate_data.py` first |
| `FileNotFoundError: entity_map.pkl` | Detection not run | Run `python graph.py` (or full pipeline) first |
| Dashboard shows empty table | Missing CSV files | Run full pipeline: `python generate_data.py && python detect.py` |
| Port 8501 already in use | Another Streamlit instance | `streamlit run app.py --server.port 8502` or `python app.py --streamlit` |
| `use_container_width` deprecation | Streamlit version mismatch | `pip install --upgrade streamlit` |
| Live feed not connecting | WebSocket blocked or no unconfirmed txs | Check internet; feed works best with active network |
| API returns 404 or empty data | Services not running | Start full system with `python app.py`; ensure backend is on :8000 and frontend on :3000 |

## Building, Linting, and Testing

### Build

```bash
# Frontend build
cd frontend && npm run build
```

### Dependencies

```bash
# All Python dependencies
pip install pandas networkx scikit-learn streamlit pyvis websockets

# Or pin exact versions (creates requirements.txt)
# pandas, networkx, scikit-learn, streamlit, pyvis
```

There is no project-wide linting or test framework configured. Individual scripts may have basic `if __name__ == '__main__'` guards for manual testing.

## Cursor/Copilot Rules

If present, the following rule files are important:

- `.cursor/rules/` — Cursor rules for this project
- `.github/copilot-instructions.md` — Copilot instructions

Do not include sensitive information (API keys, tokens) in code or prompts.

## No information from .cursorrules, .github/copilot-instructions.md, OpenAI Codex config, or Gemini CLI config was found in this repository.

If you need to import settings from another Claude Code config, run `/import --yes=<digest>` from a terminal to safely apply user-level items.