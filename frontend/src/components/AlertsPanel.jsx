import React, { useState, useEffect, useRef } from 'react';

/**
 * Alerts panel — right side of the command center.
 * Shows ranked alerts, expandable to show reason and evidence.
 * The single motion moment: high-severity alerts slide in.
 */
export default function AlertsPanel({ alerts, selectedEntity, focusedTxid, onAlertClick }) {
  const [expandedAlert, setExpandedAlert] = useState(null);
  const [animatingAlert, setAnimatingAlert] = useState(null);
  const prevAlertsRef = useRef([]);

  // Detect new high-severity alerts for animation
  useEffect(() => {
    if (alerts.length > 0 && prevAlertsRef.current.length > 0) {
      const newTop = alerts[0];
      const prevTop = prevAlertsRef.current[0];
      if (newTop && prevTop && newTop.txid !== prevTop.txid) {
        const reason = newTop.reason || '';
        const isHighSeverity =
          reason.toLowerCase().includes('unusually high amount') ||
          reason.toLowerCase().includes('mixing') ||
          reason.toLowerCase().includes('dust');
        if (isHighSeverity) {
          setAnimatingAlert(newTop.txid);
          setTimeout(() => setAnimatingAlert(null), 1200);
        }
      }
    }
    prevAlertsRef.current = alerts;
  }, [alerts]);

  const toggleExpand = (txid) => {
    setExpandedAlert(prev => prev === txid ? null : txid);
  };

  const getSeverity = (alert) => {
    const reason = alert.reason || '';
    if (reason.toLowerCase().includes('unusually high amount') || reason.toLowerCase().includes('dust')) {
      return 'high-risk';
    }
    if (reason.toLowerCase().includes('mixing') || reason.toLowerCase().includes('unusually many')) {
      return 'flagged';
    }
    return 'cleared';
  };

  const getSeverityLabel = (severity) => {
    switch (severity) {
      case 'high-risk': return 'High Risk';
      case 'flagged': return 'Under Review';
      case 'cleared': return 'Normal';
      default: return 'Unknown';
    }
  };

  const truncateTxid = (txid) => {
    if (!txid) return '—';
    return txid.length > 16 ? `${txid.slice(0, 16)}…` : txid;
  };

  // Filter alerts if entity is selected
  const filteredAlerts = selectedEntity
    ? alerts.filter(a => a.txid === selectedEntity || a.txid?.includes(selectedEntity))
    : alerts;

  return (
    <div className="alerts-panel">
      <div className="panel-header">
        <h2>Ranked Alerts</h2>
        <span className="alert-count">{filteredAlerts.length} of {alerts.length}</span>
      </div>
      <div className="alerts-list">
        {filteredAlerts.length === 0 ? (
          <div className="alerts-empty">
            <span className="ui-text-secondary">No alerts to display.</span>
          </div>
        ) : (
          filteredAlerts.map((alert, idx) => {
            const severity = getSeverity(alert);
            const isExpanded = expandedAlert === alert.txid;
            const isAnimating = animatingAlert === alert.txid;

            return (
              <div
                key={alert.txid}
                className={`alert-item ${severity} ${isExpanded ? 'expanded' : ''} ${isAnimating ? 'animating' : ''} ${focusedTxid === alert.txid ? 'focused' : ''}`}
                onClick={() => onAlertClick?.(alert.txid)}
              >
                <div className="alert-header">
                  <span className="alert-rank">{String(alert.rank || idx + 1).padStart(2, '0')}</span>
                  <div className="alert-info">
                    <div className="alert-txid">{truncateTxid(alert.txid)}</div>
                    <div className="alert-meta">
                      <span className="alert-amount">{Number(alert.amount || 0).toFixed(4)} BTC</span>
                      <span className="alert-severity">
                        <span className={`severity-badge severity-${severity}`}>
                          <span className="severity-dot" style={{
                            backgroundColor: severity === 'high-risk' ? '#C1443C' :
                              severity === 'flagged' ? '#E8A33D' : '#3E8E7E'
                          }}></span>
                          {getSeverityLabel(severity)}
                        </span>
                      </span>
                    </div>
                  </div>
                  <button
                    className="alert-expand-btn"
                    aria-label="Expand alert"
                    onClick={(e) => { e.stopPropagation(); toggleExpand(alert.txid); }}
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </button>
                </div>

                <div className={`alert-reason ${isExpanded ? 'visible' : ''}`}>
                  <div className="alert-reason-text">
                    <span className="reason-label">Reason:</span>
                    <span className="reason-text">{alert.reason}</span>
                  </div>
                  <div className="alert-evidence">
                    <div className="evidence-row">
                      <span className="evidence-label">IsolationForest Score:</span>
                      <span className="evidence-value data-text">{Number(alert.if_score || 0).toFixed(4)}</span>
                    </div>
                    <div className="evidence-row">
                      <span className="evidence-label">Anomaly Score:</span>
                      <span className="evidence-value data-text">{alert.anomaly_score === -1 ? 'Anomaly' : 'Normal'}</span>
                    </div>
                    <div className="evidence-row">
                      <span className="evidence-label">Inputs:</span>
                      <span className="evidence-value data-text">{alert.n_inputs || 0}</span>
                    </div>
                    <div className="evidence-row">
                      <span className="evidence-label">Outputs:</span>
                      <span className="evidence-value data-text">{alert.n_outputs || 0}</span>
                    </div>
                  </div>
                  <div className="alert-full-txid">
                    <span className="evidence-label">Full TXID:</span>
                    <span className="evidence-value data-text">{alert.txid}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
