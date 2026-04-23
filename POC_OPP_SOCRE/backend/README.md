# Backend training and scoring

This backend serves live win-probability predictions for the frontend deal form.

## Live input fields

The Flask `/predict` endpoint expects these numeric fields:

- `deal_value`
- `stage`
- `engagement_score`
- `days_in_pipeline`
- `num_interactions`
- `decision_maker_involved`

## Kaggle dataset mapping

The training script in [`train.py`](./train.py) maps a CRM opportunity dataset into the same live fields:

- `deal_value` from `deal_value`, `expected_revenue`, `amount`, `opportunity_value`, `value`, or `pipeline_value`
- `stage` from `stage`, `sales_stage`, `opportunity_stage`, or `pipeline_stage`
- `engagement_score` from a direct engagement field, or derived from activity-like columns
- `days_in_pipeline` from `days_in_pipeline`, `days_open`, `days_since_creation`, `age_days`, or date deltas
- `num_interactions` from `num_interactions`, `activity_count`, `meetings_followups`, `meetings`, `touches`, or `calls`
- `decision_maker_involved` from a direct yes/no field, or inferred from contact role/title
- `won` from `won`, `Converted`, `converted`, `is_won`, `close_won`, or `target`

## Train the model

```powershell
.\backend\venv\Scripts\python.exe backend\train.py --data backend\kaggle_raw.csv
```

That command regenerates:

- `backend/model.pkl`
- `backend/scaler.pkl`

## Map Kaggle data into the backend

If you download the Kaggle CRM opportunities CSV, place it in `backend/kaggle_raw.csv` or pass the file path directly:

```powershell
.\backend\venv\Scripts\python.exe backend\map_kaggle_dataset.py --input backend\kaggle_raw.csv --output backend\dataset.csv
.\backend\venv\Scripts\python.exe backend\train.py --data backend\dataset.csv
```

The admin upload endpoint also accepts a ZIP file containing one or more CSV files. Each CSV is mapped and then combined before retraining.

## Notes

- The current backend keeps the Flask API compatible with the existing frontend.
- `backend/scaler.pkl` now stores the preprocessing pipeline, including the feature engineering and scaling steps.
- The trainer now prefers `backend/kaggle_raw.csv`, which is the fuller Kaggle-mapped dataset in this project.
- If you refresh the Kaggle CSV, rerun the mapping command first and then retrain.
