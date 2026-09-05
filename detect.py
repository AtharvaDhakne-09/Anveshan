"""
detect.py
Engineers per-transaction features, runs IsolationForest to score anomalies,
ranks results, and generates plain-English reasons for the top 20.
"""

import pandas as pd
import numpy as np
from sklearn.ensemble import IsolationForest
import pickle
import json

def engineer_tx_features(df: pd.DataFrame) -> pd.DataFrame:
    """Compute features for each transaction row."""
    print("Engineering transaction features...")

    df = df.copy()

    # Amount features
    df['amount'] = df['total_in']                         # total BTC flowing
    df['log_amount'] = np.log1p(df['amount'])

    # Count features
    df['n_inputs'] = df['input_addresses'].apply(len)
    df['n_outputs'] = df['output_addresses'].apply(len)

    # Output amount distribution features
    def out_stats(amounts):
        if not amounts:
            return 0.0, 0.0, 1.0
        vals = [float(x) for x in amounts]
        m = np.mean(vals)
        v = np.var(vals) if len(vals) > 1 else 0.0
        cv = (np.std(vals) / m) if m > 0 else 0.0   # coefficient of variation
        return m, v, cv

    df['out_mean']   = df['output_amounts'].apply(lambda a: out_stats(a)[0])
    df['out_var']    = df['output_amounts'].apply(lambda a: out_stats(a)[1])
    df['out_cv']     = df['output_amounts'].apply(lambda a: out_stats(a)[2])

    # Mixing score: CV near 0 + many outputs = likely mixer
    # CV ~0 means equal outputs (classic mixing pattern)
    df['mixing_score'] = (df['out_cv'] < 0.05).astype(float) * df['n_outputs']

    # Feature matrix
    feature_cols = [
        'log_amount', 'n_inputs', 'n_outputs',
        'out_mean', 'out_var', 'out_cv', 'mixing_score'
    ]
    X = df[feature_cols].fillna(0).values

    print(f"  -> {len(feature_cols)} features: {feature_cols}")
    print(f"  -> Feature matrix shape: {X.shape}")
    return df, X, feature_cols

def engineer_wallet_features(df: pd.DataFrame, entity_map: dict) -> pd.DataFrame:
    """Per-wallet features for downstream use (not used in IF, but attached)."""
    print("Engineering wallet features (not used in IsolationForest this pass)...")
    # Keep wallet features as metadata — not fed to IsolationForest in this thin pass
    return df

def detect(df: pd.DataFrame, X, feature_cols) -> pd.DataFrame:
    print("Running IsolationForest...")
    iso = IsolationForest(
        n_estimators=200,
        contamination=0.02,   # expect ~2% anomalies
        random_state=42,
        n_jobs=-1
    )
    df = df.copy()
    df['anomaly_score'] = iso.fit_predict(X)       # -1 = anomaly, 1 = normal
    df['if_score'] = iso.score_samples(X)           # lower = more anomalous

    # Rank by score (lower = more anomalous)
    df_ranked = df.sort_values('if_score').reset_index(drop=True)
    df_ranked['rank'] = range(1, len(df_ranked) + 1)

    n_anomalies = (df['anomaly_score'] == -1).sum()
    print(f"  -> IsolationForest flagged {n_anomalies} anomalies (contamination=0.02)")
    return df_ranked

def explain(df_ranked: pd.DataFrame, feature_cols: list) -> pd.DataFrame:
    """For each of the top-20 anomalies, generate a plain-English reason."""
    print("Generating plain-English explanations for top 20...")

    # Compute dataset means/stds for feature comparison
    means = {col: df_ranked[col].mean() for col in feature_cols}
    stds  = {col: df_ranked[col].std() for col in feature_cols}

    def make_reason(row):
        reasons = []
        # Check amount
        amt = row.get('log_amount', 0)
        m, s = means.get('log_amount', 1), stds.get('log_amount', 1)
        if s > 0 and abs(amt - m) > 2 * s:
            ratio = row.get('amount', 0) / max(means.get('log_amount', 1), 0.001)
            if row.get('amount', 0) > means.get('amount', df_ranked['amount'].mean()):
                reasons.append(f"unusually high amount: {row['amount']:.2f} BTC "
                               f"({row['amount']/max(means.get('amount',1),0.001):.1f}x dataset mean)")

        # Check input count
        ni = row.get('n_inputs', 0)
        if ni > means.get('n_inputs', 1) + 2 * stds.get('n_inputs', 1):
            reasons.append(f"unusually many inputs: {ni} "
                           f"(dataset avg: {means.get('n_inputs', 0):.1f})")

        # Check output count / mixing
        no = row.get('n_outputs', 0)
        if no > means.get('n_outputs', 1) + 2 * stds.get('n_outputs', 1):
            reasons.append(f"unusually many outputs: {no} "
                           f"(dataset avg: {means.get('n_outputs', 0):.1f})")

        cv = row.get('out_cv', 1)
        if cv < 0.05 and no >= 6:
            reasons.append(f"near-equal outputs suggest mixing: {no} outputs, "
                           f"CV={cv:.3f}")

        out_var = row.get('out_var', 0)
        if out_var > means.get('out_var', 0) + 2 * stds.get('out_var', 1):
            reasons.append(f"high output variance: {out_var:.4f} "
                           f"(dataset avg: {means.get('out_var', 0):.4f})")

        if not reasons:
            reasons.append(f"low IsolationForest score: {row['if_score']:.4f}")

        return ' | '.join(reasons)

    top20 = df_ranked.head(20).copy()
    top20['reason'] = top20.apply(make_reason, axis=1)

    # Select display columns
    display_cols = ['rank', 'txid', 'amount', 'n_inputs', 'n_outputs',
                   'if_score', 'anomaly_score', 'reason']
    display_cols = [c for c in display_cols if c in top20.columns]

    print(f"  -> Top anomaly txid: {top20.iloc[0]['txid']}")
    print(f"  -> Top anomaly reason: {top20.iloc[0]['reason'][:120]}")
    return top20[display_cols]

def main():
    from ingest import load
    from graph import build_graph

    df = load()
    G = build_graph(df)

    # Load entity map from graph.py
    with open('entity_map.pkl', 'rb') as f:
        entity_map, _ = pickle.load(f)

    df_feat, X, feature_cols = engineer_tx_features(df)
    engineer_wallet_features(df_feat, entity_map)
    df_ranked = detect(df_feat, X, feature_cols)
    top20 = explain(df_ranked, feature_cols)

    # Save results
    top20.to_csv('top20_anomalies.csv', index=False)
    df_ranked.to_csv('all_ranked.csv', index=False)

    print(f"\n{'='*60}")
    print("TOP 10 ANOMALIES:")
    print(f"{'='*60}")
    for i, row in top20.head(10).iterrows():
        print(f"\nRank {row['rank']}: txid={row['txid']}")
        print(f"  Amount: {row['amount']:.4f} BTC")
        print(f"  Inputs: {row['n_inputs']}  Outputs: {row['n_outputs']}")
        print(f"  IF Score: {row['if_score']:.4f}")
        print(f"  Reason: {row['reason']}")

    print(f"\n{'='*60}")
    print("Saved: top20_anomalies.csv, all_ranked.csv")
    print("Done.")

if __name__ == '__main__':
    main()
