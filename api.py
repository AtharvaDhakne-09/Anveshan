"""
FastAPI wrapper for Bitcoin transaction monitoring pipeline.
Provides REST endpoints to access pipeline outputs without modifying existing code.
"""

import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import pandas as pd
import networkx as nx
import pickle

app = FastAPI(title="Bitcoin Transaction Monitoring API", version="1.0.0")

# Enable CORS for localhost (frontend development)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Cache for graph to avoid rebuilding on every request
_graph_cache = None


def load_csv_stripped(filename):
    """Load a CSV and strip trailing whitespace from column names."""
    df = pd.read_csv(filename)
    df.columns = df.columns.str.strip()
    return df


def build_graph_from_csv(df: pd.DataFrame) -> nx.DiGraph:
    """
    Build a NetworkX directed graph from transaction DataFrame.
    Mirrors graph.py logic but loads CSV directly with column name fix.
    """
    # Union-Find for CIO clustering
    class UnionFind:
        def __init__(self):
            self.parent = {}

        def find(self, x):
            if x not in self.parent:
                self.parent[x] = x
            if self.parent[x] != x:
                self.parent[x] = self.find(self.parent[x])
            return self.parent[x]

        def union(self, x, y):
            px, py = self.find(x), self.find(y)
            if px != py:
                self.parent[px] = py

    # Parse semicolon-separated fields
    for col in ['input_addresses', 'output_addresses', 'input_amounts', 'output_amounts']:
        df = df.copy()
        df[col] = df[col].fillna('').apply(lambda s: s.split(';') if s else [])

    # Compute derived fields
    df['total_in'] = df['input_amounts'].apply(
        lambda lst: sum(float(x) for x in lst) if lst else 0.0
    )
    df['total_out'] = df['output_amounts'].apply(
        lambda lst: sum(float(x) for x in lst) if lst else 0.0
    )
    df['n_inputs'] = df['input_addresses'].apply(len)
    df['n_outputs'] = df['output_addresses'].apply(len)

    # Union-Find pass — merge addresses that co-appear as inputs on any tx
    uf = UnionFind()
    for _, row in df.iterrows():
        addrs = row['input_addresses']
        if len(addrs) > 1:
            first = str(addrs[0]).strip()
            for a in addrs[1:]:
                uf.union(first, str(a).strip())

    # Canonical entity label
    entity_map = {}

    def entity(addr):
        addr_str = str(addr).strip()
        if addr_str not in entity_map:
            entity_map[addr_str] = uf.find(addr_str)
        return entity_map[addr_str]

    # Build directed graph
    G = nx.DiGraph()

    for _, row in df.iterrows():
        txid = str(row['txid']).strip()
        entity_ids = [entity(a) for a in row['input_addresses']]
        out_entities = [entity(a) for a in row['output_addresses']]

        # Node for the transaction
        G.add_node(txid,
                   ntype='tx',
                   total_in=row['total_in'],
                   total_out=row['total_out'],
                   n_inputs=row['n_inputs'],
                   n_outputs=row['n_outputs'],
                   timestamp=row['timestamp'])

        # Input edges: wallet_entity -> tx
        for eid in entity_ids:
            if not G.has_node(eid):
                G.add_node(eid, ntype='wallet', entity_id=eid)
            G.add_edge(eid, txid, etype='spends')

        # Output edges: tx -> wallet_entity
        for eid in out_entities:
            if not G.has_node(eid):
                G.add_node(eid, ntype='wallet', entity_id=eid)
            G.add_edge(txid, eid, etype='receives')

    # Count transactions per entity
    entity_tx_count = {}
    for _, row in df.iterrows():
        for a in row['input_addresses']:
            e = entity(a)
            entity_tx_count[e] = entity_tx_count.get(e, 0) + 1

    # Annotate wallet nodes
    for node, data in G.nodes(data=True):
        if data.get('ntype') == 'wallet':
            eid = data.get('entity_id', node)
            data['tx_count'] = entity_tx_count.get(eid, 0)

    return G


def load_graph():
    """Load and cache the NetworkX graph."""
    global _graph_cache
    if _graph_cache is None:
        if os.path.exists('transactions.csv'):
            df = load_csv_stripped('transactions.csv')
            _graph_cache = build_graph_from_csv(df)
        else:
            _graph_cache = nx.DiGraph()
    return _graph_cache


def _make_reason(row, means, stds):
    """Plain-English explanation mirroring detect.explain() logic."""
    reasons = []
    amt = row.get('log_amount', 0)
    m, s = means.get('log_amount', 1), stds.get('log_amount', 1)
    if s > 0 and abs(amt - m) > 2 * s:
        if row.get('amount', 0) > means.get('amount', 0):
            reasons.append(
                f"unusually high amount: {row['amount']:.2f} BTC "
                f"({row['amount'] / max(means.get('amount', 1), 0.001):.1f}x dataset mean)"
            )
    ni = row.get('n_inputs', 0)
    if ni > means.get('n_inputs', 1) + 2 * stds.get('n_inputs', 1):
        reasons.append(f"unusually many inputs: {ni} (dataset avg: {means.get('n_inputs', 0):.1f})")
    no = row.get('n_outputs', 0)
    if no > means.get('n_outputs', 1) + 2 * stds.get('n_outputs', 1):
        reasons.append(f"unusually many outputs: {no} (dataset avg: {means.get('n_outputs', 0):.1f})")
    cv = row.get('out_cv', 1)
    if cv < 0.05 and no >= 6:
        reasons.append(f"near-equal outputs suggest mixing: {no} outputs, CV={cv:.3f}")
    out_var = row.get('out_var', 0)
    if out_var > means.get('out_var', 0) + 2 * stds.get('out_var', 1):
        reasons.append(f"high output variance: {out_var:.4f} (dataset avg: {means.get('out_var', 0):.4f})")
    if not reasons:
        reasons.append(f"low IsolationForest score: {row['if_score']:.4f}")
    return ' | '.join(reasons)


@app.get("/alerts")
async def get_alerts():
    """
    Get the ranked alert list (top 20 anomalies with explanations)
    Returns data from top20_anomalies.csv
    """
    try:
        if os.path.exists('top20_anomalies.csv'):
            df = load_csv_stripped('top20_anomalies.csv')
            return df.to_dict(orient='records')
        else:
            return {"error": "top20_anomalies.csv not found. Run detect.py first."}
    except Exception as e:
        return {"error": f"Failed to load alerts: {str(e)}"}


@app.get("/alerts/all")
async def get_alerts_all():
    """
    Get ALL flagged anomalies (anomaly_score == -1) with plain-English
    reasons, from all_ranked.csv. Same row shape as /alerts.
    """
    try:
        if not os.path.exists('all_ranked.csv'):
            return {"error": "all_ranked.csv not found. Run detect.py first."}
        df = load_csv_stripped('all_ranked.csv')
        feature_cols = ['log_amount', 'n_inputs', 'n_outputs',
                        'out_mean', 'out_var', 'out_cv', 'mixing_score']
        means = {c: df[c].mean() for c in feature_cols if c in df.columns}
        stds = {c: df[c].std() for c in feature_cols if c in df.columns}

        flagged = df[df['anomaly_score'] == -1].copy()
        flagged = flagged.sort_values('rank')
        flagged['reason'] = flagged.apply(
            lambda r: _make_reason(r, means, stds), axis=1
        )

        display_cols = ['rank', 'txid', 'amount', 'n_inputs', 'n_outputs',
                       'if_score', 'anomaly_score', 'reason']
        display_cols = [c for c in display_cols if c in flagged.columns]
        return flagged[display_cols].to_dict(orient='records')
    except Exception as e:
        return {"error": f"Failed to load all alerts: {str(e)}"}


@app.get("/graph")
async def get_graph(limit: int = 200):
    """
    Get the current NetworkX graph as JSON
    Returns nodes and edges with proper typing.
    Limits to top N transactions to keep payload manageable.
    """
    try:
        G = load_graph()

        # Separate tx nodes and wallet nodes
        tx_nodes = [(n, d) for n, d in G.nodes(data=True) if d.get('ntype') == 'tx']

        # Limit tx nodes
        if len(tx_nodes) > limit:
            tx_nodes = tx_nodes[:limit]

        # Build set of included tx IDs
        included_ids = set(str(n).strip() for n, _ in tx_nodes)

        # Add only wallets that are connected to the included txs (not all wallets)
        for txid, _ in tx_nodes:
            for neighbor in list(G.predecessors(txid)) + list(G.successors(txid)):
                clean = str(neighbor).strip()
                included_ids.add(clean)

        nodes = []
        for node_id, node_data in G.nodes(data=True):
            clean_id = str(node_id).strip()
            if clean_id not in included_ids:
                continue

            node_type = node_data.get('ntype', 'unknown')
            node_info = {
                "id": clean_id,
                "type": node_type,
            }

            # Add entity_id for wallet nodes
            if node_type == 'wallet':
                node_info["entity_id"] = str(node_data.get('entity_id', node_id)).strip()

            # Add transaction-specific fields
            if node_type == 'tx':
                node_info.update({
                    "total_in": node_data.get('total_in', 0),
                    "total_out": node_data.get('total_out', 0),
                    "n_inputs": node_data.get('n_inputs', 0),
                    "n_outputs": node_data.get('n_outputs', 0),
                    "timestamp": str(node_data.get('timestamp', '')).strip()
                })

            nodes.append(node_info)

        edges = []
        for source, target, edge_data in G.edges(data=True):
            s, t = str(source).strip(), str(target).strip()
            if s in included_ids and t in included_ids:
                edges.append({
                    "source": s,
                    "target": t,
                    "type": edge_data.get('etype', 'unknown')
                })

        return {
            "nodes": nodes,
            "edges": edges
        }
    except Exception as e:
        return {"error": f"Failed to load graph: {str(e)}"}


def graph_to_json(G, included_ids, node_type='base'):
    """Serialize a subset of the graph to the nodes/edges JSON shape."""
    nodes = []
    for node_id, node_data in G.nodes(data=True):
        clean_id = str(node_id).strip()
        if clean_id not in included_ids:
            continue

        node_type_local = node_data.get('ntype', 'unknown')
        node_info = {
            "id": clean_id,
            "type": node_type_local,
            "live": node_type == 'live',
        }

        if node_type_local == 'wallet':
            node_info["entity_id"] = str(node_data.get('entity_id', node_id)).strip()

        if node_type_local == 'tx':
            node_info.update({
                "total_in": node_data.get('total_in', 0),
                "total_out": node_data.get('total_out', 0),
                "n_inputs": node_data.get('n_inputs', 0),
                "n_outputs": node_data.get('n_outputs', 0),
                "timestamp": str(node_data.get('timestamp', '')).strip()
            })

        nodes.append(node_info)

    edges = []
    for source, target, edge_data in G.edges(data=True):
        s, t = str(source).strip(), str(target).strip()
        if s in included_ids and t in included_ids:
            edges.append({
                "source": s,
                "target": t,
                "type": edge_data.get('etype', 'unknown')
            })

    return {"nodes": nodes, "edges": edges}


@app.get("/graph/live")
async def get_live_graph(limit: int = 100):
    """
    Build a graph from the most recent live-feed transactions in
    data/live_transactions.csv. Every returned node is tagged live=true.
    """
    try:
        live_feed_path = "data/live_transactions.csv"
        if not os.path.exists(live_feed_path):
            return {"error": "data/live_transactions.csv not found. Run live_feed.py first."}

        df = load_csv_stripped(live_feed_path).tail(limit)
        G = build_graph_from_csv(df)

        included_ids = set()
        tx_ids = [str(n).strip() for n, d in G.nodes(data=True) if d.get('ntype') == 'tx']
        for txid in tx_ids:
            included_ids.add(txid)
            for neighbor in list(G.predecessors(txid)) + list(G.successors(txid)):
                included_ids.add(str(neighbor).strip())

        return graph_to_json(G, included_ids, node_type='live')
    except Exception as e:
        return {"error": f"Failed to load live graph: {str(e)}"}


@app.get("/graph/live/subgraph/{node_id}")
async def get_live_subgraph(node_id: str, radius: int = 2):
    """
    Get a subgraph centered on a node (tx or wallet) built from the
    most recent live-feed transactions. For wallet centers, the wallet's
    own transactions plus 1-hop transactions are seeded, then radius
    expands outward.
    """
    try:
        live_feed_path = "data/live_transactions.csv"
        if not os.path.exists(live_feed_path):
            return {"error": "data/live_transactions.csv not found. Run live_feed.py first."}

        # Cap at the most recent 1000 txs (matches the live view) for speed
        df = load_csv_stripped(live_feed_path).tail(1000)
        G = build_graph_from_csv(df)
        clean_id = node_id.strip()

        if not G.has_node(clean_id):
            return {"error": f"Node {node_id} not found in live graph."}

        target = clean_id
        seed = {clean_id}
        if G.nodes[clean_id].get('ntype') == 'wallet':
            # Wallet center: include its own txs as seeds, expand 1 extra hop
            tx_seeds = set(list(G.predecessors(clean_id)) + list(G.successors(clean_id)))
            tx_seeds = {str(n).strip() for n in tx_seeds if G.nodes[n].get('ntype') == 'tx'}
            seed = tx_seeds
            radius = radius + 1

        included_ids = set(str(n).strip() for n in seed)
        current_frontier = seed
        for _ in range(radius):
            next_frontier = set()
            for n in current_frontier:
                if G.has_node(n):
                    next_frontier.update(G.predecessors(n))
                    next_frontier.update(G.successors(n))
            included_ids.update(str(x).strip() for x in next_frontier)
            current_frontier = next_frontier

        included_ids.add(clean_id)
        return graph_to_json(G, included_ids, node_type='live') | {"center": clean_id}
    except Exception as e:
        return {"error": f"Failed to load live subgraph: {str(e)}"}


@app.get("/graph/subgraph/{txid}")
async def get_subgraph(txid: str, radius: int = 2):
    """
    Get a subgraph centered on a specific transaction.
    Useful for detailed inspection when a user selects an alert.
    """
    try:
        G = load_graph()
        clean_txid = txid.strip()

        # Find the actual node ID (may have leading/trailing whitespace from CSV)
        target_node = None
        for n in G.nodes():
            if G.nodes[n].get('ntype') == 'tx' and str(n).strip() == clean_txid:
                target_node = n
                break

        if target_node is None:
            return {"error": f"Transaction {txid} not found in graph."}

        # Collect nodes within radius
        included_ids = {clean_txid}
        current_frontier = {target_node}

        for _ in range(radius):
            next_frontier = set()
            for node in current_frontier:
                next_frontier.update(G.predecessors(node))
                next_frontier.update(G.successors(node))
            included_ids.update(str(n).strip() for n in next_frontier)
            current_frontier = next_frontier

        nodes = []
        for node_id, node_data in G.nodes(data=True):
            clean_id = str(node_id).strip()
            if clean_id not in included_ids:
                continue

            node_type = node_data.get('ntype', 'unknown')
            node_info = {
                "id": clean_id,
                "type": node_type,
            }

            if node_type == 'wallet':
                node_info["entity_id"] = str(node_data.get('entity_id', node_id)).strip()

            if node_type == 'tx':
                node_info.update({
                    "total_in": node_data.get('total_in', 0),
                    "total_out": node_data.get('total_out', 0),
                    "n_inputs": node_data.get('n_inputs', 0),
                    "n_outputs": node_data.get('n_outputs', 0),
                    "timestamp": str(node_data.get('timestamp', '')).strip()
                })

            nodes.append(node_info)

        edges = []
        for source, target, edge_data in G.edges(data=True):
            s, t = str(source).strip(), str(target).strip()
            if s in included_ids and t in included_ids:
                edges.append({
                    "source": s,
                    "target": t,
                    "type": edge_data.get('etype', 'unknown')
                })

        return {
            "nodes": nodes,
            "edges": edges,
            "center": clean_txid
        }
    except Exception as e:
        return {"error": f"Failed to load subgraph: {str(e)}"}


@app.get("/feed/recent")
async def get_feed_recent(limit: int = 100):
    """
    Get the last N rows from the live feed CSV
    Defaults to 100 rows.
    """
    try:
        live_feed_path = "data/live_transactions.csv"
        if os.path.exists(live_feed_path):
            df = load_csv_stripped(live_feed_path)
            recent_df = df.tail(limit)
            return recent_df.to_dict(orient='records')
        else:
            return {"error": "Live feed CSV not found. Run live_feed.py first."}
    except Exception as e:
        return {"error": f"Failed to load feed: {str(e)}"}


@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy", "service": "Bitcoin Transaction Monitoring API"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
