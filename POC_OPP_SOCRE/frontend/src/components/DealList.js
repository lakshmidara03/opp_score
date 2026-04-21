import React, { useMemo, useState } from "react";
import { getImmediateActionDeals } from "../utils/immediateAction";
import InteractionTimeline from "./InteractionTimeline";

const riskLabels = {
  0: "Low",
  1: "Medium",
  2: "High",
  3: "Critical"
};

const getEmployeeLabel = (deal) => {
  const employeeName = String(deal.employee_name || "Unassigned Employee").trim();
  const employeeId = String(deal.employee_id || "").trim();

  if (!employeeId) {
    return "Unassigned Employee";
  }

  return employeeName ? `${employeeName} (${employeeId})` : `Employee ${employeeId}`;
};

const hasActivity = (deal) =>
  (Array.isArray(deal.activity_history) && deal.activity_history.length > 0) ||
  Number(deal.num_interactions || 0) > 0;

function DealList({
  deals,
  currentUser,
  deleteDeal,
  updateDeal,
  clearAllDeals,
  exportDeals
}) {
  const [editingDealId, setEditingDealId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [editError, setEditError] = useState("");

  const sortedDeals = useMemo(
    () =>
      [...deals].sort((firstDeal, secondDeal) => {
        const firstIsUrgent = Number(firstDeal.priority_score || 0) >= 40;
        const secondIsUrgent = Number(secondDeal.priority_score || 0) >= 40;

        if (firstIsUrgent !== secondIsUrgent) {
          return secondIsUrgent ? 1 : -1;
        }

        const priorityDelta =
          Number(secondDeal.priority_score || 0) - Number(firstDeal.priority_score || 0);

        if (priorityDelta !== 0) {
          return priorityDelta;
        }

        return Number(secondDeal.expected_revenue || 0) - Number(firstDeal.expected_revenue || 0);
      }),
    [deals]
  );

  const immediateActionDealIds = useMemo(
    () => new Set(getImmediateActionDeals(sortedDeals, 8).map((item) => item.sourceDeal.id)),
    [sortedDeals]
  );

  const topDeal = sortedDeals[0];
  const totalRevenue = sortedDeals.reduce(
    (sum, deal) => sum + Number(deal.expected_revenue || 0),
    0
  );

  const groupedDeals = useMemo(() => {
    const groups = new Map();

    sortedDeals.forEach((deal) => {
      const employeeLabel = getEmployeeLabel(deal);

      if (!groups.has(employeeLabel)) {
        groups.set(employeeLabel, []);
      }

      groups.get(employeeLabel).push(deal);
    });

    return Array.from(groups.entries())
      .map(([accountName, accountDeals]) => {
        const dealsForAccount = [...accountDeals].sort((firstDeal, secondDeal) => {
          const firstIsUrgent = immediateActionDealIds.has(firstDeal.id);
          const secondIsUrgent = immediateActionDealIds.has(secondDeal.id);

          if (firstIsUrgent !== secondIsUrgent) {
            return secondIsUrgent ? 1 : -1;
          }

          const priorityDelta =
            Number(secondDeal.priority_score || 0) - Number(firstDeal.priority_score || 0);

          if (priorityDelta !== 0) {
            return priorityDelta;
          }

          return (
            Number(secondDeal.expected_revenue || 0) - Number(firstDeal.expected_revenue || 0)
          );
        });

        const accountRevenue = accountDeals.reduce(
          (sum, deal) => sum + Number(deal.expected_revenue || 0),
          0
        );

        return {
          accountName,
          deals: dealsForAccount,
          dealCount: accountDeals.length,
          accountRevenue,
          highestPriority: Math.max(...accountDeals.map((deal) => Number(deal.priority_score || 0))),
          hasImmediateAction: accountDeals.some((deal) => immediateActionDealIds.has(deal.id))
        };
      })
      .sort((firstGroup, secondGroup) => {
        if (firstGroup.hasImmediateAction !== secondGroup.hasImmediateAction) {
          return secondGroup.hasImmediateAction ? 1 : -1;
        }

        const priorityDelta = secondGroup.highestPriority - firstGroup.highestPriority;

        if (priorityDelta !== 0) {
          return priorityDelta;
        }

        return secondGroup.accountRevenue - firstGroup.accountRevenue;
      });
  }, [immediateActionDealIds, sortedDeals]);

  const startEdit = (deal) => {
    setEditingDealId(deal.id);
    setEditError("");
    setEditForm({
      employee_name: deal.employee_name || "",
      employee_id: deal.employee_id || "",
      deal_value: deal.deal_value || "",
      stage: deal.stage || 1,
      engagement_score: deal.engagement_score || 0,
      days_in_pipeline: deal.days_in_pipeline || 0,
      num_interactions: deal.num_interactions || 0,
      decision_maker_involved: deal.decision_maker_involved || 0
    });
  };

  const cancelEdit = () => {
    setEditingDealId(null);
    setEditForm({});
    setEditError("");
  };

  const saveEdit = async (dealId) => {
    setSavingId(dealId);
    setEditError("");

    try {
      await updateDeal(dealId, editForm);
      cancelEdit();
    } catch (saveError) {
      setEditError(saveError.message || "Unable to update deal.");
    } finally {
      setSavingId(null);
    }
  };

  const updateField = (field, value) => {
    setEditForm((current) => ({ ...current, [field]: value }));
  };

  return (
    <div>
      <div className="panel-header panel-header-inline">
        <div>
          <span className="panel-kicker">Leaderboard</span>
          <h2>Ranked Deals</h2>
        </div>
        <div className="list-summary">
          <span>Total Expected Revenue</span>
          <strong>
            Rs. {totalRevenue.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </strong>
        </div>
      </div>

      <div className="table-actions">
        <button
          type="button"
          className="ghost-button"
          onClick={exportDeals}
          disabled={!sortedDeals.length}
        >
          Export CSV
        </button>
        <button
          type="button"
          className="ghost-button danger-button"
          onClick={clearAllDeals}
          disabled={!sortedDeals.length}
        >
          Clear All
        </button>
      </div>

      {topDeal ? (
        <div className="top-deal-banner">
          <div>
            <span className="top-deal-label">Top Deal</span>
            <strong>Rs. {Number(topDeal.deal_value).toLocaleString()}</strong>
          </div>
          <p>
            Expected revenue Rs.{" "}
            {Number(topDeal.expected_revenue || 0).toLocaleString(undefined, {
              maximumFractionDigits: 2
            })}
          </p>
        </div>
      ) : null}

      {groupedDeals.length ? (
        <div className="account-group-list">
          {groupedDeals.map((group) => (
            <section key={group.accountName} className="account-group-card">
              <div className="panel-header panel-header-inline">
                <div>
                  <span className="panel-kicker">Employee</span>
                  <h2>{group.accountName}</h2>
                  <p>
                    {group.dealCount} deal{group.dealCount === 1 ? "" : "s"} for this employee
                  </p>
                </div>
                <div className="list-summary">
                  <span>Employee Revenue</span>
                  <strong>
                    Rs. {group.accountRevenue.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </strong>
                </div>
              </div>

              <div className="deal-record-list">
                {group.deals.map((deal) => (
                  <article
                    key={deal.id}
                    className={[
                      "deal-record-card",
                      deal.id === topDeal.id ? "top-deal-row" : "",
                      immediateActionDealIds.has(deal.id) ? "urgent-deal-row" : ""
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <div className="deal-record-scroll">
                      <div className="deal-record-grid deal-record-grid-head">
                        <span>Employee</span>
                        <span>Deal Value</span>
                        <span>Probability</span>
                        <span>Expected Revenue</span>
                        <span>Risk</span>
                        <span>Priority</span>
                        <span>Explanation</span>
                        <span>Action</span>
                      </div>

                      <div className="deal-record-grid deal-record-grid-body">
                        <div>
                          <div className="deal-id-wrap">
                            <strong className="account-name-cell">{getEmployeeLabel(deal)}</strong>
                            <span className="account-deal-count">
                              {group.deals.filter(
                                (item) => getEmployeeLabel(item) === getEmployeeLabel(deal)
                              ).length > 1
                                ? "Multiple deals"
                                : "Single deal"}
                            </span>
                            {immediateActionDealIds.has(deal.id) ? (
                              <span className="urgent-badge" title="Immediate action needed">
                                &#9888; Top priority
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div>Rs. {Number(deal.deal_value || 0).toLocaleString()}</div>
                        <div>{(Number(deal.win_probability || 0) * 100).toFixed(1)}%</div>
                        <div>
                          Rs.{" "}
                          {Number(deal.expected_revenue || 0).toLocaleString(undefined, {
                            maximumFractionDigits: 2
                          })}
                        </div>
                        <div>
                          <div className="risk-cell">
                            <span className={`risk-pill risk-${deal.risk}`}>
                              {riskLabels[deal.risk] || `Risk ${deal.risk}`}
                            </span>
                            {immediateActionDealIds.has(deal.id) ? (
                              <span className="risk-warning-text">Needs attention</span>
                            ) : null}
                          </div>
                        </div>
                        <div>
                          <div className="priority-cell">
                            <strong>{Number(deal.priority_score || 0).toFixed(1)}</strong>
                            <span>{deal.priority_label || "Low"}</span>
                          </div>
                        </div>
                        <div>
                          <ul className="explanation-list">
                            {deal.explanation && deal.explanation.length > 0 ? (
                              deal.explanation.map((reason, reasonIndex) => (
                                <li key={reasonIndex}>{reason}</li>
                              ))
                            ) : (
                              <li className="empty-copy">No explanation available</li>
                            )}
                          </ul>
                        </div>
                        <div>
                          <div className="table-row-actions">
                            <button
                              type="button"
                              className="ghost-button"
                              onClick={() => startEdit(deal)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="ghost-button danger-button"
                              onClick={() => deleteDeal(deal.id)}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {hasActivity(deal) ? (
                      <div className="deal-record-activity">
                        <InteractionTimeline deal={deal} />
                      </div>
                    ) : null}

                    {editingDealId === deal.id ? (
                      <div className="deal-record-edit">
                        <div className="edit-row-grid">
                          <label className="control-group">
                            <span>Employee</span>
                            <input
                              type="text"
                              value={editForm.employee_name || ""}
                              onChange={(event) =>
                                updateField("employee_name", event.target.value)
                              }
                            />
                          </label>
                          <label className="control-group">
                            <span>Deal value</span>
                            <input
                              type="number"
                              value={editForm.deal_value}
                              onChange={(event) => updateField("deal_value", event.target.value)}
                            />
                          </label>
                          <label className="control-group">
                            <span>Stage</span>
                            <select
                              value={editForm.stage}
                              onChange={(event) => updateField("stage", event.target.value)}
                            >
                              <option value={1}>1 - Prospecting</option>
                              <option value={2}>2 - Qualification</option>
                              <option value={3}>3 - Proposal</option>
                              <option value={4}>4 - Negotiation</option>
                              <option value={5}>5 - Closed</option>
                            </select>
                          </label>
                          <label className="control-group">
                            <span>Engagement score</span>
                            <input
                              type="number"
                              value={editForm.engagement_score}
                              onChange={(event) =>
                                updateField("engagement_score", event.target.value)
                              }
                            />
                          </label>
                          <label className="control-group">
                            <span>Days in pipeline</span>
                            <input
                              type="number"
                              value={editForm.days_in_pipeline}
                              onChange={(event) =>
                                updateField("days_in_pipeline", event.target.value)
                              }
                            />
                          </label>
                          <label className="control-group">
                            <span>Meetings / Follow-ups</span>
                            <input
                              type="number"
                              value={editForm.num_interactions}
                              onChange={(event) =>
                                updateField("num_interactions", event.target.value)
                              }
                            />
                          </label>
                          <label className="control-group">
                            <span>Decision maker involved</span>
                            <select
                              value={editForm.decision_maker_involved}
                              onChange={(event) =>
                                updateField("decision_maker_involved", event.target.value)
                              }
                            >
                              <option value={0}>No</option>
                              <option value={1}>Yes</option>
                            </select>
                          </label>
                        </div>
                        {editError ? <div className="field-error edit-error">{editError}</div> : null}
                        <div className="edit-row-actions">
                          <button
                            type="button"
                            className="ghost-button"
                            onClick={() => saveEdit(deal.id)}
                            disabled={savingId === deal.id}
                          >
                            {savingId === deal.id ? "Saving..." : "Save"}
                          </button>
                          <button
                            type="button"
                            className="ghost-button danger-button"
                            onClick={cancelEdit}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <h3>No deals found</h3>
          <p>Add a deal or adjust the filters to see ranked opportunities here.</p>
        </div>
      )}
    </div>
  );
}

export default DealList;
