# Use a small random forest to capture non-linear interactions between features.

import pandas as pd
from sklearn.ensemble import RandomForestRegressor


def train_and_predict(train_path: str, test_path: str):
    train = pd.read_csv(train_path)
    test = pd.read_csv(test_path)
    x = train.drop("MedHouseVal", axis=1)
    y = train["MedHouseVal"]
    model = RandomForestRegressor(n_estimators=30, random_state=0, n_jobs=1)
    model.fit(x, y)
    return model.predict(test)
