from pathlib import Path
import json
import os
import tempfile
import sys
import zipfile

import joblib
import numpy as np
import pandas as pd
from flask import Flask, jsonify, request
from flask_cors import CORS

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from map_kaggle_dataset import map_dataframe
from train import MODEL_FEATURE_COLUMNS, train

MODEL_PATH = BASE_DIR / "model.pkl"
SCALER_PATH = BASE_DIR / "scaler.pkl"
UPLOAD_PATH = BASE_DIR / "kaggle_raw.csv"
FEATURE_COLUMNS = [
    "deal_value",
    "stage",
    "engagement_score",
    "days_in_pipeline",
    "num_interactions",
    "decision_maker_involved",
]

PIPELINE_FILENAME_HINTS = ("sales_pipeline", "pipeline")
ACCOUNT_FILENAME_HINTS = ("accounts", "account")
PRODUCT_FILENAME_HINTS = ("products", "product")
TEAM_FILENAME_HINTS = ("sales_teams", "sales_team", "teams", "team")
IGNORED_FILENAME_HINTS = ("data_dictionary", "dictionary", "schema", "readme")

app = Flask(__name__)
CORS(app)

model = joblib.load(MODEL_PATH)
scaler = joblib.load(SCALER_PATH)


def calculate_priority_score(probability, data, risk_score):
    deal_value_norm = np.log1p(max(float(data["deal_value"]), 0.0)) / np.log1p(100000.0)
    deal_value_norm = max(0.0, min(1.0, deal_value_norm)) * 100
    stage_norm = max(0.0, min(1.0, float(data["stage"]) / 5.0)) * 100
    engagement_norm = max(0.0, min(100.0, float(data["engagement_score"])))
    risk_norm = max(0.0, min(3.0, float(risk_score)))

    score = (
        (probability * 58.0)
        + (deal_value_norm * 0.14)
        + (stage_norm * 0.10)
        + (engagement_norm * 0.08)
        + (((3.0 - risk_norm) / 3.0) * 20.0)
    )

    return round(max(0, min(score, 100)), 2)


def classify_priority(score):
    if score >= 75:
        return "High"
    if score >= 50:
        return "Medium"
    return "Low"


def calculate_risk_score(probability, data):
    raw_risk = (1.0 - max(0.0, min(1.0, probability))) * 55.0

    engagement_score = float(data["engagement_score"])
    num_interactions = float(data["num_interactions"])
    decision_maker_involved = int(data["decision_maker_involved"])
    days_in_pipeline = float(data["days_in_pipeline"])
    stage = int(data["stage"])

    if engagement_score < 50:
        raw_risk += 12
    if engagement_score < 20:
        raw_risk += 10
    if num_interactions <= 1:
        raw_risk += 14
    if num_interactions == 0:
        raw_risk += 8
    if decision_maker_involved == 0:
        raw_risk += 20
    if days_in_pipeline <= 2:
        raw_risk += 6
    if days_in_pipeline > 40:
        raw_risk += 10
    if stage <= 2:
        raw_risk += 4

    if raw_risk < 20:
        return 0
    if raw_risk < 45:
        return 1
    if raw_risk < 70:
        return 2
    return 3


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


def build_model_frame(dataframe):
    frame = pd.DataFrame(index=dataframe.index)
    for column in MODEL_FEATURE_COLUMNS:
        frame[column] = dataframe[column] if column in dataframe.columns else np.nan

    frame["deal_value"] = dataframe["deal_value"]
    frame["stage"] = dataframe["stage"]
    frame["engagement_score"] = dataframe["engagement_score"]
    frame["days_in_pipeline"] = dataframe["days_in_pipeline"]
    frame["num_interactions"] = dataframe["num_interactions"]
    frame["decision_maker_involved"] = dataframe["decision_maker_involved"]

    frame["deal_value_log"] = np.log1p(frame["deal_value"].clip(lower=0))
    frame["stage_progress"] = frame["stage"] / 5.0
    frame["engagement_strength"] = frame["engagement_score"] / 100.0
    frame["interaction_density"] = frame["num_interactions"] / (frame["days_in_pipeline"] + 1.0)
    frame["pipeline_age_norm"] = frame["days_in_pipeline"].clip(0, 180) / 180.0
    frame["value_per_interaction"] = frame["deal_value"] / (frame["num_interactions"] + 1.0)
    frame["engagement_stage_signal"] = frame["engagement_strength"] * frame["stage_progress"]
    frame["decision_stage_signal"] = frame["decision_maker_involved"] * frame["stage_progress"]
    frame["late_stage_risk"] = (frame["days_in_pipeline"] / 30.0) * (1.0 - frame["stage_progress"])
    frame["pipeline_pressure"] = (
        frame["days_in_pipeline"] / 45.0
        + (1.0 - frame["engagement_strength"])
        + (1.0 - frame["decision_maker_involved"]) * 0.5
    ).clip(0, 4)

    return frame[MODEL_FEATURE_COLUMNS + [
        "deal_value_log",
        "stage_progress",
        "engagement_strength",
        "interaction_density",
        "pipeline_age_norm",
        "value_per_interaction",
        "engagement_stage_signal",
        "decision_stage_signal",
        "late_stage_risk",
        "pipeline_pressure",
    ]]


MODEL_FRAME_COLUMNS = build_model_frame(
    pd.DataFrame([{field: 0 for field in FEATURE_COLUMNS}])
).columns.tolist()


def _format_feature_reason(feature_name, raw_value, contribution):
    readable_name = feature_name.replace("_", " ")

    if feature_name == "deal_value":
        readable_name = f"deal value ({raw_value:,.0f})"
    elif feature_name == "stage":
        readable_name = f"stage ({int(raw_value)}/5)"
    elif feature_name == "engagement_score":
        readable_name = f"engagement score ({raw_value:.0f}/100)"
    elif feature_name == "days_in_pipeline":
        readable_name = f"days in pipeline ({int(raw_value)})"
    elif feature_name == "num_interactions":
        readable_name = f"interactions ({int(raw_value)})"
    elif feature_name == "decision_maker_involved":
        readable_name = "decision maker involvement" if int(raw_value) == 1 else "missing decision maker involvement"
    elif feature_name == "deal_value_log":
        readable_name = f"deal size signal ({raw_value:,.0f})"
    elif feature_name == "stage_progress":
        readable_name = f"stage progress ({raw_value * 100:.0f}%)"
    elif feature_name == "engagement_strength":
        readable_name = f"engagement strength ({raw_value * 100:.0f}%)"
    elif feature_name == "interaction_density":
        readable_name = f"interaction density ({raw_value:.2f})"
    elif feature_name == "pipeline_age_norm":
        readable_name = f"pipeline age normalization ({raw_value * 100:.0f}%)"
    elif feature_name == "value_per_interaction":
        readable_name = f"value per interaction ({raw_value:,.0f})"
    elif feature_name == "engagement_stage_signal":
        readable_name = f"engagement and stage alignment ({raw_value:.2f})"
    elif feature_name == "decision_stage_signal":
        readable_name = f"decision-maker and stage alignment ({raw_value:.2f})"
    elif feature_name == "late_stage_risk":
        readable_name = f"late-stage risk ({raw_value:.2f})"
    elif feature_name == "pipeline_pressure":
        readable_name = f"pipeline pressure ({raw_value:.2f})"

    direction = "supports" if contribution >= 0 else "pulls away from"
    return f"{readable_name} {direction} the win prediction."


def generate_explanation(data, model_frame_row, transformed_row):
    coefficients = np.asarray(model.coef_)[0]
    contributions = transformed_row * coefficients

    ranked_indices = np.argsort(np.abs(contributions))[::-1]
    reasons = []
    seen_groups = set()

    grouped_features = {
        "deal_value": {"deal_value", "deal_value_log", "value_per_interaction"},
        "stage": {"stage", "stage_progress", "engagement_stage_signal", "decision_stage_signal"},
        "engagement": {"engagement_score", "engagement_strength", "interaction_density"},
        "pipeline": {"days_in_pipeline", "pipeline_age_norm", "late_stage_risk", "pipeline_pressure"},
        "decision": {"decision_maker_involved"},
        "interactions": {"num_interactions"},
    }

    for index in ranked_indices:
        feature_name = MODEL_FRAME_COLUMNS[index]
        raw_value = model_frame_row[feature_name]
        contribution = contributions[index]

        if pd.isna(raw_value):
            continue

        group_name = next(
            (group for group, members in grouped_features.items() if feature_name in members),
            feature_name,
        )
        if group_name in seen_groups:
            continue

        seen_groups.add(group_name)
        reasons.append(_format_feature_reason(feature_name, raw_value, contribution))

        if len(reasons) >= 4:
            break

    if not reasons:
        reasons.append("The model used the provided deal fields to estimate win probability.")

    return reasons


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


def _normalize_source_name(filename):
    return Path(filename).stem.lower().strip()


def _rename_accounts_frame(df):
    rename_map = {
        "sector": "account_sector",
        "year_established": "account_year_established",
        "revenue": "account_revenue",
        "employees": "account_employees",
        "office_location": "account_office_location",
        "subsidiary_of": "account_subsidiary_of",
    }
    return df.rename(columns={key: value for key, value in rename_map.items() if key in df.columns})


def _rename_products_frame(df):
    rename_map = {
        "series": "product_series",
        "sales_price": "product_sales_price",
    }
    return df.rename(columns={key: value for key, value in rename_map.items() if key in df.columns})


def _rename_sales_teams_frame(df):
    rename_map = {
        "manager": "team_manager",
        "regional_office": "regional_office",
    }
    return df.rename(columns={key: value for key, value in rename_map.items() if key in df.columns})


def _merge_support_tables(pipeline_df, accounts_df=None, products_df=None, teams_df=None):
    merged = pipeline_df.copy()

    if accounts_df is not None and "account" in merged.columns and "account" in accounts_df.columns:
        merged = merged.merge(
            accounts_df.drop_duplicates(subset=["account"]),
            on="account",
            how="left",
        )

    if products_df is not None and "product" in merged.columns and "product" in products_df.columns:
        merged = merged.merge(
            products_df.drop_duplicates(subset=["product"]),
            on="product",
            how="left",
        )

    if teams_df is not None and "sales_agent" in merged.columns and "sales_agent" in teams_df.columns:
        merged = merged.merge(
            teams_df.drop_duplicates(subset=["sales_agent"]),
            on="sales_agent",
            how="left",
        )

    return merged


def _is_safe_zip_member(member_name, extraction_root):
    member_path = (Path(extraction_root) / member_name).resolve()
    try:
        return member_path.is_relative_to(Path(extraction_root).resolve())
    except AttributeError:
        return str(member_path).startswith(str(Path(extraction_root).resolve()))


def _collect_uploaded_csv_paths(uploaded_file, raw_path, extraction_root):
    suffix = Path(uploaded_file.filename).suffix.lower()

    if suffix == ".csv":
        return [raw_path]

    if suffix != ".zip":
        raise ValueError("Only CSV and ZIP files are supported.")

    extracted_csv_paths = []
    with zipfile.ZipFile(raw_path) as archive:
        for member in archive.infolist():
            if member.is_dir():
                continue

            member_path = Path(member.filename)
            if member_path.suffix.lower() != ".csv":
                continue

            if not _is_safe_zip_member(member.filename, extraction_root):
                raise ValueError("The ZIP file contains an unsafe path.")

            extracted_path = archive.extract(member, path=extraction_root)
            extracted_csv_paths.append(Path(extracted_path))

    if not extracted_csv_paths:
        raise ValueError("The ZIP file does not contain any CSV files.")

    return extracted_csv_paths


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
    model_frame = build_model_frame(df)
    df_scaled = scaler.transform(model_frame)
    transformed_row = np.asarray(df_scaled)[0]

    probability = float(model.predict_proba(df_scaled)[0][1])
    expected_revenue = float(probability * validated_data["deal_value"])
    risk_score = calculate_risk_score(probability, validated_data)
    explanation = generate_explanation(validated_data, model_frame.iloc[0], transformed_row)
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


@app.route("/train-from-upload", methods=["POST"])
def train_from_upload():
    uploaded_files = request.files.getlist("dataset")
    if not uploaded_files:
        return jsonify(
            {"error": "Please upload one or more CSV files, or a ZIP file, in the 'dataset' field."}
        ), 400

    valid_files = [item for item in uploaded_files if item and item.filename]
    if not valid_files:
        return jsonify({"error": "Please choose at least one file to upload."}), 400

    pipeline_frames = []
    accounts_frame = None
    products_frame = None
    teams_frame = None
    skipped_sources = []
    with tempfile.TemporaryDirectory(dir=BASE_DIR) as temp_dir:
        temp_root = Path(temp_dir)

        for index, uploaded_file in enumerate(valid_files, start=1):
            suffix = Path(uploaded_file.filename).suffix.lower() or ".csv"
            if suffix not in {".csv", ".zip"}:
                return jsonify({"error": "Only CSV and ZIP files are supported."}), 400

            raw_fd, raw_name = tempfile.mkstemp(suffix=suffix, dir=temp_root)
            os.close(raw_fd)
            raw_path = Path(raw_name)
            try:
                with open(raw_path, "wb") as temp_file:
                    uploaded_file.save(temp_file)

                extraction_root = temp_root / f"source_{index}"
                extraction_root.mkdir(parents=True, exist_ok=True)
                csv_paths = _collect_uploaded_csv_paths(uploaded_file, raw_path, extraction_root)

                for csv_index, csv_path in enumerate(csv_paths, start=1):
                    source_name = _normalize_source_name(csv_path.name)
                    source_df = pd.read_csv(csv_path)

                    if any(hint in source_name for hint in IGNORED_FILENAME_HINTS):
                        skipped_sources.append(csv_path.name)
                        continue

                    if any(hint in source_name for hint in ACCOUNT_FILENAME_HINTS):
                        accounts_frame = _rename_accounts_frame(source_df)
                        continue

                    if any(hint in source_name for hint in PRODUCT_FILENAME_HINTS):
                        products_frame = _rename_products_frame(source_df)
                        continue

                    if any(hint in source_name for hint in TEAM_FILENAME_HINTS):
                        teams_frame = _rename_sales_teams_frame(source_df)
                        continue

                    pipeline_frames.append(source_df)
            finally:
                try:
                    raw_path.unlink(missing_ok=True)
                except Exception:
                    pass

        if not pipeline_frames:
            return jsonify(
                {
                    "error": (
                        "No pipeline CSV was found. Please include sales_pipeline.csv in the upload."
                    )
                }
            ), 400

        pipeline_source = pd.concat(pipeline_frames, ignore_index=True)
        enriched_source = _merge_support_tables(
            pipeline_source,
            accounts_df=accounts_frame,
            products_df=products_frame,
            teams_df=teams_frame,
        )

        map_dataframe(enriched_source, UPLOAD_PATH)

        train(UPLOAD_PATH)
        global model, scaler
        model = joblib.load(MODEL_PATH)
        scaler = joblib.load(SCALER_PATH)

    return jsonify(
        {
            "status": "ok",
            "message": (
                "Dataset uploaded, enriched, mapped, and model retrained successfully."
                + (f" Skipped {len(skipped_sources)} ignored CSV file(s)." if skipped_sources else "")
            ),
            "dataset_path": str(UPLOAD_PATH),
            "model_path": str(MODEL_PATH),
            "skipped_files": skipped_sources,
        }
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
