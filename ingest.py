"""
ingest.py
Loads transactions.csv into a pandas DataFrame and parses
semicolon-separated address/amount fields into Python lists.
"""

import pandas as pd

CSV_FILE = 'transactions.csv'

def load():
    print(f"Loading {CSV_FILE}...")
    df = pd.read_csv(CSV_FILE)

    # Parse semicolon-separated fields into lists
    for col in ['input_addresses', 'output_addresses', 'input_amounts', 'output_amounts']:
        df[col] = df[col].fillna('').apply(lambda s: s.split(';') if s else [])

    # Convert numeric amount columns (sum of lists)
    df['total_in'] = df['input_amounts'].apply(
        lambda lst: sum(float(x) for x in lst) if lst else 0.0
    )
    df['total_out'] = df['output_amounts'].apply(
        lambda lst: sum(float(x) for x in lst) if lst else 0.0
    )
    df['n_inputs'] = df['input_addresses'].apply(len)
    df['n_outputs'] = df['output_addresses'].apply(len)

    print(f"  -> Loaded {len(df)} transactions")
    print(f"  -> Columns: {list(df.columns)}")
    print(f"  -> total_in range: [{df['total_in'].min():.4f}, {df['total_in'].max():.4f}]")
    print(f"  -> total_out range: [{df['total_out'].min():.4f}, {df['total_out'].max():.4f}]")
    print("Done.")
    return df

if __name__ == '__main__':
    df = load()
    print(df.head(3).to_string())
