# Mermaid 风格观察稿


> 这是一个用来观察 Tabularium 里 Mermaid 渲染风格的样例文件。
> 打开后点状态栏「分屏」，右侧就是图表预览；左上角主题按钮可以在亮 / 暗之间切换，图表会跟着重绘。
> 本文件只用于看样式，不是正式脚本。

## 1. 流程图：选择与新建

```mermaid
flowchart TD
  A([选择归档目录]) --> B{已有目录?}
  B -->|是| C[打开脚本]
  B -->|否| D[新建 Markdown]
  C --> E[编写 SQL 块]
  D --> E
```

## 2. 时序图：从 VSS 拉取到完成

```mermaid
sequenceDiagram
  autonumber
  participant U as 提数同学
  participant T as Tabularium
  participant V as VSS
  U->>T: 打开本周脚本
  T-->>U: 恢复光标与书签
  U->>V: 拉取最新版本
  V-->>U: 返回 SQL 文件
  Note over U,T: 核对字段与口径
  U->>T: 标记完成
  T-->>U: 写入周报
```

## 3. 状态图：脚本状态流转

```mermaid
stateDiagram-v2
  [*] --> 草稿
  草稿 --> 待核对: 提交
  待核对 --> 已完成: 口径通过
  待核对 --> 草稿: 退回修改
  已完成 --> [*]
```

## 4. 类图：脚本与引用

```mermaid
classDiagram
  class Script {
    +String path
    +String dialect
    +save()
  }
  class TableRef {
    +String table
    +String field
  }
  class WeeklyReport {
    +int saves
    +String note
  }
  Script "1" --> "*" TableRef : 引用
  Script --> WeeklyReport : 汇总
```

## 5. 甘特图：二月对账节奏

```mermaid
gantt
  title 2026 年 2 月对账节奏
  dateFormat YYYY-MM-DD
  axisFormat %d
  section 准备
  抽取数据 :a1, 2026-02-01, 2d
  口径确认 :a2, after a1, 2d
  section 执行
  核对差异 :a3, after a2, 3d
  归档周报 :a4, after a3, 1d
```

## 6. 饼图：本周问题分布

```mermaid
pie title 本周问题分布
  "口径" : 3
  "数据" : 5
  "脚本" : 2
```

## 7. ER 图：脚本与表引用

```mermaid
erDiagram
  SCRIPT ||--o{ TABLE_REF : contains
  SCRIPT {
    string path
    string dialect
  }
  TABLE_REF {
    string table_name
    string column_name
  }
```

## 8. 旅程图：一次提数归档

```mermaid
journey
  title 一次提数归档
  section 准备
    打开脚本: 5: 提数同学
    确认口径: 3: 提数同学
  section 执行
    拉取数据: 4: VSS
    核对结果: 2: 提数同学
  section 收尾
    标记完成: 5: 提数同学
    写入周报: 4: Tabularium
```

## 9. 和普通 Markdown 排在一起

| 字段 | 说明 | 示例 |
| --- | --- | --- |
| `pay_time` | 支付时间 | `2026-02-11 10:30:00` |
| `amount` | 金额 | `128.50` |
| `status` | 状态 | `PAID` |

> 引用块也应该和图表卡片保持同一种纸感、圆角和留白。

```sql-gbase
SELECT o.order_id,
       o.pay_time,
       SUM(o.amount) AS total
  FROM ORD_ORDER o
 WHERE o.pay_time >= :d1
 GROUP BY o.order_id, o.pay_time;
```

最后一段普通文字，用来比较文字、表格、代码块和图表之间的间距。
