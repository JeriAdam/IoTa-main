import pandas as pd
import os

def make_small_csv(src, dst, n=5000, min_group=8, group_col="flow_id"):
    df = pd.read_csv(src)
    # Only keep flows/groups with enough rows
    if group_col in df.columns:
        group = df.groupby(group_col)
        valid_keys = [k for k, g in group if len(g) >= min_group]
        # Shuffle keys for randomness
        rng = pd.Series(valid_keys).sample(frac=1, random_state=42).tolist()
        selected = []
        total = 0
        for k in rng:
            g = group.get_group(k)
            selected.append(g)
            total += len(g)
            if total >= n:
                break
        if selected:
            df_small = pd.concat(selected, axis=0)
        else:
            df_small = df.head(n)
    else:
        df_small = df.head(n)
    df_small.to_csv(dst, index=False)

base = "backend/ml"
make_small_csv(os.path.join(base, "train.csv"), os.path.join(base, "trainS.csv"), n=5000, min_group=8)
make_small_csv(os.path.join(base, "validation.csv"), os.path.join(base, "validationS.csv"), n=5000, min_group=8)
make_small_csv(os.path.join(base, "test.csv"), os.path.join(base, "testS.csv"), n=5000, min_group=8)
print("Smaller CSVs created: trainS.csv, validationS.csv, testS.csv (flows with >=8 rows)")
