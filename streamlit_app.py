"""
app.py — Bitcoin Transaction Monitor Launcher

Usage:
    python app.py          Run the full pipeline + FastAPI + Vite frontend
    python app.py --streamlit   Run only the Streamlit dashboard (original behavior)

The full mode:
  1. Checks for pipeline outputs (transactions.csv, top20_anomalies.csv,
     entity_map.pkl) — runs generate_data.py + detect.py if missing
  2. Starts FastAPI on http://localhost:8000
  3. Starts Vite dev server on http://localhost:3000
  4. Opens the browser at http://localhost:3000

The --streamlit mode launches only the Streamlit dashboard at
http://localhost:8501 (unchanged from the original behavior).
"""

import argparse
import os
import subprocess
import sys
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).parent
FRONTEND_DIR = ROOT / 'frontend'

PIPELINE_SCRIPTS = [
    ('generate_data.py', 'Generating synthetic transactions...'),
    ('detect.py', 'Running anomaly detection + graph build...'),
]

REQUIRED_OUTPUTS = [
    'transactions.csv',
    'top20_anomalies.csv',
    'all_ranked.csv',
    'entity_map.pkl',
]

BACKEND_SCRIPT = 'api.py'


# ─────────────────────────────────────────────────────────────────────────────
# Streamlit mode  (original behavior)
# ─────────────────────────────────────────────────────────────────────────────

def run_streamlit():
    print('[app] Starting Streamlit dashboard...')
    result = subprocess.run(
        [sys.executable, '-m', 'streamlit', 'run', str(ROOT / 'app.py'), '--',
         '--streamlit'],
        cwd=ROOT,
    )
    sys.exit(result.returncode)


# ─────────────────────────────────────────────────────────────────────────────
# Full pipeline mode
# ─────────────────────────────────────────────────────────────────────────────

def check_pipeline():
    """Return True if all required pipeline outputs exist."""
    return all((ROOT / f).exists() for f in REQUIRED_OUTPUTS)


def run_pipeline():
    """Run generate_data.py + detect.py, streaming output."""
    print()
    print('=' * 60)
    print('  Pipeline: generating data and running detection')
    print('=' * 60)
    for script, desc in PIPELINE_SCRIPTS:
        print(f'\n  {desc}')
        print(f'  python {script}')
        print('-' * 60)
        result = subprocess.run([sys.executable, script], cwd=ROOT)
        if result.returncode != 0:
            print(f'\n[ERROR] {script} exited with code {result.returncode}')
            sys.exit(1)
    print()
    print('  Pipeline complete.')


def start_backend():
    """Launch api.py as a background process. Returns the Popen handle."""
    print('  Starting FastAPI on http://localhost:8000 ...')
    return subprocess.Popen(
        [sys.executable, BACKEND_SCRIPT],
        cwd=ROOT,
    )


def start_frontend():
    """Launch npm dev server as a background process. Returns the Popen handle."""
    print('  Starting Vite on http://localhost:3000 ...')
    # Use shell=True on Windows so npm is found in PATH
    return subprocess.Popen(
        ['npm', 'run', 'dev'],
        cwd=FRONTEND_DIR,
        shell=True,
    )


def wait_for(url, timeout=20, name='service'):
    """Poll url until it returns HTTP 200 or timeout."""
    import urllib.request
    import urllib.error
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as r:
                if r.status == 200:
                    print(f'  [OK] {name} is up')
                    return True
        except (urllib.error.URLError, ConnectionError, OSError):
            pass
        time.sleep(0.5)
    print(f'  [WARN] {name} did not respond at {url} within {timeout}s')
    return False


def run_full():
    # 1. Pipeline
    if check_pipeline():
        print('[app] Pipeline outputs found — skipping generation.')
    else:
        print('[app] Pipeline outputs missing — running generation.')
        run_pipeline()

    # 2. Backend
    backend = start_backend()
    wait_for('http://localhost:8000/health', timeout=15, name='FastAPI')

    # 3. Frontend
    frontend = start_frontend()
    wait_for('http://localhost:3000/', timeout=25, name='Vite frontend')

    # 4. Summary
    print()
    print('=' * 60)
    print('  Bitcoin Transaction Monitor — All Systems Up')
    print()
    print('  Frontend:  http://localhost:3000')
    print('  Backend:   http://localhost:8000')
    print('  API docs:  http://localhost:8000/docs')
    print()
    print('  Press Ctrl+C to stop all servers.')
    print('=' * 60)

    try:
        webbrowser.open('http://localhost:3000')
    except Exception:
        pass

    # 5. Watchdog — restart crashed processes
    try:
        while True:
            time.sleep(2)
            if backend.poll() is not None:
                print('[ERROR] Backend (api.py) exited unexpectedly.')
                frontend.terminate()
                sys.exit(1)
            if frontend.poll() is not None:
                print('[ERROR] Frontend (npm) exited unexpectedly.')
                backend.terminate()
                sys.exit(1)
    except KeyboardInterrupt:
        print('\n[app] Shutting down...')
    finally:
        backend.terminate()
        frontend.terminate()
        backend.wait(timeout=5)
        frontend.wait(timeout=5)


# ─────────────────────────────────────────────────────────────────────────────
# Entry point
# ─────────────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description='Bitcoin Transaction Monitor',
        add_help=False,
    )
    parser.add_argument(
        '--streamlit',
        action='store_true',
        help='Run only the Streamlit dashboard (original mode)',
    )
    args, _ = parser.parse_known_args()

    if args.streamlit:
        run_streamlit()
    else:
        run_full()


if __name__ == '__main__':
    main()
