"""
app.py — Bitcoin Transaction Monitor — Master Launcher

Default mode (run this single command):
    python app.py

What it does, in order:
  1. Verifies that the pipeline outputs exist (transactions.csv,
     top20_anomalies.csv, all_ranked.csv, entity_map.pkl). If any are
     missing, runs generate_data.py and detect.py to produce them.
  2. Starts the FastAPI backend (api.py) on http://localhost:8000
  3. Starts the live Bitcoin feed (live_feed.py) so real unconfirmed
     transactions keep streaming into data/live_transactions.csv
  4. Starts the Vite frontend (npm run dev) on http://localhost:3000
  5. Opens the browser at http://localhost:3000
  6. Watches all processes; tears them down cleanly on Ctrl+C

Streamlit-only mode (original dashboard, unchanged):
    python app.py --streamlit
    # or, equivalently:
    streamlit run streamlit_app.py
"""

import argparse
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).parent
FRONTEND_DIR = ROOT / 'frontend'
STREAMLIT_APP = ROOT / 'streamlit_app.py'

PIPELINE_SCRIPTS = [
    ('generate_data.py', 'Generating synthetic transactions'),
    ('detect.py',         'Running anomaly detection + graph build'),
]

REQUIRED_OUTPUTS = [
    'transactions.csv',
    'top20_anomalies.csv',
    'all_ranked.csv',
    'entity_map.pkl',
]

BACKEND_SCRIPT = 'api.py'
LIVE_FEED_SCRIPT = 'live_feed.py'
FRONTEND_HOST = 'http://localhost:3000'
BACKEND_HOST = 'http://localhost:8000'


# ─────────────────────────────────────────────────────────────────────────────
# Streamlit mode
# ─────────────────────────────────────────────────────────────────────────────

def run_streamlit_mode():
    """Hand off to the original Streamlit dashboard."""
    print('[app] Launching Streamlit dashboard (streamlit_app.py) ...')
    result = subprocess.run(
        [sys.executable, '-m', 'streamlit', 'run', str(STREAMLIT_APP)],
        cwd=ROOT,
    )
    sys.exit(result.returncode)


# ─────────────────────────────────────────────────────────────────────────────
# Full pipeline mode
# ─────────────────────────────────────────────────────────────────────────────

def check_pipeline():
    return all((ROOT / f).exists() for f in REQUIRED_OUTPUTS)


def run_pipeline():
    print()
    print('=' * 64)
    print('  PIPELINE: data generation + anomaly detection')
    print('=' * 64)
    for script, desc in PIPELINE_SCRIPTS:
        print(f'\n>> {desc}')
        print(f'   python {script}')
        print('-' * 64)
        result = subprocess.run([sys.executable, script], cwd=ROOT)
        if result.returncode != 0:
            print(f'\n[ERROR] {script} exited with code {result.returncode}')
            sys.exit(1)
    print('\n   Pipeline complete.')


def start_backend():
    print(f'\n>> Starting FastAPI on {BACKEND_HOST} ...')
    return subprocess.Popen(
        [sys.executable, BACKEND_SCRIPT],
        cwd=ROOT,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def start_live_feed():
    """Stream real unconfirmed Bitcoin transactions into data/live_transactions.csv."""
    print('>> Starting live Bitcoin feed (live_feed.py) ...')
    return subprocess.Popen(
        [sys.executable, LIVE_FEED_SCRIPT],
        cwd=ROOT,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def start_frontend():
    print(f'>> Starting Vite dev server on {FRONTEND_HOST} ...')
    # shell=True on Windows so npm.cmd is found in PATH
    return subprocess.Popen(
        ['npm', 'run', 'dev'],
        cwd=FRONTEND_DIR,
        shell=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def wait_for(url, timeout=20, name='service'):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as r:
                if r.status == 200:
                    print(f'   [OK] {name} ready')
                    return True
        except (urllib.error.URLError, ConnectionError, OSError):
            pass
        time.sleep(0.5)
    print(f'   [WARN] {name} did not respond at {url} within {timeout}s')
    return False


def run_full():
    print()
    print('=' * 64)
    print('  Bitcoin Transaction Monitor — Full Launch')
    print('=' * 64)

    # 1. Pipeline
    if check_pipeline():
        print('   Pipeline outputs found — skipping generation.')
    else:
        print('   Pipeline outputs missing — running full pipeline.')
        run_pipeline()

    # 2. Backend
    backend = start_backend()
    wait_for(f'{BACKEND_HOST}/health', timeout=15, name='FastAPI backend')

    # 2b. Live feed — real unconfirmed txs keep flowing into data/
    live_feed = start_live_feed()

    # 3. Frontend
    frontend = start_frontend()
    wait_for(FRONTEND_HOST, timeout=25, name='Vite frontend')

    # 4. Summary
    print()
    print('=' * 64)
    print('  ALL SYSTEMS UP')
    print()
    print(f'  Frontend (NTRO monitor):  {FRONTEND_HOST}')
    print(f'  Backend (FastAPI):        {BACKEND_HOST}')
    print(f'  API docs:                 {BACKEND_HOST}/docs')
    print(f'  Streamlit (fallback):     http://localhost:8501')
    print()
    print('  Press Ctrl+C to stop all servers.')
    print('=' * 64)

    try:
        webbrowser.open(FRONTEND_HOST)
    except Exception:
        pass

    # 5. Watchdog
    try:
        while True:
            time.sleep(2)
            if backend.poll() is not None:
                print('\n[ERROR] Backend (api.py) exited unexpectedly.')
                frontend.terminate()
                sys.exit(1)
            if frontend.poll() is not None:
                print('\n[ERROR] Frontend (npm) exited unexpectedly.')
                backend.terminate()
                sys.exit(1)
            if live_feed is not None and live_feed.poll() is not None:
                print('\n[WARN] Live feed (live_feed.py) stopped — graph will '
                      'not receive new transactions. Restart it manually if needed.')
                live_feed = None
    except KeyboardInterrupt:
        print('\n[app] Shutting down...')
    finally:
        backend.terminate()
        frontend.terminate()
        if live_feed is not None:
            live_feed.terminate()
        backend.wait(timeout=5)
        frontend.wait(timeout=5)
        if live_feed is not None:
            live_feed.wait(timeout=5)
        print('[app] Stopped.')


# ─────────────────────────────────────────────────────────────────────────────
# Entry point
# ─────────────────────────────────────────────────────────────────────────────

def main():
    # Check for --help / -h first, before any other logic
    if '--help' in sys.argv or '-h' in sys.argv:
        print('Bitcoin Transaction Monitor — Usage')
        print()
        print('  python app.py           Full pipeline + FastAPI + Vite frontend')
        print('  python app.py --streamlit   Streamlit dashboard only')
        print()
        print('The full mode runs generate_data.py + detect.py (if needed),')
        print('starts FastAPI on :8000 and Vite on :3000, and opens')
        print('the browser. Press Ctrl+C to stop both servers.')
        print()
        print('The Streamlit mode launches the original dashboard at :8501.')
        sys.exit(0)

    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument(
        '--streamlit',
        action='store_true',
        help='Launch only the Streamlit dashboard (streamlit_app.py)',
    )
    args, _ = parser.parse_known_args()

    if args.streamlit:
        run_streamlit_mode()
    else:
        run_full()


if __name__ == '__main__':
    main()
