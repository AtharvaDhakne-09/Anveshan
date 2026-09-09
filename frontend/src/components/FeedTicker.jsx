import React, { useRef, useEffect } from 'react';

function formatTime(ts) {
  if (!ts) return '--:--';
  const d = new Date(ts);
  if (isNaN(d)) return '--:--';
  return d.toLocaleTimeString('en-GB', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function truncateTxid(txid) {
  if (!txid) return '—';
  return txid.length > 12 ? `${txid.slice(0, 12)}…` : txid;
}

/**
 * Live feed ticker — left rail of the command center.
 * Scrolls transactions as they arrive from the live feed.
 * Functional motion: new items slide in from top.
 */
export default function FeedTicker({ items, highSeverityNew }) {
  const scrollRef = useRef(null);

  // Auto-scroll to top when new items arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [items]);

  return (
    <div className="feed-ticker">
      <div className="panel-header">
        <h2>Live Feed</h2>
      </div>
      <div className="feed-scroll" ref={scrollRef}>
        {items.length === 0 ? (
          <div className="feed-empty">
            <span className="ui-text-secondary">Awaiting feed data…</span>
          </div>
        ) : (
          items.map((item, idx) => (
            <FeedItem
              key={item.txid || idx}
              item={item}
              isNew={idx === 0}
            />
          ))
        )}
      </div>
    </div>
  );
}

function FeedItem({ item, isNew }) {
  return (
    <div className={`feed-item ${isNew ? 'feed-item-new' : ''}`}>
      <div className="feed-item-header">
        <span className="data-text-secondary">{formatTime(item.timestamp)}</span>
        <span className="feed-country">{item.geo_country || '??'}</span>
      </div>
      <div className="feed-txid">
        <span className="data-text">{truncateTxid(item.txid)}</span>
      </div>
      <div className="feed-amounts">
        <span className="data-text-secondary">
          in: {item.input_amounts ? item.input_amounts.split(';').length : 0}
        </span>
        <span className="data-text-secondary">
          out: {item.output_addresses ? item.output_addresses.split(';').length : 0}
        </span>
      </div>
    </div>
  );
}