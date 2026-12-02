# (For testing the stop button: this candidate sleeps far longer than a round should take.)

import time

import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor


def train_and_predict(train_path: str, test_path: str):
    time.sleep(120)
    train = pd.read_csv(train_path)
    test = pd.read_csv(test_path)
    x = train.drop("MedHouseVal", axis=1)
    y = train["MedHouseVal"]
    model = GradientBoostingRegressor(n_estimators=20, max_depth=2, random_state=0)
    model.fit(x, y)
    return model.predict(test)
