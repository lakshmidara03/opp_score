# Product Requirements Document

## Product Name
Opportunity Scoring Dashboard

## Document Control
- Version: 1.0
- Date: 2026-04-10
- Status: Draft

## 1. Product Overview
The Opportunity Scoring Dashboard is a web application that helps users create, score, and review sales opportunities. It combines a Python-based predictive backend with a React-based frontend to deliver a simple, explainable workflow for opportunity management.

## 2. Product Goals
- Help users predict the likelihood of winning a deal.
- Surface the most important opportunities first.
- Provide quick visibility into revenue, risk, and priority.
- Make immediate action items easy to identify.
- Keep the user experience fast, lightweight, and easy to use.

## 3. Target Users
- Sales representatives who manage individual opportunities.
- Sales managers who review pipeline health and forecast quality.
- Revenue operations users who need a compact, explainable view of deal status.

## 4. Product Principles
- Keep the workflow simple and focused.
- Use explainable outputs instead of opaque scoring only.
- Prefer fast interactions over complex navigation.
- Minimize setup and operational overhead.

## 5. User Journeys
### 5.1 Add and Score a Deal
1. User opens the dashboard.
2. User enters opportunity details in the form.
3. User submits the form.
4. The backend validates the payload and returns prediction results.
5. The frontend displays the new deal with win probability, expected revenue, risk, and priority.

### 5.2 Review Ranked Opportunities
1. User opens the all deals view.
2. User reviews deals sorted by priority and expected revenue.
3. User exports the list or removes outdated items.

### 5.3 Review Forecast Groupings
1. User opens the forecast board.
2. The system groups deals into commit, best case, and pipeline buckets.
3. User reviews revenue totals per bucket.

### 5.4 Review Immediate Actions
1. User opens the immediate actions view.
2. The system identifies risky or stalled deals.
3. User reads the recommended next action.

## 6. Functional Requirements
### FR-01 Deal Form
The application shall provide a form to capture deal value, stage, engagement score, days in pipeline, interaction count, and decision maker involvement.

### FR-02 Validation
The application shall validate required fields and numeric ranges before scoring a deal.

### FR-03 Prediction API
The backend shall expose a `/predict` endpoint that returns:
- win probability,
- expected revenue,
- risk score,
- priority score,
- priority label,
- and explanation text.

### FR-04 Deal Storage
The frontend shall store created deals locally in browser storage.

### FR-05 Deal List
The application shall display a ranked deal table with key deal attributes.

### FR-06 Filtering
The dashboard shall allow filtering by stage, risk, and search value.

### FR-07 Forecast Board
The application shall group deals into forecast buckets and show bucket totals.

### FR-08 Immediate Action Board
The application shall surface deals with warning signals and recommend a next step.

### FR-09 Charting
The application shall visualize expected revenue using a line chart.

### FR-10 Export
The application shall allow the user to export visible deals as CSV.

## 7. Non-Functional Requirements
### NFR-01 Performance
The interface shall remain responsive for small to moderate local deal lists.

### NFR-02 Usability
The application shall be easy to use without training for basic deal entry and review.

### NFR-03 Reliability
The app should fail gracefully if the prediction API is unavailable or returns invalid data.

### NFR-04 Maintainability
Business logic should remain easy to update and understand.

### NFR-05 Explainability
Predictions should include short reason strings that help users understand the outcome.

### NFR-06 Security
The current POC does not require enterprise-grade security, but production use would require authentication, authorization, and secure storage.

## 8. Technical Architecture
### Frontend
- React SPA bootstrapped with Create React App.
- Client-side state managed with React hooks.
- Browser localStorage used for local persistence.
- Recharts used for revenue visualization.

### Backend
- Python Flask API.
- CORS enabled for browser communication.
- Model artifacts loaded from serialized files.
- Pandas used to prepare the input frame for prediction.

### Machine Learning
- StandardScaler used to normalize feature inputs.
- XGBoost classifier used for win probability prediction.
- Joblib used to persist the trained model and scaler.

## 9. Data Inputs
The prediction model expects the following input fields:
- deal_value
- stage
- engagement_score
- days_in_pipeline
- num_interactions
- decision_maker_involved

## 10. Data Outputs
The system returns:
- win_probability
- expected_revenue
- risk_score
- priority_score
- priority_label
- explanation

## 11. Acceptance Criteria
- A user can submit a valid deal and receive a scored result.
- Invalid input is rejected with a clear error message.
- The deal appears in the ranked views after scoring.
- Forecast totals update correctly when deals are added or removed.
- Immediate action items appear for deals with higher risk indicators.
- CSV export works for the current visible deals list.

## 12. Dependencies
- Python runtime
- Flask
- Flask-CORS
- Pandas
- Scikit-learn
- XGBoost
- Joblib
- React
- React DOM
- React Scripts
- Recharts

## 13. Known Limitations
- No centralized database persistence.
- No authentication.
- No user roles or permissions.
- No retraining pipeline.
- No real-time sync across users or devices.
- Some scoring logic exists in both frontend and backend and may need consolidation later.

## 14. Future Enhancements
- Add database-backed persistence.
- Add user login and access control.
- Add model retraining and version tracking.
- Add API retry handling and stronger error states.
- Add activity history and audit logs.
- Add CRM integration.

## 15. Open Questions
- Should this remain a single-user POC or evolve into a shared team application?
- Should the model logic move fully into the backend to avoid duplication?
- Should deal history be persisted in a database for reporting and collaboration?

