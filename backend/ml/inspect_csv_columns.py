import pandas as pd

p = 'c:/Users/Adam Jeribi/Downloads/IoTa-main/backend/ml/train.csv'
df = pd.read_csv(p, nrows=0)
print('\n'.join(df.columns.tolist()))
