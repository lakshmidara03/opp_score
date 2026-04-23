import React, { useMemo, useState } from "react";
import DealForm from "./dealform";
import DealChart from "./DealChart";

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

function Dashboard({
  deals,
  addDeal,
  currentUser,
  employeeOptions,
  onDatasetUpload,
  uploadingDataset,
  datasetUploadMessage,
  datasetUploadError
}) {
  const [stageFilter, setStageFilter] = useState("");
  const [riskFilter, setRiskFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedSpotlightDealId, setSelectedSpotlightDealId] = useState("");
  const [selectedDatasetFiles, setSelectedDatasetFiles] = useState([]);

  const filteredDeals = deals
    .map((deal, index) => ({
      ...deal,
      originalIndex: index
    }))
    .filter((deal) => {
      return (
        (stageFilter === "" || deal.stage === Number(stageFilter)) &&
        (riskFilter === "" || deal.risk === Number(riskFilter)) &&
        (search === "" || deal.deal_value.toString().includes(search))
      );
    });

  const totalExpectedRevenue = filteredDeals.reduce(
    (sum, deal) => sum + Number(deal.expected_revenue || 0),
    0
  );
  const averageWinRate = filteredDeals.length
    ? filteredDeals.reduce(
        (sum, deal) => sum + Number(deal.win_probability || 0),
        0
      ) / filteredDeals.length
    : 0;
  const highestStage =
    filteredDeals.length > 0
      ? Math.max(...filteredDeals.map((deal) => Number(deal.stage || 0)))
      : 0;

  const spotlightDeals = useMemo(
    () => [...filteredDeals].sort((firstDeal, secondDeal) => secondDeal.originalIndex - firstDeal.originalIndex),
    [filteredDeals]
  );

  const latestDeal = spotlightDeals[0] || null;

  const highlightedDeal = useMemo(() => {
    if (!spotlightDeals.length) {
      return null;
    }

    return [...spotlightDeals].sort((firstDeal, secondDeal) => {
      const priorityDelta =
        Number(secondDeal.priority_score || 0) - Number(firstDeal.priority_score || 0);

      if (priorityDelta !== 0) {
        return priorityDelta;
      }

      return (
        Number(secondDeal.expected_revenue || 0) - Number(firstDeal.expected_revenue || 0)
      );
    })[0];
  }, [spotlightDeals]);

  const spotlightDeal =
    spotlightDeals.find(
      (deal) => String(deal.originalIndex) === String(selectedSpotlightDealId)
    ) || latestDeal || highlightedDeal;

  const priorityReasonLines = spotlightDeal
    ? [
        `Priority score is ${Number(spotlightDeal.priority_score || 0).toFixed(1)} because it blends win probability, stage, engagement, and risk.`,
        Number(spotlightDeal.priority_score || 0) >= 75
          ? "This pushes the deal higher in the spotlight and to the top of the ranked deals list."
          : Number(spotlightDeal.priority_score || 0) >= 50
            ? "This keeps the deal in the middle of the ranking, so it stays visible but not dominant."
            : "This keeps the deal lower in the ranking, which signals it may need more attention before moving forward."
      ]
    : [];

  const riskBreakdown = useMemo(() => {
    if (!filteredDeals.length) {
      return [];
    }

    return [
      { key: 0, label: "Low", count: filteredDeals.filter((deal) => Number(deal.risk) === 0).length },
      { key: 1, label: "Medium", count: filteredDeals.filter((deal) => Number(deal.risk) === 1).length },
      { key: 2, label: "High", count: filteredDeals.filter((deal) => Number(deal.risk) === 2).length },
      { key: 3, label: "Critical", count: filteredDeals.filter((deal) => Number(deal.risk) === 3).length }
    ].map((item) => ({
      ...item,
      percentage: (item.count / filteredDeals.length) * 100
    }));
  }, [filteredDeals]);

  const summarizedReasons = useMemo(() => {
    if (!filteredDeals.length) {
      return [];
    }

    const reasonMap = new Map();
    filteredDeals.forEach((deal) => {
      (deal.explanation || []).forEach((reason) => {
        reasonMap.set(reason, (reasonMap.get(reason) || 0) + 1);
      });
    });

    return Array.from(reasonMap.entries())
      .sort((firstEntry, secondEntry) => secondEntry[1] - firstEntry[1])
      .slice(0, 4)
      .map(([reason, count]) => ({
        reason,
        count,
        percentage: (count / filteredDeals.length) * 100
      }));
  }, [filteredDeals]);

  const handleSpotlightChange = (event) => {
    setSelectedSpotlightDealId(event.target.value);
  };

  const handleDatasetSubmit = async (event) => {
    event.preventDefault();

    if (!selectedDatasetFiles.length || typeof onDatasetUpload !== "function") {
      return;
    }

    await onDatasetUpload(selectedDatasetFiles);
    setSelectedDatasetFiles([]);
    event.target.reset();
  };

  return (
    <section className="dashboard-grid">
      {currentUser?.role === "admin" ? (
        <section className="dashboard-panel dataset-upload-panel">
          <div className="panel-header">
            <span className="panel-kicker">Admin Tools</span>
            <h2>Upload Kaggle CSV and retrain</h2>
            <p>
              Drop in the Kaggle CRM opportunities CSV, then retrain the model from the browser.
            </p>
          </div>

          <form className="dataset-upload-form" onSubmit={handleDatasetSubmit}>
            <label className="control-group control-group-wide">
              <span>CRM CSV, ZIP, or folder of CSV files</span>
              <input
                type="file"
                accept=".csv,.zip"
                multiple
                webkitdirectory=""
                onChange={(event) => setSelectedDatasetFiles(Array.from(event.target.files || []))}
              />
            </label>

            <div className="form-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={!selectedDatasetFiles.length || uploadingDataset}
              >
                {uploadingDataset ? "Training..." : "Upload & Train"}
              </button>
            </div>
          </form>

          {datasetUploadMessage ? (
            <div className="success-message">{datasetUploadMessage}</div>
          ) : null}
          {datasetUploadError ? <div className="field-error">{datasetUploadError}</div> : null}
        </section>
      ) : null}

      <aside className="dashboard-panel dashboard-panel-form">
        <div className="panel-header">
          <span className="panel-kicker">Input</span>
          <h2>Add a New Deal</h2>
          <p>Submit an opportunity to score it and add it to the pipeline view.</p>
        </div>

        <DealForm
          addDeal={addDeal}
          currentUser={currentUser}
          employeeOptions={employeeOptions}
        />
      </aside>

      <div className="dashboard-main">
        <section className="stats-grid">
          <article className="stat-card">
            <span>Tracked Deals</span>
            <strong>{filteredDeals.length}</strong>
            <p>Visible after current filters.</p>
          </article>

          <article className="stat-card">
            <span>Expected Revenue</span>
            <strong>
              Rs. {totalExpectedRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </strong>
            <p>Combined value from scored deals.</p>
          </article>

          <article className="stat-card">
            <span>Average Win Rate</span>
            <strong>{(averageWinRate * 100).toFixed(1)}%</strong>
            <p>Mean model confidence across the filtered set.</p>
          </article>

          <article className="stat-card">
            <span>Pipeline Stage</span>
            <strong>{highestStage ? stageLabels[highestStage] : "No deals yet"}</strong>
            <p>Most advanced stage in the current set.</p>
          </article>
        </section>

        <section className="dashboard-panel filter-panel">
          <div className="panel-header">
            <span className="panel-kicker">Explore</span>
            <h2>Filter and Search</h2>
          </div>

          <div className="filter-grid">
            <label className="control-group control-group-wide">
              <span>Search deal value</span>
              <input
                placeholder="Type a deal value"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>

            <label className="control-group">
              <span>Stage</span>
              <select
                value={stageFilter}
                onChange={(event) => setStageFilter(event.target.value)}
              >
                <option value="">All Stages</option>
                <option value="1">Prospecting</option>
                <option value="2">Qualification</option>
                <option value="3">Proposal</option>
                <option value="4">Negotiation</option>
                <option value="5">Closed</option>
              </select>
            </label>

            <label className="control-group">
              <span>Risk</span>
              <select
                value={riskFilter}
                onChange={(event) => setRiskFilter(event.target.value)}
              >
                <option value="">All Risk</option>
                <option value="0">Low</option>
                <option value="1">Medium</option>
                <option value="2">High</option>
                <option value="3">Critical</option>
              </select>
            </label>
          </div>
        </section>

        <section className="insights-grid">
          <article className="dashboard-panel">
            <div className="panel-header">
              <h2>Deal Spotlight</h2>
              <p>The strongest currently visible deal based on priority score.</p>
            </div>

            {spotlightDeals.length ? (
              <div className="spotlight-card">
                <label className="control-group spotlight-select">
                  <span>Choose deal</span>
                  <select
                    value={selectedSpotlightDealId}
                    onChange={handleSpotlightChange}
                  >
                    <option value="">Current Deal</option>
                    {spotlightDeals.slice(1).map((deal, index) => (
                      <option key={deal.originalIndex} value={deal.originalIndex}>
                        Deal {index + 1}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="spotlight-row">
                  <span>Deal value</span>
                  <strong>Rs. {Number(spotlightDeal.deal_value || 0).toLocaleString()}</strong>
                </div>
                <div className="spotlight-row">
                  <span>Stage</span>
                  <strong>{stageLabels[spotlightDeal.stage] || `Stage ${spotlightDeal.stage}`}</strong>
                </div>
                <div className="spotlight-row">
                  <span>Win probability</span>
                  <strong>{(Number(spotlightDeal.win_probability || 0) * 100).toFixed(1)}%</strong>
                </div>
                <div className="spotlight-row">
                  <span>Risk band</span>
                  <strong>{riskLabels[spotlightDeal.risk] || `Risk ${spotlightDeal.risk}`}</strong>
                </div>
                <div className="spotlight-row">
                  <span>Priority score</span>
                  <strong>
                    {Number(spotlightDeal.priority_score || 0).toFixed(1)} / 100
                    {" "}
                    <span className="priority-label">
                      {spotlightDeal.priority_label || "Low"}
                    </span>
                  </strong>
                </div>
                <div className="spotlight-row spotlight-row-block">
                  <span>Main reasons</span>
                  <ul className="explanation-list">
                    {(spotlightDeal.explanation || []).map((reason, index) => (
                      <li key={index}>{reason}</li>
                    ))}
                    {priorityReasonLines.map((reason, index) => (
                      <li key={`priority-${index}`}>{reason}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="empty-state compact-empty-state">
                <h3>No current deal</h3>
                <p>Add a deal or adjust filters to see a focused deal summary here.</p>
              </div>
            )}
          </article>

          <article className="dashboard-panel">
            <div className="panel-header">
              <span className="panel-kicker">Risk Split</span>
              <h2>Filtered Deal Percentage</h2>
              <p>Percentage of currently visible deals in each risk category.</p>
            </div>

            {riskBreakdown.length ? (
              <div className="risk-summary-list">
                {riskBreakdown
                  .filter((item) => item.count > 0)
                  .map((item) => (
                    <div key={item.key} className="risk-summary-item">
                      <div className="risk-summary-top">
                        <span>{item.label}</span>
                        <strong>{item.percentage.toFixed(1)}%</strong>
                      </div>
                      <div className="risk-progress-track">
                        <div
                          className={`risk-progress-fill risk-${item.key}`}
                          style={{ width: `${item.percentage}%` }}
                        />
                      </div>
                      <p>{item.count} deal(s) in the current filtered result.</p>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="empty-state compact-empty-state">
                <h3>No risk summary yet</h3>
                <p>Risk percentages will appear after deals are added.</p>
              </div>
            )}
          </article>
        </section>

        <section className="dashboard-panel">
          <div className="panel-header">
            <span className="panel-kicker">Reason Summary</span>
            <h2>Why the Current Deals Look This Way</h2>
            <p>Common explanation themes across the currently filtered deals.</p>
          </div>

          {summarizedReasons.length ? (
            <div className="reason-summary-grid">
              {summarizedReasons.map((item, index) => (
                <article key={index} className="reason-card">
                  <strong>{item.percentage.toFixed(1)}%</strong>
                  <p>{item.reason}</p>
                  <span>{item.count} matching deal explanation(s)</span>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state compact-empty-state">
              <h3>No reason summary yet</h3>
              <p>Add and filter deals to see the most common explanation patterns.</p>
            </div>
          )}
        </section>

        <section className="dashboard-panel chart-panel">
          <div className="panel-header">
            <span className="panel-kicker">Trend</span>
            <h2>Revenue Snapshot</h2>
            <p>Compare expected revenue across currently visible deals.</p>
          </div>

          <DealChart deals={filteredDeals} />
        </section>
      </div>
    </section>
  );
}

export default Dashboard;
