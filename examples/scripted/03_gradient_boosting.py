# Use gradient boosting trees: stronger bias-variance trade-off on tabular data.

import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor


def train_and_predict(train_path: str, test_path: str):
    train = pd.read_csv(train_path)
    test = pd.read_csv(test_path)
    x = train.drop("MedHouseVal", axis=1)
    y = train["MedHouseVal"]
    model = GradientBoostingRegressor(n_estimators=50, max_depth=3, random_state=0)
    model.fit(x, y)
    return model.predict(test)
