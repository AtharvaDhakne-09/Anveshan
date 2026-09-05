"""
generate_data.py
Generates ~2000 synthetic Bitcoin-style transactions with 3 planted anomaly patterns:
  a) Peeled chain: 8+ hops of ~95% forwarding
  b) Common-input cluster: 15+ txs sharing inputs (detectable via CIO)
  c) 10-15 statistically unusual txs (very large or mixing-pattern)
"""

import csv
import random
import hashlib
from datetime import datetime, timedelta

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
NUM_NORMAL = 1985          # normal transactions
NUM_PEEL_CHAIN = 10       # transactions in the peeling chain (10 hops)
NUM_CIO_TXS = 20         # transactions sharing inputs (CIO cluster)
NUM_UNUSUAL = 15          # statistically unusual transactions
TOTAL = NUM_NORMAL + NUM_PEEL_CHAIN + NUM_CIO_TXS + NUM_UNUSUAL  # ~2030

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def rand_addr():
    """Generate a pseudo-Bitcoin address (26-35 chars, alphanumeric)."""
    h = hashlib.sha256(bytes(random.getrandbits(8) for _ in range(16))).hexdigest()[:34]
    return random.choice(['1', '3', 'bc1']) + h[:random.randint(24, 32)]

def rand_ip():
    return f"{random.randint(1,223)}.{random.randint(0,255)}.{random.randint(0,255)}.{random.randint(1,254)}"

def rand_port():
    return random.randint(1024, 65535)

def rand_amount(mean=5.0, std=3.0):
    """Normal-ish BTC amount; floor at 0.0001."""
    return max(0.0001, random.gauss(mean, std))

def txid():
    return hashlib.sha256(bytes(random.getrandbits(8) for _ in range(32))).hexdigest()[:64]

COUNTRIES = ['US', 'DE', 'JP', 'RU', 'CN', 'BR', 'IN', 'GB', 'FR', 'CA', 'AU', 'NG', 'KR']

# ---------------------------------------------------------------------------
# Normal transactions
# ---------------------------------------------------------------------------
def make_normal_tx():
    n_in = random.choices([1, 2, 3], weights=[0.6, 0.25, 0.15])[0]
    n_out = random.choices([1, 2, 3], weights=[0.5, 0.3, 0.2])[0]

    in_addrs = [rand_addr() for _ in range(n_in)]
    out_addrs = [rand_addr() for _ in range(n_out)]

    total_in = sum(rand_amount() for _ in range(n_in))
    fee = total_in * random.uniform(0.0005, 0.002)
    total_out = total_in - fee

    # Proportional split
    ratios = [random.random() for _ in range(n_out)]
    s = sum(ratios)
    out_amounts = [round(total_out * r / s, 8) for r in ratios]
    # Fix rounding so they sum exactly
    out_amounts[-1] = round(total_out - sum(out_amounts[:-1]), 8)

    in_amounts = [round(rand_amount() * total_in / total_in, 8) for _ in range(n_in)]
    in_amounts[-1] = round(total_in - sum(in_amounts[:-1]), 8)

    return {
        'n_in': n_in,
        'n_out': n_out,
        'in_addrs': in_addrs,
        'out_addrs': out_addrs,
        'in_amounts': [str(a) for a in in_amounts],
        'out_amounts': [str(a) for a in out_amounts],
    }

# ---------------------------------------------------------------------------
# Anomaly (a): Peeled chain — wallet_A sends 95% to wallet_B, keeps 5% as change
# ---------------------------------------------------------------------------
# We create a wallet that starts with a large balance and peels off 95% each hop.
# wallet labels will be WALLET_PEEL_0 … WALLET_PEEL_{NUM_PEEL_CHAIN}
def make_peel_chain():
    txs = []
    base_time = datetime(2024, 1, 1) + timedelta(hours=random.randint(0, 86400*30))

    # Starting balance of 100 BTC split across 3 inputs
    current_wallet = 'WALLET_PEEL_0'
    # Simulate 3 inputs funding the peel chain origin
    peel_in_addrs = [rand_addr() for _ in range(3)]
    peel_in_amounts = ['33.5', '33.5', '33.0']   # ~100 BTC total
    peel_in_total = 100.0

    # We model the peeling chain as a sequence of transactions where:
    # The wallet (WALLET_PEEL_i) sends ~95% to WALLET_PEEL_{i+1} and gets ~5% as change
    for i in range(NUM_PEEL_CHAIN):
        next_wallet = f'WALLET_PEEL_{i+1}' if i + 1 < NUM_PEEL_CHAIN else rand_addr()
        change_addr = rand_addr()  # change address (effectively same entity)

        # Input is the previous wallet's change or the funded inputs for tx 0
        if i == 0:
            src_in_addrs = peel_in_addrs
            src_in_amounts = peel_in_amounts
        else:
            src_in_addrs = [f'WALLET_PEEL_{i}']
            src_in_amounts = ['0.05']  # 5% retained

        forward_amount = round(peel_in_total * 0.95, 8)
        change_amount = round(peel_in_total * 0.05, 8)

        tx = {
            'timestamp': (base_time + timedelta(hours=i)).isoformat(),
            'src_ip': rand_ip(),
            'dst_ip': rand_ip(),
            'src_port': rand_port(),
            'dst_port': rand_port(),
            'txid': txid(),
            'input_addresses': ';'.join(src_in_addrs),
            'output_addresses': f'{next_wallet};{change_addr}',
            'input_amounts': ';'.join(src_in_amounts),
            'output_amounts': f'{forward_amount};{change_amount}',
            'geo_country': random.choice(COUNTRIES),
            '_is_peel': True,
            '_peel_index': i,
        }
        txs.append(tx)
        peel_in_total = forward_amount  # next hop

    return txs

# ---------------------------------------------------------------------------
# Anomaly (b): Common-Input Ownership cluster
# 20 txs that all share the same set of 5 input addresses — same entity
# ---------------------------------------------------------------------------
PEEL_COI_INPUTS = [rand_addr() for _ in range(5)]  # shared inputs
PEEL_COI_IN_AMOUNTS = ['10.0'] * 5  # known amounts for those shared inputs

def make_cio_cluster():
    txs = []
    base_time = datetime(2024, 6, 1) + timedelta(hours=random.randint(0, 86400*30))

    for i in range(NUM_CIO_TXS):
        n_out = random.randint(2, 5)
        out_addrs = [rand_addr() for _ in range(n_out)]

        total_in = sum(float(a) for a in PEEL_COI_IN_AMOUNTS)

        per_in = round(total_in / 5, 8)
        in_amounts = [str(per_in)] * 5

        fee = total_in * 0.001
        total_out = total_in - fee

        ratios = [random.random() for _ in range(n_out)]
        s = sum(ratios)
        out_amounts = [str(round(total_out * r / s, 8)) for r in ratios]
        out_amounts[-1] = str(round(total_out - sum(float(a) for a in out_amounts[:-1]), 8))

        tx = {
            'timestamp': (base_time + timedelta(hours=i*2)).isoformat(),
            'src_ip': rand_ip(),
            'dst_ip': rand_ip(),
            'src_port': rand_port(),
            'dst_port': rand_port(),
            'txid': txid(),
            'input_addresses': ';'.join(PEEL_COI_INPUTS),
            'output_addresses': ';'.join(out_addrs),
            'input_amounts': ';'.join(in_amounts),
            'output_amounts': ';'.join(out_amounts),
            'geo_country': random.choice(COUNTRIES),
            '_is_cio': True,
        }
        txs.append(tx)

    return txs

# ---------------------------------------------------------------------------
# Anomaly (c): Statistically unusual transactions (large, mixing patterns)
# ---------------------------------------------------------------------------
def make_unusual_txs():
    txs = []
    base_time = datetime(2024, 3, 1) + timedelta(hours=random.randint(0, 86400*30))

    patterns = []

    # 6 very large amount transactions (5-50x normal)
    for i in range(6):
        n_in = random.randint(5, 15)
        n_out = random.randint(1, 3)
        in_addrs = [rand_addr() for _ in range(n_in)]
        out_addrs = [rand_addr() for _ in range(n_out)]

        amount = random.uniform(50, 500)   # 10-100x normal
        per_in = round(amount / n_in, 8)
        in_amounts = [str(per_in)] * n_in

        fee = amount * 0.0005
        total_out = amount - fee
        per_out = round(total_out / n_out, 8)
        out_amounts = [str(per_out)] * n_out
        out_amounts[-1] = str(round(total_out - float(per_out) * (n_out - 1), 8))

        patterns.append({
            'timestamp': (base_time + timedelta(days=i*3)).isoformat(),
            'src_ip': rand_ip(),
            'dst_ip': rand_ip(),
            'src_port': rand_port(),
            'dst_port': rand_port(),
            'txid': txid(),
            'input_addresses': ';'.join(in_addrs),
            'output_addresses': ';'.join(out_addrs),
            'input_amounts': ';'.join(in_amounts),
            'output_amounts': ';'.join(out_amounts),
            'geo_country': random.choice(COUNTRIES),
            '_is_unusual': True,
            '_unusual_type': 'large',
        })

    # 5 mixing-pattern transactions (many equal-value outputs, classic mixer)
    for i in range(5):
        n_in = random.randint(1, 3)
        n_out = random.randint(8, 15)
        in_addrs = [rand_addr() for _ in range(n_in)]
        out_addrs = [rand_addr() for _ in range(n_out)]

        total_in = sum(rand_amount(mean=10, std=2) for _ in range(n_in))
        per_out = round(total_in / n_out, 8)
        out_amounts = [str(per_out)] * n_out

        per_in = round(total_in / n_in, 8)
        in_amounts = [str(per_in)] * n_in

        tx = {
            'timestamp': (base_time + timedelta(days=30 + i*5)).isoformat(),
            'src_ip': rand_ip(),
            'dst_ip': rand_ip(),
            'src_port': rand_port(),
            'dst_port': rand_port(),
            'txid': txid(),
            'input_addresses': ';'.join(in_addrs),
            'output_addresses': ';'.join(out_addrs),
            'input_amounts': ';'.join(in_amounts),
            'output_amounts': ';'.join(out_amounts),
            'geo_country': random.choice(COUNTRIES),
            '_is_unusual': True,
            '_unusual_type': 'mixing',
        }
        patterns.append(tx)

    # 4 transactions with extremely high input count (dust storm)
    for i in range(4):
        n_in = random.randint(20, 40)
        n_out = random.randint(1, 2)
        in_addrs = [rand_addr() for _ in range(n_in)]
        out_addrs = [rand_addr() for _ in range(n_out)]

        per_in = round(rand_amount(mean=0.1, std=0.05), 8)
        in_amounts = [str(per_in)] * n_in
        total_in = float(per_in) * n_in
        fee = total_in * 0.001
        total_out = total_in - fee
        out_amounts = [str(round(total_out / n_out, 8))] * n_out
        out_amounts[-1] = str(round(total_out - float(out_amounts[0]) * (n_out - 1), 8))

        tx = {
            'timestamp': (base_time + timedelta(days=60 + i*7)).isoformat(),
            'src_ip': rand_ip(),
            'dst_ip': rand_ip(),
            'src_port': rand_port(),
            'dst_port': rand_port(),
            'txid': txid(),
            'input_addresses': ';'.join(in_addrs),
            'output_addresses': ';'.join(out_addrs),
            'input_amounts': ';'.join(in_amounts),
            'output_amounts': ';'.join(out_amounts),
            'geo_country': random.choice(COUNTRIES),
            '_is_unusual': True,
            '_unusual_type': 'dust',
        }
        patterns.append(tx)

    return patterns

# ---------------------------------------------------------------------------
# Assemble and write CSV
# ---------------------------------------------------------------------------
def write_csv(filename, rows):
    fieldnames = [
        'timestamp', 'src_ip', 'dst_ip', 'src_port', 'dst_port',
        'txid', 'input_addresses', 'output_addresses',
        'input_amounts', 'output_amounts', 'geo_country'
    ]
    with open(filename, 'w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction='ignore')
        writer.writeheader()
        writer.writerows(rows)

def main():
    print(f"Generating {TOTAL} transactions...")

    normal_txs = []
    base = datetime(2024, 1, 1)
    for i in range(NUM_NORMAL):
        t = base + timedelta(seconds=random.randint(0, 86400 * 365))
        d = make_normal_tx()
        normal_txs.append({
            'timestamp': t.isoformat(),
            'src_ip': rand_ip(),
            'dst_ip': rand_ip(),
            'src_port': rand_port(),
            'dst_port': rand_port(),
            'txid': txid(),
            'input_addresses': ';'.join(d['in_addrs']),
            'output_addresses': ';'.join(d['out_addrs']),
            'input_amounts': ';'.join(d['in_amounts']),
            'output_amounts': ';'.join(d['out_amounts']),
            'geo_country': random.choice(COUNTRIES),
        })

    peel_txs = make_peel_chain()
    cio_txs = make_cio_cluster()
    unusual_txs = make_unusual_txs()

    all_txs = normal_txs + peel_txs + cio_txs + unusual_txs
    random.shuffle(all_txs)   # mix anomalies among normal txs

    write_csv('transactions.csv', all_txs)
    print(f"  -> Wrote {len(all_txs)} rows to transactions.csv")
    print(f"     Peel chain:    {NUM_PEEL_CHAIN} txs")
    print(f"     CIO cluster:  {NUM_CIO_TXS} txs")
    print(f"     Unusual:       {NUM_UNUSUAL} txs")
    print(f"     Normal:        {NUM_NORMAL} txs")
    print("Done.")

if __name__ == '__main__':
    main()
