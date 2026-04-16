# Business Requirements Document

## Project Name
Opportunity Scoring Dashboard

## Document Control
- Version: 1.0
- Date: 2026-04-10
- Status: Draft

## 1. Executive Summary
Sales teams often manage opportunities using a mix of spreadsheets, manual judgment, and fragmented notes. This creates inconsistency in forecasting, delayed intervention on risky deals, and limited visibility into which opportunities deserve immediate attention.

This project provides a lightweight, AI-assisted opportunity scoring dashboard that helps sales teams predict deal outcomes, rank opportunities by priority, estimate expected revenue, and surface immediate actions for at-risk deals.

## 2. Business Problem
The current process for reviewing sales opportunities is inefficient and inconsistent. Sales managers and account owners need a faster, more structured way to:
- estimate the likelihood of winning a deal,
- identify high-value opportunities,
- detect warning signs early,
- prioritize the next best action,
- and review the pipeline in a single workspace.

Without an automated scoring approach, the team risks poor forecasting, missed follow-ups, and inconsistent pipeline review.

## 3. Business Objectives
- Improve visibility into the health of active opportunities.
- Provide a consistent, data-driven method for deal scoring.
- Help sales users prioritize efforts on the most valuable and risky deals.
- Reduce manual effort required for pipeline review and forecasting.
- Support faster decision-making with simple explanations and action recommendations.

## 4. Scope
### In Scope
- Create and score deals using a web interface.
- Predict win probability and expected revenue.
- Classify deals by risk and priority.
- Display ranked deal lists and forecast groupings.
- Highlight immediate action items for at-risk deals.
- Persist deal data in the browser for the current user session/device.

### Out of Scope
- Multi-user collaboration.
- Authentication and role-based access control.
- Server-side database persistence.
- CRM integration.
- Advanced workflow automation or notifications.
- Retraining pipeline orchestration and model governance.

## 5. Stakeholders
- Sales representatives
- Sales managers
- Revenue operations analysts
- Product owner / business sponsor
- Engineering team

## 6. Current State
The existing workflow is manual or semi-manual. Users typically track opportunities in isolated records, assess risk subjectively, and review forecast status without a unified scoring view.

## 7. Proposed Future State
The proposed solution centralizes opportunity review in a dashboard that:
- accepts key deal inputs,
- scores each opportunity,
- ranks deals by priority,
- shows expected revenue,
- and flags deals requiring immediate action.

## 8. Business Requirements
### BR-01 Deal Capture
The system shall allow a user to enter core opportunity details:
- deal value,
- stage,
- engagement score,
- days in pipeline,
- number of interactions,
- and decision maker involvement.

### BR-02 Predictive Scoring
The system shall calculate:
- win probability,
- expected revenue,
- risk score,
- and priority score.

### BR-03 Deal Explanation
The system shall provide a human-readable explanation of the major factors influencing the score.

### BR-04 Deal Ranking
The system shall rank deals to help users identify the strongest opportunities first.

### BR-05 Forecast Categorization
The system shall group opportunities into forecast buckets such as commit, best case, and pipeline.

### BR-06 Immediate Action Detection
The system shall surface deals that show signs of stalling or increased risk and recommend a next action.

### BR-07 Data Persistence
The system shall preserve deal data locally in the browser for the user.

## 9. Success Metrics
- Reduced time spent reviewing deals manually.
- Increased consistency in forecast review.
- Faster identification of risky opportunities.
- Improved visibility into top-ranked deals.
- Higher user adoption by sales teams.

## 10. Assumptions
- Users only need lightweight deal tracking for the current POC.
- Browser-based local persistence is acceptable for the current stage.
- Tabular opportunity data is sufficient for the model inputs.
- Users value a fast, explainable scoring output over complex workflow automation.

## 11. Constraints
- No central database is available in the current implementation.
- The model relies on a fixed set of numeric input fields.
- Scoring logic is constrained to the trained model and existing heuristics.
- The app is intended to run as a simple frontend plus backend service.

## 12. Risks
- Local-only storage can lead to data loss if browser storage is cleared.
- Static model files can become outdated if the business data changes.
- Duplicate scoring logic across frontend and backend can drift over time.
- Limited security controls may not meet enterprise deployment needs.

## 13. Business Value
- Faster and more consistent opportunity review.
- Better prioritization of sales effort.
- Improved visibility into revenue potential.
- More proactive intervention on at-risk deals.

## 14. Approval Notes
This document describes the business intent and requirements for the current opportunity scoring solution and can be used as the baseline for product planning and enhancement work.
