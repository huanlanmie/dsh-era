"""Baseline program of the cpu_regression task: the root of the search tree (C00).

Same model as the initial solution of the upstream playground_s3e1.py example.
"""

import pandas as pd
from sklearn.linear_model import LinearRegression


def train_and_predict(train_path: str, test_path: str):
    train = pd.read_csv(train_path)
    test = pd.read_csv(test_path)
    x = train.drop("MedHouseVal", axis=1)
    y = train["MedHouseVal"]
    model = LinearRegression()
    model.fit(x, y)
    return model.predict(test)
