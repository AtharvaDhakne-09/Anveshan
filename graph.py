"""
graph.py
Builds a NetworkX directed graph from the transaction DataFrame:
  - Wallet nodes (entity_id attached)
  - Transaction nodes
  - Edges: wallet -> tx (input side), tx -> wallet (output side)
Implements common-input-ownership (CIO) via union-find so addresses that
appear together as inputs on the same tx merge into one entity.
"""

import pandas as pd
import networkx as nx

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

def build_graph(df: pd.DataFrame) -> nx.DiGraph:
    print("Building transaction graph with CIO entity resolution...")

    # Step 1: Union-Find pass — merge addresses that co-appear as inputs on any tx
    uf = UnionFind()
    for _, row in df.iterrows():
        addrs = row['input_addresses']
        if len(addrs) > 1:
            first = addrs[0]
            for a in addrs[1:]:
                uf.union(first, a)

    # Canonical entity label
    entity_map = {}
    def entity(addr):
        if addr not in entity_map:
            entity_map[addr] = uf.find(addr)
        return entity_map[addr]

    # Step 2: Build directed graph
    G = nx.DiGraph()

    for _, row in df.iterrows():
        txid = row['txid']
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

    n_wallets = sum(1 for _, d in G.nodes(data=True) if d.get('ntype') == 'wallet')
    n_txs = sum(1 for _, d in G.nodes(data=True) if d.get('ntype') == 'tx')
    print(f"  -> {n_wallets} wallet entities, {n_txs} transaction nodes")
    print(f"  -> {G.number_of_edges()} edges")
    print(f"  -> Unique entities: {len(entity_map)}")

    # Save entity map for use in detect.py
    import pickle
    with open('entity_map.pkl', 'wb') as f:
        pickle.dump((dict(entity_map), uf), f)
    print("  -> Saved entity_map.pkl")
    print("Done.")
    return G

if __name__ == '__main__':
    import sys
    sys.path.insert(0, '.')
    from ingest import load
    df = load()
    G = build_graph(df)
    print(f"Graph stats: {nx.info(G)}")
