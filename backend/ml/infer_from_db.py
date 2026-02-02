"""
Load the trained `attack_classifier.pkl`, connect to DB, fetch recent `flow_features` rows,
map DB columns to model features and predict attack labels.

Usage:
    python infer_from_db.py --database_url "$DATABASE_URL" --limit 10
"""
import os
import argparse
import joblib
import numpy as np
import pandas as pd
from sqlalchemy import create_engine, text


def _get_safe(d, key, default=0.0):
    if key in d and pd.notnull(d[key]):
        return float(d[key])
    return float(default)


def db_row_to_feature_vector(row_dict, selected_features, feature_to_db_cols):
    vals = []
    for f in selected_features:
        cols = feature_to_db_cols.get(f, [])
        if not cols:
            vals.append(0.0)
            continue

        if f == "Header_Length":
            vals.append(np.mean([_get_safe(row_dict, c) for c in cols]))
            continue
        if f in ("Tot size", "Number"):
            vals.append(sum([_get_safe(row_dict, c) for c in cols]))
            continue

        found = 0.0
        for c in cols:
            v = _get_safe(row_dict, c)
            if v != 0.0:
                found = v
                break
        vals.append(found)
    return np.array(vals, dtype=float)


def fetch_recent_flows(database_url, limit=5):
    engine = create_engine(database_url)
    sql = f"SELECT * FROM flow_features ORDER BY timestamp DESC LIMIT {limit}"
    with engine.connect() as conn:
        df = pd.read_sql(sql, conn)
    return df


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', default='backend/ml/attack_classifier.pkl')
    parser.add_argument('--database_url', default=os.environ.get('DATABASE_URL'))
    parser.add_argument('--limit', type=int, default=5)
    args = parser.parse_args()

    if not args.database_url:
        raise RuntimeError('Provide --database_url or set DATABASE_URL env var')

    pkg = joblib.load(args.model)
    model = pkg['model']
    scaler = pkg['scaler']
    le = pkg['label_encoder']
    selected_features = pkg['selected_features']
    feature_to_db_cols = pkg['feature_to_db_cols']

    df = fetch_recent_flows(args.database_url, limit=args.limit)
    if df.empty:
        print('No flows found in DB')
        return

    rows = df.to_dict(orient='records')
    X = []
    for r in rows:
        vec = db_row_to_feature_vector(r, selected_features, feature_to_db_cols)
        X.append(vec)
    X = np.stack(X)
    Xs = scaler.transform(X)
    import xgboost as xgb
    dmat = xgb.DMatrix(Xs)
    probs = model.predict(dmat)
    preds = probs.argmax(axis=1)
    for i, r in enumerate(rows):
        print(f"Row {i}: predicted={le.inverse_transform([preds[i]])[0]} prob={probs[i][preds[i]]:.3f}")


if __name__ == '__main__':
    main()
