import React, { useMemo } from "react";

const stageLabels = {
  1: "Prospecting",
  2: "Qualification",
  3: "Proposal",
  4: "Negotiation",
  5: "Closed"
};

const riskLabels = {
  0: "Low",
  1: "Medium",
  2: "High",
  3: "Critical"
};

const bucketConfig = {
  commit: {
    title: "Commit",
    subtitle: "High confidence deals likely to close",
    accent: "commit"
  },
  bestCase: {
    title: "Best Case",
    subtitle: "Promising deals that need more certainty",
    accent: "best-case"
  },
  pipeline: {
    title: "Pipeline",
    subtitle: "Earlier or lower-confidence opportunities",
    accent: "pipeline"
  }
};

const classifyDeal = (deal) => {
  const priorityScore = Number(deal.priority_score || 0);
  const probability = Number(deal.win_probability || 0);
  const stage = Number(deal.stage || 0);
  const risk = Number(deal.risk || 0);

  if (priorityScore >= 75 || (probability >= 0.7 && stage >= 4 && risk <= 1)) {
    return "commit";
  }

  if (priorityScore >= 50 || probability >= 0.45 || stage >= 3) {
    return "bestCase";
  }

  return "pipeline";
};

function ForecastBoard({ deals }) {
  const sortedDeals = useMemo(
    () =>
      [...deals].sort(
        (firstDeal, secondDeal) =>
          Number(secondDeal.priority_score || 0) - Number(firstDeal.priority_score || 0)
      ),
    [deals]
  );

  const buckets = useMemo(
    () =>
      sortedDeals.reduce(
        (accumulator, deal) => {
          const bucket = classifyDeal(deal);
          accumulator[bucket].push(deal);
          return accumulator;
        },
        { commit: [], bestCase: [], pipeline: [] }
      ),
    [sortedDeals]
  );

  const bucketTotals = useMemo(
    () => ({
      commit: buckets.commit.reduce((sum, deal) => sum + Number(deal.expected_revenue || 0), 0),
      bestCase: buckets.bestCase.reduce((sum, deal) => sum + Number(deal.expected_revenue || 0), 0),
      pipeline: buckets.pipeline.reduce((sum, deal) => sum + Number(deal.expected_revenue || 0), 0)
    }),
    [buckets]
  );

  const totalForecast = bucketTotals.commit + bucketTotals.bestCase + bucketTotals.pipeline;

  const renderDealCard = (deal) => (
    <article key={`${deal.originalIndex}-${deal.deal_value}`} className="forecast-card">
      <div className="forecast-card-header">
        <strong>Rs. {Number(deal.deal_value || 0).toLocaleString()}</strong>
        <span className={`forecast-risk risk-${deal.risk}`}>{riskLabels[deal.risk] || "Low"}</span>
      </div>

      <div className="forecast-card-body">
        <div>
          <span>Stage</span>
          <strong>{stageLabels[deal.stage] || `Stage ${deal.stage}`}</strong>
        </div>
        <div>
          <span>Priority</span>
          <strong>{Number(deal.priority_score || 0).toFixed(1)}</strong>
        </div>
        <div>
          <span>Win probability</span>
          <strong>{(Number(deal.win_probability || 0) * 100).toFixed(1)}%</strong>
        </div>
        <div>
          <span>Expected revenue</span>
          <strong>
            Rs. {Number(deal.expected_revenue || 0).toLocaleString(undefined, {
              maximumFractionDigits: 2
            })}
          </strong>
        </div>
      </div>

      <div className="forecast-reason">
        {(deal.explanation || []).slice(0, 2).map((reason, index) => (
          <p key={index}>{reason}</p>
        ))}
      </div>
    </article>
  );

  return (
    <section className="forecast-board-shell">
      <section className="dashboard-panel forecast-summary-panel">
        <div className="panel-header">
          <span className="panel-kicker">Forecast Board</span>
          <h2>Spreadsheet-style forecasting workspace</h2>
          <p>
            Your scored deals are grouped into commit, best case, and pipeline columns so
            forecast review feels closer to a real sales board.
          </p>
        </div>

        <div className="forecast-summary-grid">
          <article className="forecast-summary-card">
            <span>Total forecast</span>
            <strong>
              Rs. {totalForecast.toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </strong>
          </article>
          <article className="forecast-summary-card">
            <span>Commit</span>
            <strong>
              Rs. {bucketTotals.commit.toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </strong>
          </article>
          <article className="forecast-summary-card">
            <span>Best Case</span>
            <strong>
              Rs. {bucketTotals.bestCase.toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </strong>
          </article>
          <article className="forecast-summary-card">
            <span>Pipeline</span>
            <strong>
              Rs. {bucketTotals.pipeline.toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </strong>
          </article>
        </div>
      </section>

      <section className="forecast-columns">
        {Object.entries(bucketConfig).map(([bucketKey, bucketInfo]) => {
          const dealsInBucket = buckets[bucketKey];
          const revenue = bucketTotals[bucketKey];

          return (
            <div key={bucketKey} className={`forecast-column forecast-column-${bucketInfo.accent}`}>
              <div className="forecast-column-header">
                <div>
                  <h3>{bucketInfo.title}</h3>
                  <p>{bucketInfo.subtitle}</p>
                </div>
                <strong>{dealsInBucket.length}</strong>
              </div>

              <div className="forecast-column-total">
                <span>Forecast value</span>
                <strong>
                  Rs. {revenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </strong>
              </div>

              <div className="forecast-card-list">
                {dealsInBucket.length ? (
                  dealsInBucket.map(renderDealCard)
                ) : (
                  <div className="empty-state compact-empty-state">
                    <h3>No deals here</h3>
                    <p>This bucket will populate as scored deals move into the forecast.</p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </section>
    </section>
  );
}

export default ForecastBoard;
