# Replace linear regression with ridge regression to shrink unstable coefficients.

import pandas as pd
from sklearn.linear_model import Ridge


def train_and_predict(train_path: str, test_path: str):
    train = pd.read_csv(train_path)
    test = pd.read_csv(test_path)
    x = train.drop("MedHouseVal", axis=1)
    y = train["MedHouseVal"]
    model = Ridge(alpha=1.0)
    model.fit(x, y)
    return model.predict(test)
