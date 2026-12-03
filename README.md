# 财务人生沙盘 · LifeWealth Simulator

复旦大学《金融科技与人工智能》课程项目。沿着一条年龄轴，试着回答「35 岁买房后，还能在 50 岁退休吗？」

## 本地运行

在仓库根目录启动手机端 Web App。

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory app
```

打开 [本地试玩](http://127.0.0.1:8765/)，点「走到 35 岁」继续。故事随年龄依次打开，资金困住时可以回到旧决定重选。进度与最近一条回溯路线保存在同一浏览器和地址下，刷新可继续。账本显示已结算的年份，风险测试可以比较两条路线或附加一笔假设支出。

「新一局」提供两套情景。也可以在开局带入自己的资产、收入、开支与退休年龄。PWA 的独立窗口安装及离线缓存以 HTTPS 或本机 localhost 为基础。

## 检查与复现

```powershell
node --test
python research/reproduce.py
```

Node 测试检查现金流、贷款、资本倒推、事件揭晓时机、回溯与存档恢复。Python 脚本从原始来源读取美国股债与 CPI，复现论文对照表。人民币试玩与美元实验各自使用对应的假设和数据口径。

产品交互、论文问题与工时安排见 [项目设定](<财务人生沙盘 项目设定.md>)。下一步接入美元风险测试界面，完成实际的大模型事件抽取与对照评测。

街景由 RunningTurtle8964 拍摄，项目进行了缩放与调色。[照片](https://commons.wikimedia.org/wiki/File:Wukang_Road_in_2025.jpg) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
