#!/usr/bin/env python3
"""
live_feed.py
Connects to wss://ws.blockchain.info/inv to stream live unconfirmed Bitcoin
transactions, enriches them with synthetic network-layer metadata (IPs, ports,
geo), and appends rows to data/live_transactions.csv with the exact same
column schema as generate_data.py produces.

Usage: python live_feed.py
Runs until interrupted (Ctrl+C). Prints each captured txid and row count
every 20 transactions. Handles reconnects with exponential backoff.
"""

import asyncio
import csv
import json
import os
import random
import hashlib
from datetime import datetime
from pathlib import Path

import websockets

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
WS_URL = "wss://ws.blockchain.info/inv"
SUBSCRIBE_MSG = {"op": "unconfirmed_sub"}
CSV_PATH = Path("data/live_transactions.csv")
CSV_FIELDNAMES = [
    "timestamp", "src_ip", "dst_ip", "src_port", "dst_port",
    "txid", "input_addresses", "output_addresses",
    "input_amounts", "output_amounts", "geo_country"
]
RECONNECT_BASE_DELAY = 1  # seconds
RECONNECT_MAX_DELAY = 60  # seconds

# ---------------------------------------------------------------------------
# Synthetic metadata generation (mirrors generate_data.py)
# ---------------------------------------------------------------------------
COUNTRIES = ['US', 'DE', 'JP', 'RU', 'CN', 'BR', 'IN', 'GB', 'FR', 'CA', 'AU', 'NG', 'KR']

def rand_ip():
    """Generate a random IPv4 address (avoiding reserved ranges)."""
    return f"{random.randint(1,223)}.{random.randint(0,255)}.{random.randint(0,255)}.{random.randint(1,254)}"

def rand_port():
    """Generate a random ephemeral port."""
    return random.randint(1024, 65535)

def rand_geo_country():
    return random.choice(COUNTRIES)

# ---------------------------------------------------------------------------
# CSV handling
# ---------------------------------------------------------------------------
def ensure_csv_header():
    """Create CSV file with header if it doesn't exist."""
    if not CSV_PATH.exists():
        CSV_PATH.parent.mkdir(parents=True, exist_ok=True)
        with CSV_PATH.open('w', newline='', encoding='utf-8') as f:
            writer = csv.DictWriter(f, fieldnames=CSV_FIELDNAMES)
            writer.writeheader()

def append_row(row: dict):
    """Append a single row to the CSV."""
    with CSV_PATH.open('a', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=CSV_FIELDNAMES)
        writer.writerow(row)

# ---------------------------------------------------------------------------
# Transaction parsing
# ---------------------------------------------------------------------------
def parse_transaction(x: dict) -> dict | None:
    """
    Parse a blockchain.info transaction object (x) into our CSV row dict.
    Returns None if the transaction has no usable addresses.
    """
    # Required fields
    txid = x.get("hash")
    if not txid:
        return None

    # timestamp: x.time is Unix epoch seconds
    ts = x.get("time")
    if ts is None:
        timestamp = datetime.utcnow().isoformat()
    else:
        timestamp = datetime.utcfromtimestamp(ts).isoformat()

    # Inputs: x.inputs is a list of objects, each has prev_out with addr and value (satoshis)
    input_addresses = []
    input_amounts = []
    for inp in x.get("inputs", []):
        prev_out = inp.get("prev_out", {})
        addr = prev_out.get("addr")
        value = prev_out.get("value")
        if addr is not None and value is not None:
            input_addresses.append(addr)
            # Convert satoshis to BTC
            input_amounts.append(f"{value / 100_000_000:.8f}")

    # Outputs: x.out is a list of objects with addr and value (satoshis)
    output_addresses = []
    output_amounts = []
    for out in x.get("out", []):
        addr = out.get("addr")
        value = out.get("value")
        if addr is not None and value is not None:
            output_addresses.append(addr)
            output_amounts.append(f"{value / 100_000_000:.8f}")

    # Skip if no addresses at all (shouldn't happen for normal txs)
    if not input_addresses and not output_addresses:
        return None

    # Build row matching generate_data.py schema
    row = {
        "timestamp": timestamp,
        "src_ip": rand_ip(),
        "dst_ip": rand_ip(),
        "src_port": rand_port(),
        "dst_port": rand_port(),
        "txid": txid,
        "input_addresses": ";".join(input_addresses),
        "output_addresses": ";".join(output_addresses),
        "input_amounts": ";".join(input_amounts),
        "output_amounts": ";".join(output_amounts),
        "geo_country": rand_geo_country(),
    }
    return row

# ---------------------------------------------------------------------------
# WebSocket client with reconnect logic
# ---------------------------------------------------------------------------
async def run_client():
    ensure_csv_header()
    delay = RECONNECT_BASE_DELAY
    row_count = 0

    while True:
        try:
            async with websockets.connect(WS_URL, ping_interval=20, ping_timeout=20) as ws:
                print(f"[live_feed] Connected to {WS_URL}")
                delay = RECONNECT_BASE_DELAY  # reset backoff on successful connect

                # Subscribe
                await ws.send(json.dumps(SUBSCRIBE_MSG))
                print("[live_feed] Subscribed to unconfirmed transactions")

                async for message in ws:
                    try:
                        data = json.loads(message)
                    except json.JSONDecodeError:
                        continue

                    # Expecting shape: {"op": "utx", "x": {...}}
                    if data.get("op") != "utx":
                        continue

                    tx_obj = data.get("x")
                    if not tx_obj:
                        continue

                    row = parse_transaction(tx_obj)
                    if row is None:
                        continue

                    append_row(row)
                    row_count += 1

                    # Print every transaction's txid
                    print(f"[{row_count}] {row['txid']}")

                    # Print running count every 20
                    if row_count % 20 == 0:
                        print(f"[live_feed] Running total: {row_count} transactions captured")

        except websockets.exceptions.ConnectionClosed as e:
            print(f"[live_feed] Connection closed: {e}. Reconnecting in {delay}s...")
        except Exception as e:
            print(f"[live_feed] Error: {e}. Reconnecting in {delay}s...")

        await asyncio.sleep(delay)
        delay = min(delay * 2, RECONNECT_MAX_DELAY)

# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------
def main():
    print("[live_feed] Starting live Bitcoin transaction feed...")
    print(f"[live_feed] Writing to {CSV_PATH}")
    print("[live_feed] Press Ctrl+C to stop")
    try:
        asyncio.run(run_client())
    except KeyboardInterrupt:
        print("\n[live_feed] Stopped by user")

if __name__ == "__main__":
    main()