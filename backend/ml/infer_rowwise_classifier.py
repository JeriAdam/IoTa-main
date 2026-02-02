"""
Inference script for row-wise classifier (.pkl) trained with train_rowwise_classifier.py.
Supports CSV or DB input. Prints predicted label and probability for each row.

Usage:
  python infer_rowwise_classifier.py --model backend/ml/rowwise_classifier.pkl --csv some_data.csv --limit 10
  # or for DB:
  python infer_rowwise_classifier.py --model backend/ml/rowwise_classifier.pkl --database_url "$DATABASE_URL" --limit 10
"""
import argparse
import joblib
import numpy as np
import pandas as pd
from sqlalchemy import create_engine

def load_model(path):
    pkg = joblib.load(path)
    return pkg

def prepare_features(df, selected_features):
    X = df[selected_features].copy().fillna(0.0)
    return X

def infer_csv(pkg, csv_path, limit=10):
    from sklearn.metrics import classification_report, accuracy_score
    df = pd.read_csv(csv_path)
    y_true = df['label'].astype(str).values
    X = prepare_features(df, pkg['selected_features'])
    Xs = pkg['scaler'].transform(X)
    if pkg['model_type'] == 'xgb':
        import xgboost as xgb
        dmat = xgb.DMatrix(Xs, feature_names=pkg['selected_features'])
        probs = pkg['model'].predict(dmat)
        preds = probs.argmax(axis=1)
    else:
        import torch
        Xt = torch.tensor(Xs, dtype=torch.float32)
        with torch.no_grad():
            logits = pkg['model'](Xt)
            probs = torch.softmax(logits, dim=1).cpu().numpy()
            preds = probs.argmax(axis=1)
    y_pred = pkg['label_encoder'].inverse_transform(preds)
    acc = accuracy_score(y_true, y_pred)
    print(f"Accuracy: {acc:.4f}")
    print(classification_report(y_true, y_pred, digits=4))

def infer_db(pkg, database_url, limit=10):
    engine = create_engine(database_url)
    # Fetch most recent rows
    sql = f"SELECT * FROM flow_features ORDER BY timestamp DESC LIMIT {limit}"
    df = pd.read_sql(sql, engine)
    X = prepare_features(df, pkg['selected_features'])
    Xs = pkg['scaler'].transform(X)
    if pkg['model_type'] == 'xgb':
        import xgboost as xgb
        dmat = xgb.DMatrix(Xs, feature_names=pkg['selected_features'])
        probs = pkg['model'].predict(dmat)
        preds = probs.argmax(axis=1)
    else:
        import torch
        Xt = torch.tensor(Xs, dtype=torch.float32)
        with torch.no_grad():
            logits = pkg['model'](Xt)
            probs = torch.softmax(logits, dim=1).cpu().numpy()
            preds = probs.argmax(axis=1)
    labels = pkg['label_encoder'].inverse_transform(preds)
    for i, (label, prob) in enumerate(zip(labels, probs.max(axis=1))):
        print(f"DB Row {i}: predicted={label} prob={prob:.3f}")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', required=True)
    parser.add_argument('--csv', default=None)
    parser.add_argument('--database_url', default=None)
    parser.add_argument('--limit', type=int, default=10)
    args = parser.parse_args()
    pkg = load_model(args.model)
    if args.csv:
        infer_csv(pkg, args.csv, args.limit)
    elif args.database_url:
        infer_db(pkg, args.database_url, args.limit)
    else:
        print("Provide either --csv or --database_url for inference.")

if __name__ == "__main__":
    main()
