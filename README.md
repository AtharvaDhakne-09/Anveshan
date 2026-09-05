# Bitcoin Transaction Monitor — SIH 2026 Hackathon Prototype

A thin but complete end-to-end pipeline for detecting anomalous Bitcoin-style
transactions using IsolationForest anomaly scoring on synthesized data.

## Install dependencies

```bash
pip install pandas networkx scikit-learn streamlit pyvis
```

## Run the pipeline

```bash
# Step 1: Generate ~2000 synthetic transactions with planted anomalies
python generate_data.py

# Step 2: Build the transaction graph and run anomaly detection
python detect.py

# Step 3: Launch the interactive dashboard
streamlit run app.py
```

## What the pipeline does

| Script | Role |
|--------|------|
| `generate_data.py` | Creates `transactions.csv` (~2000 rows) with 3 planted anomaly patterns |
| `ingest.py` | Loads CSV, parses semicolon-separated fields into lists |
| `graph.py` | Builds a NetworkX directed graph; applies common-input-ownership (CIO) via union-find |
| `detect.py` | Engineers features, runs IsolationForest, ranks top-20 with plain-English reasons |
| `app.py` | Streamlit dashboard: ranked alerts table + pyvis subgraph viewer |

## Planted anomaly patterns

1. **Peeled chain** — 10-hop wallet that repeatedly forwards ~95% of value (classic
   Bitcoin privacy technique); detectable by repeated high-ratio forwarding pattern
2. **Common-input-ownership cluster** — 20 transactions sharing the same 5 input
   addresses; detected by union-find entity resolution
3. **Statistically unusual transactions** — 15 transactions that are either very large
   (50–500 BTC), have many equal-value outputs (mixing pattern), or unusually high
   input counts (dust storm)

## Output files

- `transactions.csv` — raw synthetic dataset
- `entity_map.pkl` — address → entity_id mapping from CIO resolution
- `top20_anomalies.csv` — ranked top-20 with plain-English explanations
- `all_ranked.csv` — full ranked list with IsolationForest scores
