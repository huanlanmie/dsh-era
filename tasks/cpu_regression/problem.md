# 任务：改进加州房价回归模型

给你训练集 `train.csv` 和测试集 `test.csv`（加州住房数据，Kaggle Playground S3E1 的本地 80/20 划分）。训练一个回归模型，预测 `MedHouseVal`。

## 你要交付的程序

完整、可直接运行的 Python 程序，其中必须定义：

```python
def train_and_predict(train_path: str, test_path: str):
    # 读取 train_path 与 test_path，训练模型
    ...
    return predictions  # numpy 数组或列表，长度等于 test.csv 的行数
```

## 约束

- 只能使用 pandas、numpy、scikit-learn；不要使用 xgboost、lightgbm。
- 不要使用 GridSearchCV / RandomizedSearchCV；若使用随机森林或提升树，`n_estimators` 不超过 50。
- 运行时限 60 秒，模型保持轻量。
- 返回完整代码，包含全部 import。

## 指标

留出集上的 RMSE，越小越好。
