# Bitcoin Transaction Monitoring — SIH 2026 Hackathon Prototype

**A thin but complete end-to-end pipeline for detecting anomalous Bitcoin-style transactions using IsolationForest anomaly scoring on synthesized data.**

Built with Python 3 and the following libraries: `pandas`, `networkx`, `scikit-learn`, `streamlit`, `pyvis`.

---

## Table of Contents

- [Overview](#overview)
- [Problem Statement](#problem-statement)
- [System Architecture](#system-architecture)
- [Pipeline Components](#pipeline-components)
- [Planted Anomaly Patterns](#planted-anomaly-patterns)
- [Feature Engineering](#feature-engineering)
- [Live Feed](#live-feed)
- [Installation](#installation)
- [Usage](#usage)
- [Dashboard Guide](#dashboard-guide)
- [Output Files](#output-files)
- [File Reference](#file-reference)
- [Constraints & Design Decisions](#constraints--design-decisions)
- [Extending the Pipeline](#extending-the-pipeline)
- [Troubleshooting](#troubleshooting)
- [License & Attribution](#license--attribution)

---

## Overview

This project demonstrates a complete Bitcoin transaction monitoring pipeline — from synthetic data generation through anomaly detection to an interactive dashboard. It was built as a hackathon prototype (SIH 2026) focused on identifying suspicious activity on the Bitcoin network.

The pipeline ingests a synthetic dataset of ~2000 Bitcoin-style transactions, builds a transaction graph with entity resolution via union-find, engineers interpretable features per transaction, runs an IsolationForest anomaly detector, and surfaces the top-ranked alerts in a Streamlit dashboard with interactive pyvis subgraphs.

---

## Problem Statement

Bitcoin's pseudonymous nature makes transaction monitoring challenging. Financial investigators and compliance teams need tools that can:

1. **Cluster wallet entities** — determine which addresses belong to the same actor via common-input-ownership heuristics
2. **Detect anomalous transactions** — flag transactions that deviate statistically from normal behavior
3. **Explain findings** — provide plain-English reasons for why a transaction was flagged
4. **Visualize relationships** — render the local transaction graph around any suspicious transaction

This prototype addresses all four requirements in a minimal, readable codebase.

---

## System Architecture

### Pipeline Flow

```
Raw CSV/JSON/XML/XML  →  Ingestion/ETL  →  Unified transaction table
                                              │
                                              ▼
                                   Entity/Transaction Graph
                                   (wallets, TXIDs, IPs as nodes)
                                              │
                       ┌──────────────────────┼──────────────────────┐
                       ▼                      ▼                      ▼
              Entity Clustering      Anomaly Detection      Peeling-Chain/Mixing
              (CIOH + embeddings)   (unsupervised model)      Detection (graph
                       │                      │                 pattern match)
                       └──────────────────────┼──────────────────────┘
                                              ▼
                                     Risk Scoring
                              (propagate from seed wallets)
                                              │
                                              ▼
                         Ranked, Explainable Alert List
                          (score + reason + evidence subgraph)
                                              │
                                              ▼
                              Dashboard / Link-Analysis View
```

### Component Breakdown

| Component | Technology | Role |
|-----------|-----------|------|
| Data Generation | Python `random`, `hashlib` | Synthesize realistic Bitcoin transaction datasets |
| Ingestion | `pandas` | Load CSV, parse semicolon-separated fields |
| Graph Engine | `networkx` | Directed graph of wallets ↔ transactions |
| Entity Resolution | Union-Find (custom) | Merge addresses sharing inputs into single entities |
| Anomaly Detection | `scikit-learn` IsolationForest | Unsupervised anomaly scoring |
| Feature Engineering | `pandas`, `numpy` | Per-tx and per-wallet feature computation |
| Dashboard | `streamlit` + `pyvis` | Interactive alerts table + subgraph visualization |

---

## Pipeline Components

### 1. `generate_data.py` — Synthetic Data Generator

Produces a CSV file (`transactions.csv`) containing ~2000 Bitcoin-style transactions. Each row represents one transaction with the following columns:

| Column | Description |
|--------|-------------|
| `timestamp` | ISO 8601 datetime string |
| `src_ip` | Source IP address (IPv4) |
| `dst_ip` | Destination IP address (IPv4) |
| `src_port` | Source port number |
| `dst_port` | Destination port number |
| `txid` | 64-character hex transaction identifier |
| `input_addresses` | Semicolon-separated list of input addresses |
| `output_addresses` | Semicolon-separated list of output addresses |
| `input_amounts` | Semicolon-separated list of input BTC amounts |
| `output_amounts` | Semicolon-separated list of output BTC amounts |
| `geo_country` | Two-letter country code |

**Three planted anomaly patterns** are embedded among ~1985 normal transactions:

- **Peeling chain** — 10 transactions forming a chain where a wallet repeatedly forwards ~95% of value onward and retains ~5% as change each hop
- **Common-input-ownership (CIO) cluster** — 20 transactions that all share the same 5 input addresses (detectable via common-input-ownership heuristic)
- **Statistically unusual transactions** — 15 transactions that are either very large (50–500 BTC), have many equal-value outputs mimicking a mixer, or have unusually high input counts (dust storm)

### 2. `ingest.py` — Data Loader

Loads `transactions.csv` into a `pandas` DataFrame. Parses the semicolon-separated `input_addresses`, `output_addresses`, `input_amounts`, and `output_amounts` fields into Python lists. Computes derived fields: `total_in`, `total_out`, `n_inputs`, `n_outputs`.

### 3. `graph.py` — Transaction Graph Builder

Constructs a directed `networkx.DiGraph` where:

- **Wallet nodes** represent Bitcoin addresses (clustered into entities via union-find)
- **Transaction nodes** represent individual transactions
- **Edges** connect wallet → transaction (spending) and transaction → wallet (receiving)

**Union-Find algorithm** merges any addresses that appear together as inputs on the same transaction into a single entity, implementing the common-input-ownership heuristic. Each wallet node receives an `entity_id` attribute.

### 4. `detect.py` — Anomaly Detection Engine

1. **Feature engineering**: Computes per-transaction features including `log_amount`, `n_inputs`, `n_outputs`, `out_mean`, `out_var`, `out_cv` (coefficient of variation), and `mixing_score`
2. **IsolationForest**: Fits an unsupervised model (`n_estimators=200`, `contamination=0.02`) to score each transaction
3. **Ranking**: Sorts all transactions by IsolationForest score (lower = more anomalous)
4. **Explanation**: For the top 20 anomalies, generates a plain-English reason by comparing each feature against dataset mean ± 2 standard deviations

### 5. `app.py` — Streamlit Dashboard

Single-page interactive dashboard featuring:

- Summary metrics (total transactions, anomalies flagged, score threshold)
- Sortable table of top-20 ranked alerts with columns: rank, txid, BTC amount, input count, output count, anomaly score, reason
- Interactive pyvis subgraph visualization showing the selected transaction's local graph (tx node, input wallets, output wallets, one hop out)

---

## Planted Anomaly Patterns

### Pattern A: Peeling Chain

A wallet starts with ~100 BTC and repeatedly sends ~95% of its balance to the next address while retaining ~5% as change. This creates a chain of 10 transactions where each transaction has:

- 1 input (the previous change output)
- 2 outputs (forward amount ≈ 95%, change ≈ 5%)
- Very high output amount variance between the two outputs

**Detection**: The IsolationForest catches these via the `out_var` and `out_cv` features. The large disparity between the two output amounts makes the variance statistically extreme compared to normal transactions.

**Expected rank**: Top 10 (ranks 1, 3–9, 12)

### Pattern B: Common-Input-Ownership Cluster

20 transactions that all share the same 5 input addresses. In Bitcoin analysis, if multiple inputs appear in a single transaction, they are very likely controlled by the same entity (the common-input-ownership heuristic). The union-find algorithm in `graph.py` merges all 5 addresses into a single entity.

**Detection**: The union-find clustering in `graph.py` resolves these into a single entity, and the transactions themselves are flagged by IsolationForest due to their distinctive structural features (5 inputs, ~50 BTC total).

**Expected rank**: Ranks 10, 18–20+

### Pattern C: Statistically Unusual Transactions

Three subtypes:

| Subtype | Count | Characteristics |
|---------|-------|-----------------|
| Very large amounts | 6 | 50–500 BTC per transaction (10–100x normal) |
| Mixing patterns | 5 | 8–15 outputs with near-equal amounts (classic mixer behavior) |
| Dust storms | 4 | 20–40 inputs with tiny amounts, 1–2 outputs |

**Detection**: IsolationForest catches large amounts via `log_amount` deviation, mixing patterns via low `out_cv` with high `n_outputs`, and dust storms via high `n_inputs`.

---

## Feature Engineering

### Per-Transaction Features

| Feature | Formula | Purpose |
|---------|---------|---------|
| `amount` | Sum of input amounts | Total BTC flowing through the transaction |
| `log_amount` | `log1p(amount)` | Normalize heavy-tailed amount distribution |
| `n_inputs` | Count of input addresses | More inputs may indicate entity consolidation |
| `n_outputs` | Count of output addresses | More outputs may indicate mixing or distribution |
| `out_mean` | Mean of output amounts | Average output size |
| `out_var` | Variance of output amounts | High variance = unequal outputs (peeling) |
| `out_cv` | Coeff. of variation of outputs | Near-zero CV = equal outputs (mixing) |
| `mixing_score` | `(cv < 0.05) * n_outputs` | Binary signal: many equal outputs = mixer |

### IsolationForest Configuration

```python
IsolationForest(
    n_estimators=200,       # Number of isolation trees
    contamination=0.02,     # Expected proportion of anomalies
    random_state=42,        # Reproducibility
    n_jobs=-1               # Use all CPU cores
)
```

The model outputs `-1` for anomalies and `1` for normal points. The `score_samples()` method provides a continuous anomaly score (lower = more anomalous).

### Explanation Logic

For each top-20 anomaly, the engine compares each feature to the dataset mean ± 2 standard deviations. If a feature deviates beyond this threshold, a human-readable reason is generated:

- Amount deviation → "unusually high amount: X BTC (Yx dataset mean)"
- Input count deviation → "unusually many inputs: N (dataset avg: M)"
- Output count deviation → "unusually many outputs: N (dataset avg: M)"
- Low output CV with many outputs → "near-equal outputs suggest mixing"
- High output variance → "high output variance: V (dataset avg: A)"

---

## Live Feed

### Overview

`live_feed.py` provides a real-time data source that connects to the [Blockchain.info WebSocket API](https://www.blockchain.com/explorer/api) and streams live, unconfirmed Bitcoin transactions. Each transaction is enriched with synthetic network-layer metadata to maintain schema compatibility with the synthetic data pipeline.

### Features

- **Real-time streaming**: Connects to `wss://ws.blockchain.info/inv` and subscribes to `unconfirmed_sub`
- **Schema compatible**: Output matches `generate_data.py` format exactly — drop-in for the existing pipeline
- **Synthetic enrichment**: Generates `src_ip`, `dst_ip`, `src_port`, `dst_port`, `geo_country` for transactions that don't have IP information
- **Automatic reconnection**: Handles WebSocket disconnections with exponential backoff (1s → 60s max)
- **Progress reporting**: Prints each captured txid and running totals every 20 transactions
- **CSV append mode**: Continuously appends to `data/live_transactions.csv` without overwriting

### Live Feed Component Breakdown

| Step | Description |
|------|-------------|
| 1 | Connect to WebSocket and subscribe to unconfirmed transactions |
| 2 | Receive messages of shape `{"op": "utx", "x": {...}}` |
| 3 | Parse transaction object `x` — extract hash, time, inputs, outputs |
| 4 | Convert satoshis to BTC (divide by 100,000,000) |
| 5 | Generate synthetic network metadata (IPs, ports, country) |
| 6 | Append row to `data/live_transactions.csv` with correct schema |
| 7 | Print output and retry on disconnect |

### Data Flow

```
WebSocket (live txs)  →  live_feed.py  →  data/live_transactions.csv  ↑
                                              │
                                              │ (same schema as generate_data.py)
                                              ↓
                                    ingest.py / graph.py / detect.py / app.py
```

### Transaction Mapping

| Blockchain.info field | Our CSV column | Transformation |
|----------------------|----------------|----------------|
| `x.hash` | `txid` | Direct copy |
| `x.time` | `timestamp` | Unix epoch → ISO 8601 |
| `x.inputs[i].prev_out.addr` | `input_addresses` | Semicolon-joined list |
| `x.inputs[i].prev_out.value` | `input_amounts` | Satoshis → BTC, semicolon-joined |
| `x.out[i].addr` | `output_addresses` | Semicolon-joined, skip null |
| `x.out[i].value` | `output_amounts` | Satoshis → BTC, semicolon-joined |
| n/a | `src_ip` | Random IPv4 (1-223.x.x.x) |
| n/a | `dst_ip` | Random IPv4 (1-223.x.x.x) |
| n/a | `src_port` | Random ephemeral (1024-65535) |
| n/a | `dst_port` | Random ephemeral (1024-65535) |
| n/a | `geo_country` | Random from same distribution as `generate_data.py` |

### Usage

#### Standalone Streaming

```bash
# Run the live feed (keeps running until Ctrl+C)
python live_feed.py
```

Output example:
```
[live_feed] Starting live Bitcoin transaction feed...
[live_feed] Writing to data/live_transactions.csv
[live_feed] Press Ctrl+C to stop
[live_feed] Connected to wss://ws.blockchain.info/inv
[live_feed] Subscribed to unconfirmed transactions
[1] 05dbd2d6a6d6b0b788718954d76adb341c7180223b13e3bc73878109b6f61e82
[2] fc856e74ce87f51bd7368996f802ae63db57ee625928cb5f975148b728511e1d
[live_feed] Running total: 20 transactions captured
```

#### Combining Live with Synthetic Data

```bash
# Generate baseline synthetic dataset
python generate_data.py

# Append live transactions (append only, skip existing header)
tail -n +2 data/live_transactions.csv >> transactions.csv

# Run detection pipeline (works on combined data)
python detect.py

# Launch dashboard
streamlit run app.py
```

#### Processing Only Live Data

```bash
# Create a symlink or copy live data to expected location
ln -sf data/live_transactions.csv transactions.csv
python detect.py
streamlit run app.py
```

### Requirements

- `websockets` — Python WebSocket client library

Add to your dependencies:
```bash
pip install websockets
```

Or use the updated install command (includes all dependencies):
```bash
pip install pandas networkx scikit-learn streamlit pyvis websockets
```

### Limitations

- **No real IP/Location data**: Blockchain.info transactions don't carry network-layer metadata. All `src_ip`, `dst_ip`, `src_port`, `dst_port`, and `geo_country` fields are synthetically generated to match the distribution used in `generate_data.py`
- **Connection limits**: High-volume applications may need to add rate limiting or batching
- **Transaction format**: Some non-standard transactions (e.g., coinbase inputs with no previous output) may be skipped or partially parsed

---

## Installation

### Prerequisites

- Python 3.9 or later
- pip package manager

### Install Dependencies

```bash
pip install pandas networkx scikit-learn streamlit pyvis websockets
```

**Alternative**: If you prefer to pin exact versions, create a `requirements.txt`:

```
pandas
networkx
scikit-learn
streamlit
pyvis
```

Then install with:

```bash
pip install -r requirements.txt
```

### Verify Installation

```bash
python -c "import pandas; import networkx; import sklearn; import streamlit; import pyvis; print('All dependencies OK')"
```

---

## Usage

### Step 1: Generate Synthetic Data

```bash
python generate_data.py
```

**Expected output**:
```
Generating 2030 transactions...
  -> Wrote 2030 rows to transactions.csv
     Peel chain:    10 txs
     CIO cluster:  20 txs
     Unusual:       15 txs
     Normal:        1985 txs
Done.
```

This creates `transactions.csv` in the current directory.

### Step 2: Run Detection Pipeline

```bash
python detect.py
```

**Expected output**:
```
Loading transactions.csv...
Building transaction graph with CIO entity resolution...
Engineering transaction features...
Running IsolationForest...
Generating plain-English explanations for top 20...

TOP 10 ANOMALIES:
============================================================
Rank 1: txid=...  Amount: 0.05 BTC  Reason: high output variance: ...
...
Saved: top20_anomalies.csv, all_ranked.csv
Done.
```

This creates `top20_anomalies.csv`, `all_ranked.csv`, and `entity_map.pkl`.

### Step 3: Launch Dashboard

```bash
streamlit run app.py
```

The dashboard opens automatically in your browser at `http://localhost:8501`.

---

## Dashboard Guide

### Layout

```
┌─────────────────────────────────────────────────┐
│  Bitcoin Transaction Monitor                     │
│                                                  │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐        │
│  │ 3 metrics │ │  metrics │ │ metrics  │        │
│  └──────────┘ └──────────┘ └──────────┘        │
│                                                  │
│  ┌──────────────────────────────────────────┐    │
│  │  Top-20 Ranked Alerts (sortable table)   │    │
│  └──────────────────────────────────────────┘    │
│                                                  │
│  ┌──────────────────────────────────────────┐    │
│  │  Transaction Subgraph Explorer           │    │
│  │  [Interactive pyvis graph]               │    │
│  └──────────────────────────────────────────┘    │
└─────────────────────────────────────────────────┘
```

### Interacting with the Dashboard

1. **Summary Metrics** (top row): Shows total transaction count, number of anomalies flagged, and the score threshold for the top 20
2. **Top-20 Table** (middle): Click any column header to sort. Click a row to select it
3. **Subgraph Explorer** (bottom): After selecting a row, the local transaction graph renders interactively

### Reading the Subgraph

- **Blue box** = transaction node (shows total in/out BTC, input/output counts)
- **Green dots** = wallet nodes
- **Red arrows** = spends (wallet → transaction)
- **Blue arrows** = receives (transaction → wallet)
- **Hover** over any node for details
- **Drag** nodes to rearrange the layout
- **Physics toggle** on/off in the pyvis controls

---

## Output Files

| File | Description | Format |
|------|-------------|--------|
| `transactions.csv` | Raw synthetic dataset (~2030 rows) | CSV |
| `entity_map.pkl` | Address → entity_id mapping from CIO resolution | Pickle |
| `top20_anomalies.csv` | Ranked top-20 with plain-English explanations | CSV |
| `all_ranked.csv` | Full ranked list with IsolationForest scores | CSV |

### `top20_anomalies.csv` Columns

| Column | Description |
|--------|-------------|
| `rank` | 1 = most anomalous |
| `txid` | Transaction identifier |
| `amount` | Total BTC input amount |
| `n_inputs` | Number of input addresses |
| `n_outputs` | Number of output addresses |
| `if_score` | IsolationForest anomaly score (lower = more anomalous) |
| `anomaly_score` | -1 if flagged as anomaly, 1 if normal |
| `reason` | Plain-English explanation |

---

## File Reference

### `generate_data.py`

| Section | Description |
|---------|-------------|
| Config constants | `NUM_NORMAL`, `NUM_PEEL_CHAIN`, `NUM_CIO_TXS`, `NUM_UNUSUAL` |
| `rand_addr()` | Generate pseudo-Bitcoin address |
| `rand_ip()` | Generate random IPv4 address |
| `rand_port()` | Generate random port number |
| `rand_amount()` | Generate random BTC amount |
| `txid()` | Generate 64-char hex transaction ID |
| `make_normal_tx()` | Create a single normal transaction |
| `make_peel_chain()` | Create 10-hop peeling chain |
| `make_cio_cluster()` | Create 20 txs sharing 5 input addresses |
| `make_unusual_txs()` | Create 15 statistically unusual transactions |
| `write_csv()` | Write all transactions to CSV |
| `main()` | Orchestrate generation and write output |

### `ingest.py`

| Function | Description |
|----------|-------------|
| `load()` | Load CSV, parse semicolon fields, compute derived columns |

### `graph.py`

| Component | Description |
|-----------|-------------|
| `UnionFind` class | Union-find data structure for entity clustering |
| `build_graph(df)` | Build NetworkX DiGraph from DataFrame |
| `entity(addr)` | Resolve address to canonical entity ID |

### `detect.py`

| Function | Description |
|----------|-------------|
| `engineer_tx_features(df)` | Compute per-transaction feature matrix |
| `engineer_wallet_features(df, entity_map)` | Compute per-wallet features (metadata only) |
| `detect(df, X, feature_cols)` | Run IsolationForest, rank transactions |
| `explain(df_ranked, feature_cols)` | Generate plain-English reasons for top 20 |
| `main()` | Orchestrate full detection pipeline |

### `app.py`

| Function | Description |
|----------|-------------|
| `load_data()` | Cache-loaded top-20 and ranked data |
| `load_df()` | Load original DataFrame for graph building |
| `load_graph()` | Rebuild NetworkX graph from CSV |
| `make_subgraph(G, txid, radius)` | Extract ego graph around a transaction |
| `render_pyvis(subgraph)` | Convert NetworkX subgraph to pyvis HTML |

---

## Constraints & Design Decisions

### Out of Scope (Deliberately Excluded)

The following technologies and approaches were explicitly excluded from this prototype:

- ❌ DuckDB — no OLAP database integration
- ❌ Neo4j — no graph database (pure NetworkX in-memory)
- ❌ GNN / embeddings — no graph neural networks
- ❌ XML / JSON parsing — only CSV input
- ❌ GeoIP integration — no real geolocation lookup
- ❌ SHAP — no model explainability library

### Dependency Constraints

Only the following Python libraries are used:

- `pandas` — data manipulation
- `networkx` — graph construction and analysis
- `scikit-learn` — IsolationForest anomaly detection
- `streamlit` — web dashboard framework
- `pyvis` — interactive graph visualization

### Design Philosophy

- **Readability over cleverness**: Functions are named descriptively, logic is straightforward, comments explain the "why"
- **Thin but complete**: Each component does one thing well, with clear boundaries
- **Independently runnable**: Every script (`generate_data.py`, `detect.py`, `app.py`) can be run standalone
- **Extensible**: New features can be added by extending the feature engineering or detection functions

---

## Extending the Pipeline

### Adding New Anomaly Patterns

In `generate_data.py`, add a new `make_*_txs()` function following the existing pattern:

```python
def make_new_pattern():
    txs = []
    for i in range(NUM_NEW):
        # ... create transaction dict ...
        txs.append(tx)
    return txs
```

Then include it in `main()`:
```python
all_txs = normal_txs + peel_txs + cio_txs + unusual_txs + new_txs
```

### Adding New Features

In `detect.py`, `engineer_tx_features()`, add new columns to the DataFrame and feature_cols list:

```python
df['new_feature'] = ...  # compute feature
feature_cols = [..., 'new_feature']  # add to list
```

### Improving Explanations

In `detect.py`, `explain()`, add new condition checks:

```python
if row['new_feature'] > threshold:
    reasons.append(f"explanation text: {row['new_feature']:.4f}")
```

### Connecting to Real Data

Replace `generate_data.py` with a real data loader that produces the same DataFrame structure. The rest of the pipeline (`ingest.py`, `graph.py`, `detect.py`, `app.py`) will work unchanged as long as the DataFrame columns match.

---

## Troubleshooting

### Common Issues

| Problem | Diagnosis | Fix |
|---------|-----------|-----|
| `ModuleNotFoundError` | Missing dependency | Run `pip install pandas networkx scikit-learn streamlit pyvis websockets` |
| `FileNotFoundError: transactions.csv` | Data not generated | Run `python generate_data.py` first |
| `FileNotFoundError: entity_map.pkl` | Detection not run | Run `python detect.py` first |
| Dashboard shows empty table | Missing CSV files | Run full pipeline: `python generate_data.py && python detect.py` |
| Port 8501 already in use | Another Streamlit instance | `streamlit run app.py --server.port 8502` |
| `use_container_width` deprecation warning | Streamlit version mismatch | Update Streamlit: `pip install --upgrade streamlit` |

### Verifying Installation

```bash
# Check all dependencies
python -c "import pandas; import networkx; import sklearn; import streamlit; import pyvis; print('All dependencies OK')"

# Run a quick end-to-end test
python generate_data.py && python detect.py && echo "Pipeline OK"
```

---

## License & Attribution

This project was built for the **SIH 2026 hackathon** (problem statement: Bitcoin transaction monitoring).

**Built with**: Python 3, pandas, networkx, scikit-learn, streamlit, pyvis.

**Project structure**:
```
Bitcoin/
├── generate_data.py      # Synthetic data generator
├── ingest.py             # Data loader
├── graph.py              # Transaction graph builder
├── detect.py             # Anomaly detection engine
├── app.py                # Streamlit dashboard
├── README.md             # This file
├── transactions.csv      # Generated dataset (output)
├── top20_anomalies.csv   # Ranked alerts (output)
├── all_ranked.csv        # Full ranked list (output)
└── entity_map.pkl        # Address → entity mapping (output)
```
