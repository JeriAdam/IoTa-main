"""
Quick test: load model pkl and run predictions on local test.csv (verifies pkl usability and feature pipeline).
"""
import joblib
import numpy as np
import pandas as pd

pkg = joblib.load('backend/ml/attack_classifier.pkl')
model = pkg['model']
scaler = pkg['scaler']
le = pkg['label_encoder']
selected_features = pkg['selected_features']
feature_to_db_cols = pkg['feature_to_db_cols']

# Load test CSV
df = pd.read_csv('backend/ml/test.csv')
# Prepare X using selected_features (CSV-trained pipeline expects CSV features order)
X = df[selected_features].fillna(0.0).values
Xs = scaler.transform(X)
import xgboost as xgb
probs = model.predict(xgb.DMatrix(Xs))
preds = probs.argmax(axis=1)
print('Some predictions:')
for i in range(5):
    print(i, le.inverse_transform([preds[i]])[0], probs[i][preds[i]])

print('Done')
