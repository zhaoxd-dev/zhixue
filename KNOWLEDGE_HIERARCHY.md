# 知识点层级管理功能

## 功能概述

在知识体系页面中，新增了两个知识点层级管理功能：
1. **移动到...** - 将知识点移动到另一个知识点下作为子知识点
2. **独立出来** - 将子知识点独立为顶层知识点

## 使用方法

### 1. 移动知识点

**操作步骤：**
1. 在知识宇宙画布中，右键点击要移动的知识点
2. 在弹出菜单中选择"移动到..."
3. 在弹出的对话框中：
   - 确认要移动的知识点
   - 选择目标父知识点（或选择"🌌 顶层（独立知识点）"）
4. 点击"确认移动"

**功能说明：**
- 可以将任何知识点移动到另一个知识点下成为其子知识点
- 可以将子知识点移到顶层成为独立知识点
- 系统会自动检测并阻止循环引用（不能将知识点移到自己或自己的子孙节点下）
- 移动后会立即刷新知识图谱显示

**示例场景：**
- 将"二次函数"移动到"函数"下，建立父子关系
- 将"勾股定理"从"三角形"下移到"几何"下，重新组织层级
- 将某个子知识点移到顶层，使其成为独立的知识点

### 2. 独立知识点

**操作步骤：**
1. 在知识宇宙画布中，右键点击要独立的知识点
2. 在弹出菜单中选择"独立出来"
3. 在确认对话框中点击"确定"

**功能说明：**
- 快速将子知识点变为顶层知识点
- 等同于"移动到..." → 选择"顶层"
- 如果知识点已经是顶层，会提示"该知识点已经是顶层知识点"

**示例场景：**
- 将"平方根"从"实数"下独立出来，成为单独的知识点
- 重新组织知识结构时，快速提升某些知识点的层级

## 右键菜单结构

知识点右键菜单现在包含以下选项（按顺序）：

1. **编辑知识点** - 修改知识点信息
2. **创建子知识点** - 在当前知识点下创建子节点
3. **建立航路** - 创建知识点之间的关联关系
4. **---** (分隔线)
5. **移动到...** ⭐ 新增
6. **独立出来** ⭐ 新增
7. **合并知识点** - 将两个知识点合并
8. **---** (分隔线)
9. **删除知识点** - 删除当前知识点

## 技术实现

### 后端 API

**新增端点：** `POST /api/knowledge/points/move`

**请求参数：**
```json
{
  "point_id": 123,           // 要移动的知识点ID
  "new_parent_id": 456       // 新的父知识点ID，null表示移到顶层
}
```

**响应：**
```json
{
  "message": "已将知识点「二次函数」移动到「函数」下",
  "point_id": 123,
  "old_parent_id": 789,
  "new_parent_id": 456
}
```

**安全检查：**
1. 验证要移动的知识点存在
2. 验证目标父知识点存在（如果不是移到顶层）
3. 不允许移到自己下面
4. 递归检查是否会形成循环（不允许移到自己的子孙节点下）

**循环检测算法：**
```python
async def is_descendant(ancestor_id: int, descendant_id: int) -> bool:
    """检查 descendant_id 是否是 ancestor_id 的子孙"""
    children_result = await db.execute(
        select(KnowledgePoint).where(KnowledgePoint.parent_id == ancestor_id)
    )
    children = children_result.scalars().all()
    for child in children:
        if child.id == descendant_id:
            return True
        if await is_descendant(child.id, descendant_id):
            return True
    return False
```

### 前端实现

**新增状态：**
```typescript
const [moveModalOpen, setMoveModalOpen] = useState(false);
const [movePointId, setMovePointId] = useState<number | undefined>();
const [moveTargetId, setMoveTargetId] = useState<number | null>(null);
const [moving, setMoving] = useState(false);
```

**新增处理函数：**
- `handleOpenMove(pointId)` - 打开移动对话框
- `handleMoveToIndependent(pointId)` - 快速独立知识点
- `handleMovePoint()` - 执行移动操作

**新增服务方法：**
```typescript
async movePoint(pointId: number, newParentId: number | null): Promise<{
  message: string;
  point_id: number;
  old_parent_id: number | null;
  new_parent_id: number | null;
}>
```

## 用户体验优化

1. **移动预览**：在对话框中实时显示移动效果预览
2. **智能提示**：
   - 如果知识点已在目标位置，提示"知识点已在该位置"
   - 如果已是顶层知识点，提示"该知识点已经是顶层知识点"
3. **错误提示**：
   - 循环引用：提示"不能将知识点移到自己的子孙节点下（会形成循环）"
   - 移到自己：提示"不能将知识点移到自己下面"
4. **即时刷新**：移动成功后立即刷新知识图谱和知识点列表

## 数据库变更

**无需数据库迁移**，使用现有的 `KnowledgePoint.parent_id` 字段。

## 测试场景

### 正常场景
1. ✅ 将顶层知识点移到另一个知识点下
2. ✅ 将子知识点移到另一个父节点下
3. ✅ 将子知识点移到顶层（独立）
4. ✅ 使用"独立出来"快捷操作

### 边界场景
1. ✅ 移到当前父节点（提示已在该位置）
2. ✅ 独立已是顶层的知识点（提示已是顶层）
3. ✅ 移到自己下面（阻止并提示）
4. ✅ 移到自己的子节点下（阻止并提示循环）
5. ✅ 移到自己的孙节点下（阻止并提示循环）

## 文件清单

**后端：**
- `backend/app/api/knowledge.py` - 新增 `move_knowledge_point` 端点（lines 320-410）

**前端：**
- `frontend/src/services/index.ts` - 新增 `movePoint` 方法（lines 144-155）
- `frontend/src/pages/Knowledge/index.tsx` - 新增移动功能 UI 和逻辑
  - 状态定义（lines 81-85）
  - 处理函数（lines 265-345）
  - 右键菜单项（lines 448-465）
  - 移动对话框（lines 884-966）
  - 新增图标导入（lines 23-24）

**文档：**
- `AGENTS.md` - 更新 API 端点统计（line 70）
- `KNOWLEDGE_HIERARCHY.md` - 本文档

## 构建验证

- ✅ TypeScript 类型检查通过
- ✅ 生产构建成功
- ✅ 无编译错误或警告

## 后续优化建议

1. **批量移动**：支持一次移动多个知识点
2. **拖拽移动**：在画布上直接拖拽知识点到目标位置
3. **移动历史**：记录知识点的移动历史，支持撤销
4. **权限控制**：根据用户角色限制移动操作
5. **移动影响分析**：显示移动会影响哪些学习记录、错题本等
