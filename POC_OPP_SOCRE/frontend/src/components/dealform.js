import React, { useState } from "react";

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";

const DealForm = ({ addDeal, currentUser, employeeOptions = [] }) => {
  const isAdmin = currentUser?.role === "admin";
  const defaultAssignee = isAdmin ? (employeeOptions[0]?.id || "") : currentUser?.id || "";
  const [assigneeId, setAssigneeId] = useState(defaultAssignee);
  const [dealValue, setDealValue] = useState("");
  const [stage, setStage] = useState(1);
  const [engagementScore, setEngagementScore] = useState("");
  const [daysInPipeline, setDaysInPipeline] = useState("");
  const [numInteractions, setNumInteractions] = useState("");
  const [decisionMakerInvolved, setDecisionMakerInvolved] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [predictionSummary, setPredictionSummary] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!currentUser) {
      return;
    }

    if (dealValue === "") {
      setSubmitError("Deal value is required.");
      return;
    }

    if (decisionMakerInvolved === "") {
      setSubmitError("Please choose whether the decision maker is involved.");
      return;
    }

    const selectedEmployee =
      isAdmin
        ? employeeOptions.find((employee) => employee.id === assigneeId) || employeeOptions[0]
        : currentUser;

    const predictionPayload = {
      deal_value: Number(dealValue),
      stage: Number(stage),
      engagement_score: Number(engagementScore || 0),
      days_in_pipeline: Number(daysInPipeline || 0),
      num_interactions: Number(numInteractions || 0),
      decision_maker_involved: Number(decisionMakerInvolved)
    };

    setSubmitting(true);
    setSubmitError("");

    try {
      const response = await fetch(`${API_BASE_URL}/predict`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(predictionPayload)
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to predict deal scores.");
      }

      addDeal({
        employee_id: selectedEmployee?.id || currentUser.id,
        employee_name: selectedEmployee?.name || currentUser.name,
        deal_value: Number(dealValue),
        stage: Number(stage),
        engagement_score: Number(engagementScore || 0),
        days_in_pipeline: Number(daysInPipeline || 0),
        num_interactions: Number(numInteractions || 0),
        decision_maker_involved: Number(decisionMakerInvolved),
        ...data
      });

      setPredictionSummary({
        winProbability: Number(data.win_probability || 0),
        expectedRevenue: Number(data.expected_revenue || 0),
        priorityScore: Number(data.priority_score || 0),
        priorityLabel: data.priority_label || "Low",
        explanation: Array.isArray(data.explanation) ? data.explanation : []
      });

      setDealValue("");
      setStage(1);
      setEngagementScore("");
      setDaysInPipeline("");
      setNumInteractions("");
      setDecisionMakerInvolved("");
      if (isAdmin) {
        setAssigneeId(employeeOptions[0]?.id || "");
      }
    } catch (error) {
      setSubmitError(error.message || "Unable to add deal.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="deal-form" onSubmit={handleSubmit}>
      <div className="employee-banner">
        <span className="panel-kicker">Assigned To</span>
        <strong>
          {currentUser
            ? `${currentUser.name} (${currentUser.id})`
            : "Please log in"}
        </strong>
      </div>

      <div className="form-grid">
        {isAdmin ? (
          <label className="control-group control-group-wide">
            <span>Assign Employee</span>
            <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              {employeeOptions.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name} ({employee.id})
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className="control-group control-group-wide">
          <span>Deal Value</span>
          <input
            type="number"
            placeholder="Type a deal value"
            value={dealValue}
            onChange={(e) => setDealValue(e.target.value)}
          />
        </label>

        <label className="control-group">
          <span>Stage</span>
          <select value={stage} onChange={(e) => setStage(Number(e.target.value))}>
            <option value={1}>Prospecting</option>
            <option value={2}>Qualification</option>
            <option value={3}>Proposal</option>
            <option value={4}>Negotiation</option>
            <option value={5}>Closed</option>
          </select>
        </label>

        <label className="control-group">
          <span>Engagement Score</span>
          <input
            type="number"
            placeholder="How strong is the engagement?"
            value={engagementScore}
            onChange={(e) => setEngagementScore(e.target.value)}
          />
        </label>

        <label className="control-group">
          <span>Days in Pipeline</span>
          <input
            type="number"
            placeholder="Enter days in pipeline"
            value={daysInPipeline}
            onChange={(e) => setDaysInPipeline(e.target.value)}
          />
        </label>

        <label className="control-group">
          <span>Meetings / Follow-ups</span>
          <input
            type="number"
            placeholder="How many meetings or follow-ups?"
            value={numInteractions}
            onChange={(e) => setNumInteractions(e.target.value)}
          />
        </label>
        <label className="control-group">
          <span>Decision Maker Involved</span>
          <select
            value={decisionMakerInvolved}
            onChange={(e) => setDecisionMakerInvolved(e.target.value)}
          >
            <option value="">Select Yes or No</option>
            <option value={1}>Yes</option>
            <option value={0}>No</option>
          </select>
        </label>

        <div className="control-group control-group-wide">
          <span>Field Guidance</span>
          <p className="field-help">
            Engagement Score measures quality or strength of buyer interest. Number of
            Meetings / Follow-ups counts how many times your team touched the deal. They are
            related, but not the same.
          </p>
        </div>
      </div>

      {predictionSummary ? (
        <section className="prediction-summary-card">
          <div className="prediction-summary-top">
            <div>
              <span className="panel-kicker">Live Model Result</span>
              <h3>Estimated Win Probability</h3>
            </div>
            <strong className="prediction-summary-score">
              {(predictionSummary.winProbability * 100).toFixed(1)}%
            </strong>
          </div>

          <div className="prediction-summary-bar">
            <div
              className="prediction-summary-fill"
              style={{ width: `${Math.max(6, predictionSummary.winProbability * 100)}%` }}
            />
          </div>

          <div className="prediction-summary-grid">
            <div>
              <span>Expected revenue</span>
              <strong>Rs. {predictionSummary.expectedRevenue.toLocaleString()}</strong>
            </div>
            <div>
              <span>Priority score</span>
              <strong>
                {predictionSummary.priorityScore.toFixed(1)} / 100
                <span className="prediction-summary-pill">{predictionSummary.priorityLabel}</span>
              </strong>
            </div>
          </div>

          {predictionSummary.explanation.length ? (
            <ul className="prediction-summary-list">
              {predictionSummary.explanation.slice(0, 3).map((reason, index) => (
                <li key={index}>{reason}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {submitError ? <div className="field-error">{submitError}</div> : null}

      <button type="submit" className="primary-button" disabled={!currentUser || submitting}>
        {submitting ? "Scoring..." : "Add Deal"}
      </button>
    </form>
  );
};

export default DealForm;
