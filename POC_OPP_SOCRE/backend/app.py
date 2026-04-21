from pathlib import Path
import json

import joblib
import pandas as pd
from flask import Flask, jsonify, request
from flask_cors import CORS

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "model.pkl"
SCALER_PATH = BASE_DIR / "scaler.pkl"
FEATURE_COLUMNS = [
    "deal_value",
    "stage",
    "engagement_score",
    "days_in_pipeline",
    "num_interactions",
    "decision_maker_involved",
]

app = Flask(__name__)
CORS(app)

model = joblib.load(MODEL_PATH)
scaler = joblib.load(SCALER_PATH)


def generate_explanation(data):
    reasons = []

    if data["engagement_score"] > 75:
        reasons.append("High engagement increases win probability")
    elif data["engagement_score"] < 50:
        reasons.append("Low engagement reduces win chances")

    if data["decision_maker_involved"] == 1:
        reasons.append("Decision maker involvement improves deal success")
    else:
        reasons.append("No decision maker involved increases risk")

    if data["days_in_pipeline"] > 40:
        reasons.append("Deal stuck too long in pipeline increases delivery risk")
    else:
        reasons.append("Deal is progressing at a healthy pace")

    if data["stage"] >= 4:
        reasons.append("Advanced pipeline stage supports a stronger close outlook")
    else:
        reasons.append("Early stage deal still needs more pipeline progression")

    if data["num_interactions"] >= 10:
        reasons.append("Frequent interactions suggest healthy buyer activity")
    else:
        reasons.append("Low interaction count may signal weaker momentum")

    return reasons


def calculate_priority_score(probability, data, risk_score):
    stage_weight = data["stage"] / 5
    engagement_weight = data["engagement_score"] / 100
    risk_weight = 1 - (risk_score / 3)

    score = (
        (probability * 0.5)
        + (stage_weight * 0.25)
        + (engagement_weight * 0.15)
        + (risk_weight * 0.10)
    ) * 100

    return round(max(0, min(score, 100)), 2)


def classify_priority(score):
    if score >= 75:
        return "High"
    if score >= 50:
        return "Medium"
    return "Low"


def calculate_risk_score(data):
    risk_score = 0

    if data["engagement_score"] < 50:
        risk_score += 1
    if data["decision_maker_involved"] == 0:
        risk_score += 1
    if data["days_in_pipeline"] > 40:
        risk_score += 1

    return min(3, risk_score)


def _to_float(value, default=0.0):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _parse_date(value):
    parsed = pd.to_datetime(value, errors="coerce", utc=True)
    if pd.isna(parsed):
        return None
    return parsed


def _days_between(start, end=None):
    if start is None:
        return None

    end = end or pd.Timestamp.utcnow()
    delta = end - start
    return max(0, int(delta.total_seconds() // 86400))


def _risk_band(score):
    if score < 35:
        return "Low"
    if score < 70:
        return "Medium"
    if score < 85:
        return "High"
    return "Critical"


def _suggested_action(activity_count, days_since_update, stage_stalled_days, risk_increase, trend_delta):
    if activity_count <= 1 or (days_since_update is not None and days_since_update >= 10):
        return "Schedule a meeting"
    if stage_stalled_days is not None and stage_stalled_days >= 14:
        return "Follow up with client"
    if risk_increase >= 12 or trend_delta > 0:
        return "Escalate internally"
    return "Review with owner"


def compute_immediate_action_deals(deals, limit=8):
    now = pd.Timestamp.utcnow()
    output = []

    for index, deal in enumerate(deals):
        current_risk = _to_float(deal.get("risk_score"))
        if current_risk == 0 and deal.get("risk") is not None:
            current_risk = _to_float(deal.get("risk")) * 33
        if current_risk == 0 and deal.get("priority_score") is not None:
            current_risk = max(0, 100 - _to_float(deal.get("priority_score")))

        probability = _to_float(deal.get("probability", deal.get("win_probability", 0)))
        activity_count = int(_to_float(deal.get("activity_count", deal.get("num_interactions", 0))))

        last_updated = _parse_date(
            deal.get("last_updated_date")
            or deal.get("updated_at")
            or deal.get("last_activity_date")
        )
        days_since_update = _days_between(last_updated, now)

        stage_updated = _parse_date(
            deal.get("stage_last_updated_date")
            or deal.get("stage_updated_date")
            or deal.get("stage_changed_date")
            or deal.get("stage_updated_at")
        ) or last_updated
        stage_stalled_days = _days_between(stage_updated, now)

        history = deal.get("risk_history") if isinstance(deal.get("risk_history"), list) else []
        trend_delta = 0
        if len(history) >= 2:
            trend_delta = _to_float(history[-1]) - _to_float(history[-2])

        risk_increase = 0
        reasons = []

        if trend_delta > 0:
            risk_increase += min(30, trend_delta * 1.5)
            reasons.append(f"Risk score is trending up by {trend_delta:.1f} points.")

        if days_since_update is not None and days_since_update >= 5:
            risk_increase += 28 if days_since_update >= 10 else 18 if days_since_update >= 7 else 10
            reasons.append(f"No recent update for {days_since_update} day(s).")

        if activity_count <= 2:
            risk_increase += 25 if activity_count == 0 else 15
            reasons.append(f"Low activity count ({activity_count}).")

        if stage_stalled_days is not None and stage_stalled_days >= 10:
            risk_increase += 22 if stage_stalled_days >= 21 else 14
            reasons.append(f"Deal appears stuck in the same stage for {stage_stalled_days} day(s).")

        if probability < 0.35:
            risk_increase += 10
            reasons.append("Win probability is still weak.")

        projected_risk = max(0, min(100, current_risk + risk_increase))
        has_concern = (
            trend_delta > 0
            or (days_since_update is not None and days_since_update >= 5)
            or activity_count <= 2
            or (stage_stalled_days is not None and stage_stalled_days >= 10)
            or current_risk >= 40
        )

        if not has_concern:
            continue

        priority_score = max(
            0,
            min(
                100,
                projected_risk * 0.45
                + min((days_since_update or 0) * 6, 30)
                + min(max(0, 3 - activity_count) * 12, 36)
                + min((stage_stalled_days or 0) * 4, 28)
                + min(max(0, trend_delta) * 2.5, 20),
            ),
        )

        deal_name = (
            deal.get("deal_name")
            or deal.get("name")
            or deal.get("deal_id")
            or f"Deal {index + 1}"
        )

        output.append(
            {
                "deal_name": deal_name,
                "current_risk": round(current_risk, 2),
                "current_risk_label": _risk_band(current_risk),
                "predicted_risk_trend": f"{_risk_band(current_risk)} -> {_risk_band(projected_risk)}",
                "reason": " ".join(reasons) if reasons else "Monitoring signals are beginning to weaken.",
                "suggested_action": _suggested_action(
                    activity_count,
                    days_since_update,
                    stage_stalled_days,
                    risk_increase,
                    trend_delta,
                ),
                "priority_score": round(priority_score, 2),
            }
        )

    output.sort(key=lambda item: item["priority_score"], reverse=True)
    return output[:limit]


def validate_payload(payload):
    if not isinstance(payload, dict):
        return None, "Request body must be a JSON object."

    normalized = {}

    for field in FEATURE_COLUMNS:
        if field not in payload:
            return None, f"Missing required field: {field}"

        value = payload[field]
        if value in ("", None):
            return None, f"Field '{field}' cannot be empty."

        try:
            normalized[field] = float(value)
        except (TypeError, ValueError):
            return None, f"Field '{field}' must be numeric."

    normalized["stage"] = int(normalized["stage"])
    normalized["decision_maker_involved"] = int(normalized["decision_maker_involved"])
    normalized["num_interactions"] = int(normalized["num_interactions"])
    normalized["days_in_pipeline"] = int(normalized["days_in_pipeline"])

    if normalized["deal_value"] <= 0:
        return None, "Deal value must be greater than 0."
    if normalized["stage"] not in {1, 2, 3, 4, 5}:
        return None, "Stage must be between 1 and 5."
    if not 0 <= normalized["engagement_score"] <= 100:
        return None, "Engagement score must be between 0 and 100."
    if normalized["days_in_pipeline"] < 0:
        return None, "Days in pipeline cannot be negative."
    if normalized["num_interactions"] < 0:
        return None, "Number of interactions cannot be negative."
    if normalized["decision_maker_involved"] not in {0, 1}:
        return None, "Decision maker involved must be 0 or 1."

    return normalized, None


@app.route("/")
def home():
    return jsonify(
        {
            "message": "Opportunity scoring API is running.",
            "status": "ok",
            "features": FEATURE_COLUMNS,
        }
    )


@app.route("/health")
def health():
    return jsonify({"status": "ok", "model_loaded": True, "scaler_loaded": True})


@app.route("/predict", methods=["POST"])
def predict():
    payload = request.get_json(silent=True)
    validated_data, error = validate_payload(payload)

    if error:
        return jsonify({"error": error}), 400

    df = pd.DataFrame([validated_data], columns=FEATURE_COLUMNS)
    df_scaled = scaler.transform(df)

    probability = float(model.predict_proba(df_scaled)[0][1])
    expected_revenue = float(probability * validated_data["deal_value"])
    risk_score = calculate_risk_score(validated_data)
    explanation = generate_explanation(validated_data)
    priority_score = calculate_priority_score(probability, validated_data, risk_score)

    return jsonify(
        {
            "win_probability": probability,
            "expected_revenue": expected_revenue,
            "risk_score": risk_score,
            "priority_score": priority_score,
            "priority_label": classify_priority(priority_score),
            "explanation": explanation,
        }
    )


@app.route("/deals/immediate-actions", methods=["GET"])
def immediate_actions():
    deals_param = request.args.get("deals")
    limit = int(request.args.get("limit", 8))

    if not deals_param:
        return jsonify({"error": "Query parameter 'deals' is required."}), 400

    try:
        deals = json.loads(deals_param)
    except json.JSONDecodeError:
        return jsonify({"error": "Query parameter 'deals' must be valid JSON."}), 400

    if not isinstance(deals, list):
        return jsonify({"error": "Query parameter 'deals' must be a JSON list."}), 400

    return jsonify({"deals": compute_immediate_action_deals(deals, limit=limit)})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
