import React, { useMemo } from "react";

function ImmediateActionNeeded({ deals }) {
  const sortedDeals = useMemo(
    () =>
      [...deals]
        .sort((a, b) => Number(b.priority_score || 0) - Number(a.priority_score || 0))
        .slice(0, 8),
    [deals]
  );

  return (
    <div className="immediate-action-card">
      <h2>Immediate Action Required</h2>
      <p>These deals have the highest priority score and need the most focus.</p>
      <div className="immediate-action-list">
        {sortedDeals.length ? (
          sortedDeals.map((deal, index) => (
            <div key={index} className="action-item">
              <div>
                <strong>{deal.priority_label}</strong>
                <p>Value: ${deal.deal_value}</p>
              </div>
              <div>
                <span>Risk: {deal.risk}</span>
                <span>Stage: {deal.stage}</span>
              </div>
            </div>
          ))
        ) : (
          <p>No immediate action needed right now.</p>
        )}
      </div>
    </div>
  );
}

export default ImmediateActionNeeded;
