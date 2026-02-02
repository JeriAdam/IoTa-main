"""
Train a Conv1D -> LSTM -> Attention time-series classifier using the CSV datasets
(train.csv / validation.csv / test.csv).

GPU version (forced CUDA only)
"""

import os
import argparse
from datetime import datetime
import joblib
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.utils import class_weight

import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader, WeightedRandomSampler


CSV_FEATURES = [
    "flow_duration",
    "Header_Length",
    "Rate",
    "Srate",
    "Drate",
    "fin_flag_number",
    "syn_flag_number",
    "rst_flag_number",
    "psh_flag_number",
    "ack_flag_number",
    "ece_flag_number",
    "cwr_flag_number",
    "urg_count",
    "IAT",
    "Min",
    "Max",
    "AVG",
    "Std",
    "Tot size",
    "Number",
]

FEATURE_TO_DB_COLS = {
    "flow_duration": ["flow_duration"],
    "Header_Length": ["fwd_header_length", "bwd_header_length"],
    "Rate": ["flow_bytes_per_s"],
    "Srate": ["fwd_packets_per_s"],
    "Drate": ["bwd_packets_per_s"],
    "fin_flag_number": ["fin_flag_count"],
    "syn_flag_number": ["syn_flag_count"],
    "rst_flag_number": ["rst_flag_count"],
    "psh_flag_number": ["psh_flag_count"],
    "ack_flag_number": ["ack_flag_count"],
    "ece_flag_number": ["ece_flag_count"],
    "cwr_flag_number": ["cwe_flag_count"],
    "urg_count": ["urg_flag_count"],
    "IAT": ["flow_iat_mean"],
    "Min": ["packet_length_min"],
    "Max": ["packet_length_max"],
    "AVG": ["packet_length_mean"],
    "Std": ["packet_length_std"],
    "Tot size": ["total_length_fwd_packets", "total_length_bwd_packets"],
    "Number": ["total_fwd_packets", "total_bwd_packets"],
}


# -----------------------------
# Data loading
# -----------------------------
def load_csvs(base_dir="backend/ml"):
    train = pd.read_csv(os.path.join(base_dir, "train.csv"))
    val = pd.read_csv(os.path.join(base_dir, "validation.csv"))
    test = pd.read_csv(os.path.join(base_dir, "test.csv"))
    return train, val, test


# -----------------------------
# Window creation (unchanged)
# -----------------------------
def make_sequences_overlapping_df(df, window_size, stride, key_col="flow_id"):
    df = df.copy()

    if key_col not in df.columns:
        df["flow_key"] = np.arange(len(df))
    else:
        df["flow_key"] = df[key_col]

    samples = []
    labels = []

    for key, g in df.groupby("flow_key"):
        vals = g[CSV_FEATURES].astype(float).fillna(0.0).values
        labs = g["label"].astype(str).values

        if len(vals) < window_size:
            continue

        for start in range(0, len(vals) - window_size + 1, stride):
            end = start + window_size
            samples.append(vals[start:end])
            labels.append(labs[end - 1])

    X = np.stack(samples)
    y = np.array(labels)
    return X, y


# -----------------------------
# Model
# -----------------------------
class ConvLSTMAttention(nn.Module):
    def __init__(self, input_dim, num_classes):
        super().__init__()

        self.conv = nn.Sequential(
            nn.Conv1d(input_dim, 64, 3, padding=1),
            nn.ReLU(),
            nn.BatchNorm1d(64),
        )

        self.lstm = nn.LSTM(
            64,
            128,
            batch_first=True,
            bidirectional=True,
            num_layers=2,
        )

        self.attn = nn.Sequential(
            nn.Linear(256, 64),
            nn.Tanh(),
            nn.Linear(64, 1),
        )

        self.fc = nn.Linear(256, num_classes)

    def forward(self, x):
        x = x.permute(0, 2, 1)
        h = self.conv(x)
        h = h.permute(0, 2, 1)

        out, _ = self.lstm(h)

        scores = self.attn(out).squeeze(-1)
        weights = torch.softmax(scores, dim=1).unsqueeze(-1)
        pooled = (out * weights).sum(dim=1)

        return self.fc(pooled)


# -----------------------------
# Dataset
# -----------------------------
class TimeSeriesDataset(Dataset):
    def __init__(self, X, y, le):
        self.X = X.astype(np.float32)
        self.y = le.transform(y)

    def __len__(self):
        return len(self.X)

    def __getitem__(self, idx):
        return self.X[idx], self.y[idx]


# -----------------------------
# Training loops
# -----------------------------
def train_loop(model, loader, optimizer, criterion, device):
    model.train()
    total_loss, correct, total = 0, 0, 0

    for xb, yb in loader:
        xb, yb = xb.to(device), yb.to(device)

        optimizer.zero_grad()
        out = model(xb)
        loss = criterion(out, yb)
        loss.backward()
        optimizer.step()

        total_loss += loss.item() * xb.size(0)
        correct += (out.argmax(1) == yb).sum().item()
        total += xb.size(0)

    return total_loss / total, correct / total


@torch.no_grad()
def eval_loop(model, loader, criterion, device):
    model.eval()
    total_loss, correct, total = 0, 0, 0

    for xb, yb in loader:
        xb, yb = xb.to(device), yb.to(device)
        out = model(xb)
        loss = criterion(out, yb)

        total_loss += loss.item() * xb.size(0)
        correct += (out.argmax(1) == yb).sum().item()
        total += xb.size(0)

    return total_loss / total, correct / total


# -----------------------------
# MAIN
# -----------------------------
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--batch_size", type=int, default=64)
    parser.add_argument("--window_size", type=int, default=8)
    parser.add_argument("--stride", type=int, default=4)
    args = parser.parse_args()

    train_df, val_df, test_df = load_csvs()

    X_train, y_train = make_sequences_overlapping_df(train_df, args.window_size, args.stride)
    X_val, y_val = make_sequences_overlapping_df(val_df, args.window_size, args.stride)
    X_test, y_test = make_sequences_overlapping_df(test_df, args.window_size, args.stride)

    le = LabelEncoder()
    le.fit(np.concatenate([y_train, y_val, y_test]))

    scaler = StandardScaler()
    scaler.fit(X_train.reshape(-1, X_train.shape[-1]))

    X_train = scaler.transform(X_train.reshape(-1, X_train.shape[-1])).reshape(X_train.shape)
    X_val = scaler.transform(X_val.reshape(-1, X_val.shape[-1])).reshape(X_val.shape)
    X_test = scaler.transform(X_test.reshape(-1, X_test.shape[-1])).reshape(X_test.shape)

    train_ds = TimeSeriesDataset(X_train, y_train, le)
    val_ds = TimeSeriesDataset(X_val, y_val, le)
    test_ds = TimeSeriesDataset(X_test, y_test, le)

    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=args.batch_size)
    test_loader = DataLoader(test_ds, batch_size=args.batch_size)

    # 🔥 FORCE GPU
    device = torch.device("cuda")

    model = ConvLSTMAttention(input_dim=X_train.shape[2], num_classes=len(le.classes_)).to(device)

    optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)
    criterion = nn.CrossEntropyLoss()

    for epoch in range(args.epochs):
        tl, ta = train_loop(model, train_loader, optimizer, criterion, device)
        vl, va = eval_loop(model, val_loader, criterion, device)

        print(f"Epoch {epoch+1}  train_acc={ta:.4f}  val_acc={va:.4f}")

    print("Done.")


if __name__ == "__main__":
    main()
