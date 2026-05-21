# 思维导图导出功能增强

## 📋 需求

1. **依据科目和年级导出**：根据左边 select box 的"科目"和"年级"来导出相应模块的思维导图。如果没有选中"年级"，则导出该科目所有的知识点。
2. **详细的关联信息**：把有联系的知识点连接起来，显示详细的关联信息。
3. **错题标记**：如果有错题关联，应该标记出来。

## ✅ 实现内容

### 1. 前端修改

#### 1.1 修改 `knowledgeService.exportXmind` 方法

**文件**: `frontend/src/services/index.ts`

**修改内容**:
- 添加 `grade` 参数
- 同时传递 `subject` 和 `grade` 参数到后端

```typescript
async exportXmind(childId: number, subject?: string, grade?: number): Promise<Blob> {
  const params: { subject?: string; grade?: number } = {};
  if (subject) params.subject = subject;
  if (grade) params.grade = grade;
  
  const res = await api.get(`/knowledge/export/xmind/${childId}`, {
    params: Object.keys(params).length > 0 ? params : undefined,
    responseType: 'blob',
  });
  return res.data;
}
```

#### 1.2 修改 `handleExportXmind` 函数

**文件**: `frontend/src/pages/Knowledge/index.tsx`

**修改内容**:
- 传递 `grade` 参数到 `exportXmind` 方法
- 文件名包含年级信息

```typescript
const handleExportXmind = async () => {
  if (!activeChild) return;
  try {
    const blob = await knowledgeService.exportXmind(
      activeChild.id, 
      subject || undefined, 
      grade || undefined
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    
    // 构建文件名
    let filename = `knowledge_universe_${activeChild.id}`;
    if (subject) filename += `_${subject}`;
    if (grade) filename += `_grade${grade}`;
    filename += '.xmind';
    
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    message.success('思维导图已导出');
  } catch {
    message.error('导出失败');
  }
};
```

### 2. 后端修改

#### 2.1 添加 `grade` 参数过滤

**文件**: `backend/app/api/knowledge.py`

**修改内容**:
- 添加 `grade` 查询参数
- 根据 `grade` 过滤知识点

```python
@router.get("/export/xmind/{child_id}")
async def export_xmind(
    child_id: int,
    subject: Optional[str] = Query(None, description="学科筛选"),
    grade: Optional[int] = Query(None, description="年级筛选"),  # 新增
    user_id: int = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    # ...
    
    # 查询知识点
    points_stmt = select(KnowledgePoint)
    if subject:
        points_stmt = points_stmt.where(KnowledgePoint.subject == subject)
    if grade:  # 新增
        points_stmt = points_stmt.where(KnowledgePoint.grade == grade)
    points_result = await db.execute(points_stmt)
    points = points_result.scalars().all()
```

#### 2.2 查询错题关联

**修改内容**:
- 查询每个知识点关联的错题数量
- 构建 `error_count_map` 字典

```python
# 查询每个知识点关联的错题数量
from app.models.models import ErrorBookEntry
error_count_map = {}
for point_id in point_ids:
    error_stmt = select(ErrorBookEntry).where(
        ErrorBookEntry.child_id == child_id,
        ErrorBookEntry.knowledge_point_ids.contains([point_id])
    )
    error_result = await db.execute(error_stmt)
    error_count = len(error_result.scalars().all())
    if error_count > 0:
        error_count_map[point_id] = error_count
```

#### 2.3 增强 `build_xmind_topic` 函数

**修改内容**:
- 在标题中添加错题标记（⚠️）
- 在备注中添加详细的错题信息
- 在备注中添加知识点内容和关联信息
- 使用 emoji 图标区分不同类型的信息

```python
def build_xmind_topic(point, children_points):
    """构建单个知识点的XMind topic"""
    mastery = mastery_map.get(point.id, 0)
    error_count = error_count_map.get(point.id, 0)
    
    # 构建标题：知识点名称 + 掌握度 + 错题标记
    mastery_label = f" [{mastery}%]" if mastery > 0 else ""
    error_label = f" ⚠️{error_count}题" if error_count > 0 else ""
    topic = {
        "id": f"kp_{point.id}",
        "title": f"{point.title}{mastery_label}{error_label}",
        "children": {"attached": []},
    }

    # 添加备注（知识点内容 + 错题信息 + 关联信息）
    notes_parts = []
    if point.content:
        notes_parts.append(f"📝 知识点内容:\n{point.content}")
    
    if error_count > 0:
        notes_parts.append(f"\n⚠️ 错题关联: {error_count} 道错题")
    
    if point.id in relation_notes:
        notes_parts.append("\n🔗 知识点关联:")
        notes_parts.extend(relation_notes[point.id])

    if notes_parts:
        topic["note"] = "\n".join(notes_parts)

    # 添加子知识点（同样的逻辑）
    # ...
```

#### 2.4 更新根节点标题

**修改内容**:
- 在标题中包含年级信息

```python
# 构建XMind JSON结构
subject_name = SUBJECTS_MAP.get(subject, subject) if subject else "全部科目"
grade_labels = {
    1: "一年级", 2: "二年级", 3: "三年级", 4: "四年级", 5: "五年级", 6: "六年级",
    7: "七年级", 8: "八年级", 9: "九年级", 10: "高一", 11: "高二", 12: "高三"
}
grade_name = grade_labels.get(grade, f"{grade}年级") if grade else ""

title_parts = [f"{child.name}的知识宇宙", subject_name]
if grade_name:
    title_parts.append(grade_name)

root_topic = {
    "id": "root",
    "title": " - ".join(title_parts),
    "children": {"attached": []},
}
```

#### 2.5 更新文件名

**修改内容**:
- 文件名包含年级信息

```python
buffer.seek(0)
filename = f"knowledge_universe_{child_id}"
if subject:
    filename += f"_{subject}"
if grade:
    filename += f"_grade{grade}"
filename += ".xmind"
```

## 📊 导出内容示例

### 思维导图结构

```
小明的知识宇宙 - 数学 - 七年级
├── 星系: 几何
│   ├── 三角形 [80%] ⚠️3题
│   │   ├── 备注:
│   │   │   📝 知识点内容:
│   │   │   三角形的基本性质和分类
│   │   │   
│   │   │   ⚠️ 错题关联: 3 道错题
│   │   │   
│   │   │   🔗 知识点关联:
│   │   │   → 全等三角形 (前置)
│   │   │     描述: 需要先掌握三角形的基本性质
│   │   │     关联错题: #12, #15
│   │   │   → 相似三角形 (扩展)
│   │   │     描述: 在三角形基础上学习相似
│   │   ├── 三角形的内角和 [90%]
│   │   ├── 三角形的分类 [70%] ⚠️1题
│   ├── 全等三角形 [60%] ⚠️5题
│   ├── 相似三角形 [40%] ⚠️2题
├── 星系: 代数
│   ├── 一元一次方程 [85%]
│   ├── 二元一次方程组 [75%] ⚠️1题
```

### 标题格式

- **知识点名称**：原始标题
- **掌握度**：`[80%]` 格式，只在掌握度 > 0 时显示
- **错题标记**：`⚠️3题` 格式，只在有错题时显示

### 备注格式

1. **📝 知识点内容**：显示知识点的详细内容
2. **⚠️ 错题关联**：显示关联的错题数量
3. **🔗 知识点关联**：显示与其他知识点的关联
   - 格式：`→ 目标知识点 (关联类型)`
   - 包含关联描述
   - 包含关联的错题 ID
   - 包含外部链接

## 🎯 功能特点

### 1. 灵活的过滤

- **只选科目**：导出该科目所有年级的知识点
- **选科目+年级**：只导出该科目该年级的知识点
- **都不选**：导出所有知识点

### 2. 详细的信息

- **掌握度**：直观显示每个知识点的掌握程度
- **错题标记**：一眼看出哪些知识点有错题
- **关联信息**：清楚地展示知识点之间的关系
- **知识点内容**：在备注中查看详细内容

### 3. 易于识别

- **Emoji 图标**：使用 📝、⚠️、🔗 等图标区分不同类型的信息
- **结构化备注**：备注内容分段清晰
- **关联类型**：前置、扩展、平行等关系一目了然

## 📝 修改的文件

### 前端
1. `frontend/src/services/index.ts` - 添加 `grade` 参数
2. `frontend/src/pages/Knowledge/index.tsx` - 传递 `grade` 参数，更新文件名

### 后端
1. `backend/app/api/knowledge.py` - 完整的导出逻辑增强
   - 添加 `grade` 参数过滤
   - 查询错题关联
   - 增强思维导图内容
   - 更新标题和文件名

## ✅ 验证结果

- ✅ 前端 TypeScript 类型检查通过
- ✅ 前端生产构建成功（5.41s）
- ✅ 后端 Python 语法检查通过

## 🧪 测试场景

### 场景 1：导出数学七年级

**操作**：
1. 选择科目：数学
2. 选择年级：七年级
3. 点击"导出思维导图"

**预期结果**：
- 文件名：`knowledge_universe_1_math_grade7.xmind`
- 标题：`小明的知识宇宙 - 数学 - 七年级`
- 内容：只包含数学七年级的知识点

### 场景 2：导出数学所有年级

**操作**：
1. 选择科目：数学
2. 不选择年级
3. 点击"导出思维导图"

**预期结果**：
- 文件名：`knowledge_universe_1_math.xmind`
- 标题：`小明的知识宇宙 - 数学`
- 内容：包含数学所有年级的知识点

### 场景 3：验证错题标记

**前提**：
- 知识点"三角形"有 3 道错题
- 知识点"全等三角形"有 5 道错题

**预期结果**：
- 标题显示：`三角形 [80%] ⚠️3题`
- 备注显示：`⚠️ 错题关联: 3 道错题`

### 场景 4：验证关联信息

**前提**：
- "三角形" → "全等三角形" (前置关系)
- 关联描述："需要先掌握三角形的基本性质"
- 关联错题：#12, #15

**预期结果**：
```
🔗 知识点关联:
→ 全等三角形 (前置)
  描述: 需要先掌握三角形的基本性质
  关联错题: #12, #15
```

## 🎉 总结

**功能已完成！** ✅

现在"导出思维导图"功能支持：
1. ✅ 依据科目和年级过滤
2. ✅ 详细的知识点关联信息
3. ✅ 错题标记和统计
4. ✅ 结构化的备注内容
5. ✅ Emoji 图标增强可读性

用户可以根据需要导出不同范围的知识图谱，并在思维导图中清晰地看到：
- 每个知识点的掌握程度
- 哪些知识点有错题需要重点关注
- 知识点之间的关联关系
- 详细的知识点内容和学习资源
