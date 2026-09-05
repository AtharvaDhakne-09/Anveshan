"""
app.py
Streamlit single-page dashboard showing:
  - Sortable table of top-20 ranked anomalies
  - Pyvis subgraph visualization for the selected transaction
"""

import streamlit as st
import pandas as pd
import networkx as nx
import pickle
from pathlib import Path

st.set_page_config(page_title="Bitcoin TX Monitor", layout="wide")

# ---------------------------------------------------------------------------
# Load data (cached)
# ---------------------------------------------------------------------------
@st.cache_data
def load_data():
    top20 = pd.read_csv('top20_anomalies.csv')
    all_ranked = pd.read_csv('all_ranked.csv')
    with open('entity_map.pkl', 'rb') as f:
        entity_map, _ = pickle.load(f)
    return top20, all_ranked, entity_map

@st.cache_data
def load_df():
    """Reload original df for graph building."""
    import sys
    sys.path.insert(0, '.')
    from ingest import load
    return load()

@st.cache_data
def load_graph():
    df = load_df()
    G = nx.DiGraph()
    for _, row in df.iterrows():
        txid = row['txid']
        G.add_node(txid, ntype='tx',
                   total_in=row['total_in'],
                   total_out=row['total_out'],
                   n_inputs=row['n_inputs'],
                   n_outputs=row['n_outputs'],
                   timestamp=row['timestamp'])
        for a in row['input_addresses']:
            if not G.has_node(a):
                G.add_node(a, ntype='wallet')
            G.add_edge(a, txid, etype='spends')
        for a in row['output_addresses']:
            if not G.has_node(a):
                G.add_node(a, ntype='wallet')
            G.add_edge(txid, a, etype='receives')
    return G

def make_subgraph(G: nx.DiGraph, txid: str, radius: int = 1):
    """Extract ego subgraph around txid: tx + input wallets + output wallets + 1-hop."""
    nodes = {txid}
    # Add direct neighbours
    nodes.update(G.predecessors(txid))   # input wallets
    nodes.update(G.successors(txid))     # output wallets
    # One more hop from wallets
    for n in list(nodes):
        nodes.update(G.predecessors(n))
        nodes.update(G.successors(n))
    subgraph = G.subgraph(nodes).copy()

    # Label wallets that are WALLET_PEEL_* or WALLET_CIO_* for visibility
    for node in subgraph.nodes():
        d = subgraph.nodes[node]
        if d.get('ntype') == 'wallet' and 'WALLET' in str(node):
            d['label'] = str(node)[:20]
        elif d.get('ntype') == 'tx':
            d['label'] = str(node)[:12] + '...'

    return subgraph

def render_pyvis(subgraph: nx.DiGraph):
    """Render a NetworkX subgraph using pyvis, return HTML string."""
    from pyvis.network import Network
    import tempfile, os

    net = Network(height='420px', width='100%', directed=True,
                 bgcolor='#0d1117', font_color='white', notebook=False)
    net.toggle_physics(True)

    for node, data in subgraph.nodes(data=True):
        ntype = data.get('ntype', 'unknown')
        if ntype == 'tx':
            color = '#58a6ff'
            shape = 'box'
            title = (f"TX: {node}\n"
                     f"In: {data.get('total_in', 0):.4f} BTC\n"
                     f"Out: {data.get('total_out', 0):.4f} BTC\n"
                     f"Inputs: {data.get('n_inputs', 0)}  "
                     f"Outputs: {data.get('n_outputs', 0)}")
        else:
            color = '#3fb950'
            shape = 'dot'
            title = f"Wallet: {node}"

        net.add_node(node, label=data.get('label', node[:10]),
                     color=color, shape=shape, title=title)

    for src, dst, edata in subgraph.edges(data=True):
        etype = edata.get('etype', '')
        color = '#ff7b72' if etype == 'spends' else '#79c0ff'
        net.add_edge(src, dst, color=color, arrows='to')

    html = net.generate_html()
    return html

# ---------------------------------------------------------------------------
# UI
# ---------------------------------------------------------------------------
st.title("Bitcoin Transaction Monitor")
st.markdown("Anomaly detection via IsolationForest on synthesized Bitcoin transactions. "
            "Select a row to inspect its local subgraph.")

top20, all_ranked, entity_map = load_data()

# Summary stats
col1, col2, col3 = st.columns(3)
col1.metric("Total Transactions", len(all_ranked))
col2.metric("Anomalies Flagged", int((all_ranked['anomaly_score'] == -1).sum()))
col3.metric("Top-20 Alert Threshold", f"{all_ranked.iloc[19]['if_score']:.4f}")

st.markdown("---")

# Selected row
st.subheader("Top-20 Ranked Alerts")
with st.expander("Show column descriptions", expanded=False):
    st.markdown("""
    - **rank**: 1 = most anomalous
    - **txid**: transaction identifier
    - **amount**: total BTC input amount
    - **n_inputs / n_outputs**: number of input/output addresses
    - **if_score**: IsolationForest anomaly score (lower = more anomalous)
    - **reason**: plain-English explanation of why this tx scored high
    """)

selected = st.dataframe(
    top20[['rank', 'txid', 'amount', 'n_inputs', 'n_outputs', 'if_score', 'reason']],
    use_container_width=True,
    hide_index=True,
    on_select='rerun',
    selection_mode='single-row'
)

# Subgraph panel
st.subheader("Transaction Subgraph Explorer")

if selected['selection']['rows']:
    sel_idx = selected['selection']['rows'][0]
    sel_row = top20.iloc[sel_idx]
    txid = sel_row['txid']
    st.info(f"**Selected:** Rank {sel_row['rank']} — `{txid}`")
    st.caption(f"Reason: {sel_row['reason']}")

    G = load_graph()
    if txid in G:
        subg = make_subgraph(G, txid)
        st.caption(f"Subgraph: {subg.number_of_nodes()} nodes, {subg.number_of_edges()} edges")
        html = render_pyvis(subg)
        st.components.v1.html(html, height=450, scrolling=True)
    else:
        st.warning(f"txid `{txid}` not found in graph — run detect.py first.")
else:
    st.info("Select a row above to inspect its transaction subgraph.")
    st.caption("The subgraph shows the transaction (blue box), its input wallets (green dots, left), "
               "and output wallets (green dots, right). Red arrows = spends, blue arrows = receives.")
