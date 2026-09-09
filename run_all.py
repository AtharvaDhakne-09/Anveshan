"""
run_all.py
Master launcher for the Bitcoin Transaction Monitoring system.
Runs the full pipeline (data generation, detection, graph building)
and starts both the FastAPI backend and Vite frontend dev server.

Usage:
    python run_all.py

This single command replaces:
    python generate_data.py
    python detect.py
    python api.py
    cd frontend && npm run dev
"""

import os
import sys
import time
import subprocess
import webbrowser
from pathlib import Path

ROOT = Path(__file__).parent
FRONTEND_DIR = ROOT / 'frontend'
PIPELINE_STEPS = [
    ('generate_data.py', 'Generating synthetic transactions'),
    ('detect.py', 'Running anomaly detection + graph build'),
]

# Pipeline outputs that must exist after the pipeline runs
REQUIRED_OUTPUTS = [
    'transactions.csv',
    'top20_anomalies.csv',
    'all_ranked.csv',
    'entity_map.pkl',
]


def run_pipeline_step(script_name, description):
    """Run a pipeline script and stream its output."""
    print(f'\n{"="*60}')
    print(f'  {description}')
    print(f'  -> python {script_name}')
    print(f'{"="*60}')
    result = subprocess.run(
        [sys.executable, script_name],
        cwd=ROOT,
    )
    if result.returncode != 0:
        print(f'\n[ERROR] {script_name} failed with exit code {result.returncode}')
        sys.exit(1)


def ensure_pipeline_outputs():
    """Check that all required pipeline outputs exist; run the pipeline if not."""
    missing = [f for f in REQUIRED_OUTPUTS if not (ROOT / f).exists()]
    if missing:
        print(f'\n[INFO] Missing pipeline outputs: {missing}')
        print('[INFO] Running full pipeline...')
        for script, desc in PIPELINE_STEPS:
            run_pipeline_step(script, desc)
    else:
        print('\n[INFO] All pipeline outputs present (skipping data generation).')
        print('       To force regeneration, delete transactions.csv and run again.')


def start_backend():
    """Start the FastAPI backend on port 8000."""
    print(f'\n{"="*60}')
    print('  Starting FastAPI backend on http://localhost:8000')
    print(f'{"="*60}')
    return subprocess.Popen(
        [sys.executable, 'api.py'],
        cwd=ROOT,
    )


def start_frontend():
    """Start the Vite dev server on port 3000."""
    print(f'\n{"="*60}')
    print('  Starting Vite frontend on http://localhost:3000')
    print(f'{"="*60}')
    return subprocess.Popen(
        ['npm', 'run', 'dev'],
        cwd=FRONTEND_DIR,
        shell=True,
    )


def wait_for_url(url, timeout=30, description='service'):
    """Poll a URL until it responds 200 or timeout."""
    import urllib.request
    import urllib.error
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1) as r:
                if r.status == 200:
                    print(f'[OK] {description} is up: {url}')
                    return True
        except (urllib.error.URLError, ConnectionError, OSError):
            time.sleep(0.5)
    print(f'[WARN] {description} did not respond at {url} within {timeout}s')
    return False


def main():
    print('Bitcoin Transaction Monitor — Full Pipeline Launcher')
    print('='*60)

    # 1. Ensure pipeline outputs exist
    ensure_pipeline_outputs()

    # 2. Start backend
    backend = start_backend()
    time.sleep(2)
    wait_for_url('http://localhost:8000/health', timeout=15, description='FastAPI backend')

    # 3. Start frontend
    frontend = start_frontend()
    time.sleep(3)
    wait_for_url('http://localhost:3000/', timeout=20, description='Vite frontend')

    # 4. Open browser
    print(f'\n{"="*60}')
    print('  System Ready')
    print('  Frontend:  http://localhost:3000')
    print('  Backend:   http://localhost:8000')
    print('  API docs:  http://localhost:8000/docs')
    print(f'{"="*60}')
    print('\nPress Ctrl+C to stop both servers.\n')
    try:
        webbrowser.open('http://localhost:3000')
    except Exception:
        pass

    # 5. Wait for shutdown
    try:
        while True:
            time.sleep(1)
            if backend.poll() is not None:
                print('[ERROR] Backend process exited unexpectedly.')
                frontend.terminate()
                sys.exit(1)
            if frontend.poll() is not None:
                print('[ERROR] Frontend process exited unexpectedly.')
                backend.terminate()
                sys.exit(1)
    except KeyboardInterrupt:
        print('\n[INFO] Shutting down...')
        backend.terminate()
        frontend.terminate()
        try:
            backend.wait(timeout=5)
            frontend.wait(timeout=5)
        except subprocess.TimeoutExpired:
            backend.kill()
            frontend.kill()
        print('[OK] Stopped.')


if __name__ == '__main__':
    main()
