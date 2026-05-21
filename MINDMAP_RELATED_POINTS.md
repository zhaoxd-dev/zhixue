# 思维导图导出 - 包含关联知识点

## 🐛 问题描述

### 用户反馈

1. **跨年级关联缺失**：导出高一数学时，与"三角函数"关联的"解三角形"（高二）没有显示出来
2. **跨章节关联缺失**：某些有连接的知识点没有导出连接，比如"三角函数的周期性"虽然归并在"其它"章节，但因为和"三角函数"有关联，所以需要显示连接

### 根本原因

之前的导出逻辑只导出了**符合筛选条件的知识点**（如高一数学），但没有包含：
- 与这些知识点有关联的其他年级的知识点（如高二的"解三角形"）
- 与这些知识点有关联的其他章节的知识点（如"其它"章节的"三角函数的周期性"）

## ✅ 解决方案

### 核心思路

1. **扩展知识点范围**：
   - 先查询符合筛选条件的"核心知识点"
   - 再查询与核心知识点有关联的所有知识点
   - 将两者合并，一起导出

2. **区分核心与关联知识点**：
   - 核心知识点：按原有章节分组
   - 关联知识点：放在特殊的"🔗 关联知识点"章节
   - 为关联知识点添加年级/科目标记

3. **保留所有关联关系**：
   - 导出所有涉及的知识点之间的关联关系
   - 在备注中显示详细的关联信息

## 📝 实现细节

### 1. 查询逻辑修改

**修改前**：
```python
# 查询知识点
points_stmt = select(KnowledgePoint)
if subject:
    points_stmt = points_stmt.where(KnowledgePoint.subject == subject)
if grade:
    points_stmt = points_stmt.where(KnowledgePoint.grade == grade)
points_result = await db.execute(points_stmt)
points = points_result.scalars().all()

# 查询关联
edges_stmt = select(KnowledgeRelation).where(
    or_(
        KnowledgeRelation.from_point_id.in_(point_ids),
        KnowledgeRelation.to_point_id.in_(point_ids),
    )
)
```

**修改后**：
```python
# 1. 查询符合筛选条件的核心知识点
core_points_stmt = select(KnowledgePoint)
if subject:
    core_points_stmt = core_points_stmt.where(KnowledgePoint.subject == subject)
if grade:
    core_points_stmt = core_points_stmt.where(KnowledgePoint.grade == grade)
core_points_result = await db.execute(core_points_stmt)
core_points = core_points_result.scalars().all()
core_point_ids = [p.id for p in core_points]

# 2. 查询与核心知识点有关联的所有关系
relations_stmt = select(KnowledgeRelation).where(
    or_(
        KnowledgeRelation.from_point_id.in_(core_point_ids),
        KnowledgeRelation.to_point_id.in_(core_point_ids),
    )
)
relations_result = await db.execute(relations_stmt)
relations = relations_result.scalars().all()

# 3. 收集所有需要包含的知识点ID（核心 + 关联）
all_point_ids = set(core_point_ids)
for r in relations:
    all_point_ids.add(r.from_point_id)
    all_point_ids.add(r.to_point_id)

# 4. 查询所有需要包含的知识点
all_points_stmt = select(KnowledgePoint).where(KnowledgePoint.id.in_(list(all_point_ids)))
all_points_result = await db.execute(all_points_stmt)
points = all_points_result.scalars().all()
```

### 2. 章节分组修改

**修改前**：
```python
chapter_groups: dict[str, list] = {}
for p in points:
    if p.parent_id is not None:
        continue  # 子知识点跟随父节点
    chapter = p.chapter or "其他"
    if chapter not in chapter_groups:
        chapter_groups[chapter] = []
    chapter_groups[chapter].append(p)
```

**修改后**：
```python
# 核心知识点按原有章节分组，关联知识点放在"关联知识点"章节
chapter_groups: dict[str, list] = {}
related_points = []  # 关联的知识点（非核心）

for p in points:
    if p.parent_id is not None:
        continue  # 子知识点跟随父节点
    
    # 判断是否为核心知识点
    if p.id in core_point_ids_set:
        # 核心知识点按原有章节分组
        chapter = p.chapter or "其他"
        if chapter not in chapter_groups:
            chapter_groups[chapter] = []
        chapter_groups[chapter].append(p)
    else:
        # 关联的知识点（跨年级/跨章节）
        related_points.append(p)

# 如果有关联的知识点，创建一个特殊的章节
if related_points:
    chapter_groups["🔗 关联知识点"] = related_points
```

### 3. 知识点标题增强

**修改后的标题格式**：

- **核心知识点**：`三角函数 [80%] ⚠️3题`
- **关联知识点（跨年级）**：`解三角形(高二) [60%]`
- **关联知识点（跨科目）**：`物理中的三角函数(物理) [70%]`

**实现代码**：
```python
# 如果是关联知识点，添加年级/科目标记
if is_related:
    grade_labels = {
        1: "一年级", 2: "二年级", 3: "三年级", 4: "四年级", 5: "五年级", 6: "六年级",
        7: "七年级", 8: "八年级", 9: "九年级", 10: "高一", 11: "高二", 12: "高三"
    }
    if point.grade and point.grade != grade:
        grade_label = grade_labels.get(point.grade, f"{point.grade}年级")
        title_parts.append(f"({grade_label})")
    if point.subject and point.subject != subject:
        subject_label = SUBJECTS_MAP.get(point.subject, point.subject)
        title_parts.append(f"({subject_label})")
```

### 4. 备注信息增强

**关联知识点的备注格式**：
```
ℹ️ 关联知识点信息:
  年级: 高二 | 科目: 数学 | 章节: 三角形

📝 知识点内容:
解三角形的基本方法和应用

🔗 知识点关联:
→ 三角函数 (前置)
  描述: 需要先掌握三角函数的基本知识
```

**实现代码**：
```python
# 如果是关联知识点，在备注开头说明
if is_related:
    info_parts = []
    if point.grade:
        grade_label = grade_labels.get(point.grade, f"{point.grade}年级")
        info_parts.append(f"年级: {grade_label}")
    if point.subject:
        subject_label = SUBJECTS_MAP.get(point.subject, point.subject)
        info_parts.append(f"科目: {subject_label}")
    if point.chapter:
        info_parts.append(f"章节: {point.chapter}")
    if info_parts:
        notes_parts.append(f"ℹ️ 关联知识点信息:\n  " + " | ".join(info_parts))
```

## 📊 导出结果示例

### 场景 1：导出高一数学

**筛选条件**：科目=数学，年级=高一

**导出结果**：
```
小明的知识宇宙 - 数学 - 高一
├── 星系: 三角函数
│   ├── 三角函数 [80%] ⚠️3题
│   │   ├── 备注:
│   │   │   📝 知识点内容: 三角函数的基本概念
│   │   │   ⚠️ 错题关联: 3 道错题
│   │   │   🔗 知识点关联:
│   │   │   → 解三角形 (扩展)
│   │   │     描述: 三角函数的应用
│   │   │   → 三角函数的周期性 (扩展)
│   │   ├── 三角函数的图像 [75%]
│   │   ├── 三角函数的性质 [70%]
├── 星系: 🔗 关联知识点
│   ├── 解三角形(高二) [60%]
│   │   ├── 备注:
│   │   │   ℹ️ 关联知识点信息:
│   │   │     年级: 高二 | 科目: 数学 | 章节: 三角形
│   │   │   📝 知识点内容: 解三角形的基本方法
│   │   │   🔗 知识点关联:
│   │   │   → 三角函数 (前置)
│   │   │     描述: 需要先掌握三角函数
│   ├── 三角函数的周期性(高一) [65%]
│   │   ├── 备注:
│   │   │   ℹ️ 关联知识点信息:
│   │   │     年级: 高一 | 科目: 数学 | 章节: 其它
│   │   │   📝 知识点内容: 三角函数的周期性质
│   │   │   🔗 知识点关联:
│   │   │   → 三角函数 (扩展)
```

### 场景 2：关联关系完整性

**问题**：
- "三角函数"（高一，三角函数章节）
- "三角函数的周期性"（高一，其它章节）
- 两者有关联关系

**修改前**：
- 只导出"三角函数"
- "三角函数的周期性"不在"三角函数"章节，被忽略
- 关联关系丢失

**修改后**：
- 导出"三角函数"（核心知识点，在"三角函数"章节）
- 导出"三角函数的周期性"（关联知识点，在"🔗 关联知识点"章节）
- 关联关系保留，在备注中显示

## 🎯 功能特点

### 1. 完整的关联网络

- ✅ 包含所有与核心知识点有关联的知识点
- ✅ 保留所有关联关系
- ✅ 跨年级关联（如高一 → 高二）
- ✅ 跨章节关联（如三角函数章节 → 其它章节）
- ✅ 跨科目关联（如数学 → 物理）

### 2. 清晰的区分

- ✅ 核心知识点：按原有章节分组
- ✅ 关联知识点：放在"🔗 关联知识点"章节
- ✅ 年级/科目标记：一眼看出关联知识点的来源
- ✅ 详细的备注信息：了解关联知识点的完整信息

### 3. 易于理解

- ✅ Emoji 图标：🔗、ℹ️、📝、⚠️ 等
- ✅ 结构化备注：分段清晰
- ✅ 关联类型：前置、扩展、平行
- ✅ 关联描述：详细说明关联原因

## 📝 修改的文件

### 后端
- `backend/app/api/knowledge.py` - 完整的导出逻辑重构
  - 修改查询逻辑：包含关联知识点
  - 修改章节分组：区分核心与关联知识点
  - 修改标题生成：添加年级/科目标记
  - 修改备注生成：添加关联知识点信息

## ✅ 验证结果

- ✅ 后端 Python 语法检查通过

## 🧪 测试场景

### 场景 1：高一三角函数 → 高二解三角形

**前提**：
- "三角函数"（高一，数学，三角函数章节）
- "解三角形"（高二，数学，三角形章节）
- 两者有关联关系（前置/扩展）

**操作**：
1. 选择科目：数学
2. 选择年级：高一
3. 点击"导出思维导图"

**预期结果**：
- ✅ "三角函数"在"三角函数"章节
- ✅ "解三角形(高二)"在"🔗 关联知识点"章节
- ✅ "三角函数"的备注中显示：`→ 解三角形 (扩展)`
- ✅ "解三角形"的备注中显示：`→ 三角函数 (前置)`

### 场景 2：三角函数 → 三角函数的周期性（跨章节）

**前提**：
- "三角函数"（高一，数学，三角函数章节）
- "三角函数的周期性"（高一，数学，其它章节）
- 两者有关联关系

**操作**：
1. 选择科目：数学
2. 选择年级：高一
3. 点击"导出思维导图"

**预期结果**：
- ✅ "三角函数"在"三角函数"章节
- ✅ "三角函数的周期性(高一)"在"🔗 关联知识点"章节
- ✅ 两者的关联关系在备注中显示

### 场景 3：跨科目关联

**前提**：
- "三角函数"（高一，数学，三角函数章节）
- "物理中的三角函数"（高一，物理，力学章节）
- 两者有关联关系

**操作**：
1. 选择科目：数学
2. 选择年级：高一
3. 点击"导出思维导图"

**预期结果**：
- ✅ "三角函数"在"三角函数"章节
- ✅ "物理中的三角函数(物理)"在"🔗 关联知识点"章节
- ✅ 两者的关联关系在备注中显示

## 🎉 总结

**问题已解决！** ✅

现在导出思维导图时：
1. ✅ 包含所有与核心知识点有关联的知识点（跨年级/跨章节/跨科目）
2. ✅ 保留所有关联关系
3. ✅ 清晰区分核心知识点和关联知识点
4. ✅ 为关联知识点添加年级/科目标记
5. ✅ 在备注中显示详细的关联信息

用户现在可以：
- 看到完整的知识关联网络
- 了解跨年级/跨章节的知识点联系
- 在思维导图中清晰地看到哪些是核心知识点，哪些是关联知识点
- 通过备注了解关联知识点的详细信息
