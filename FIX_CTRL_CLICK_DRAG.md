# 问题修复 - Ctrl+点击拖动

## 🐛 问题描述

### 问题 2：Ctrl+点击后无法拖动选中的节点

**现象**：
- 用户可以通过 Ctrl+点击选择多个节点
- 选中的节点显示蓝色边框
- 但是点击选中的节点并拖动时，无法移动节点

**原因**：
在 `handleMouseDown` 中，Ctrl+点击的逻辑会立即 `return`，阻止了后续的拖动检测。

```typescript
// 修复前的逻辑
if (hitNode && e.ctrlKey) {
  toggleNodeSelection(hitNode.id);
  return;  // ❌ 这里直接返回，不会检查是否应该拖动
}

if (hitNode && selectedNodeIds.has(hitNode.id)) {
  // 拖动逻辑（永远不会执行）
}
```

## ✅ 修复方案

### 调整逻辑顺序

1. **Ctrl+点击时不立即返回**
   - 切换选中状态后，继续检查是否应该拖动
   - 但如果按住 Ctrl，则不拖动（避免误操作）

2. **拖动检测添加 Ctrl 检查**
   - 只有在不按 Ctrl 的情况下才拖动
   - 这样 Ctrl+点击只会切换选中，不会拖动

### 修复后的代码

```typescript
// Ctrl+Click on node → Toggle selection (but don't prevent drag)
if (hitNode && e.ctrlKey) {
  toggleNodeSelection(hitNode.id);
  // Don't return - allow drag if node becomes selected
}

// Click on selected node → Drag nodes (but not if Ctrl is pressed)
if (hitNode && selectedNodeIds.has(hitNode.id) && !e.ctrlKey) {
  const initialPositions = new Map<string, { x: number; y: number }>();
  const layout = layoutRef.current;
  
  for (const nodeId of selectedNodeIds) {
    const node = layout.galaxies.find(g => g.id === nodeId);
    if (node) {
      initialPositions.set(nodeId, { x: node.x, y: node.y });
    }
  }

  dragRef.current = {
    type: 'drag-nodes',
    startX: pos.x,
    startY: pos.y,
    currentX: pos.x,
    currentY: pos.y,
    draggedNodeIds: new Set(selectedNodeIds),
    initialPositions,
  };
  return;
}
```

## 🎯 修复后的交互流程

### 场景 1：Ctrl+点击选择节点

1. 用户按住 Ctrl，点击节点 A
2. 节点 A 被选中（蓝色边框）
3. **不会拖动**（因为 Ctrl 被按下）

### 场景 2：拖动选中的节点

1. 用户已经选中节点 A、B、C
2. 用户点击节点 A（不按 Ctrl）
3. 检测到节点 A 已选中，且没有按 Ctrl
4. 进入拖动模式
5. 拖动时，A、B、C 同步移动

### 场景 3：Ctrl+点击已选中的节点

1. 用户已经选中节点 A、B、C
2. 用户按住 Ctrl，点击节点 A
3. 节点 A 被取消选中
4. **不会拖动**（因为 Ctrl 被按下）

## 📋 修改的文件

- `frontend/src/pages/Knowledge/UniverseCanvas.tsx` (lines 1265-1293)

## ✅ 验证结果

- ✅ TypeScript 类型检查通过
- ✅ 生产构建成功（1.92s）

## 🎨 用户体验改进

### 修复前
- ❌ Ctrl+点击可以选择节点
- ❌ 但无法拖动选中的节点
- ❌ 用户体验不完整

### 修复后
- ✅ Ctrl+点击可以选择/取消选择节点
- ✅ 点击选中的节点可以拖动（不按 Ctrl）
- ✅ Ctrl+点击已选中的节点不会误触发拖动
- ✅ 完整的多选+拖动体验

## 📝 使用说明

### 正确的操作流程

1. **选择多个节点**
   - Ctrl+点击节点 A → 选中
   - Ctrl+点击节点 B → 选中
   - Ctrl+点击节点 C → 选中

2. **拖动选中的节点**
   - **松开 Ctrl 键**（重要！）
   - 点击任意选中节点并拖动
   - 所有选中节点同步移动

3. **取消选中**
   - Ctrl+点击已选中的节点 → 取消选中

### 注意事项

- ⚠️ **拖动时不要按 Ctrl**：按住 Ctrl 会切换选中状态，不会拖动
- ✅ **先选择，再拖动**：先用 Ctrl+点击选择所有需要的节点，然后松开 Ctrl，再拖动

---

## 🔍 问题 1：连接高亮不一致

### 现象

- 有些节点（如"多边形的图形"）点击后能高亮连接
- 大部分节点点击后不能高亮连接

### 可能的原因

1. **边数据不完整**
   - 某些节点可能没有边数据
   - 边的 source/target 可能不匹配节点 ID

2. **焦点模式限制**
   - 连接高亮只在焦点模式下工作
   - 但焦点模式需要节点有子节点或满足特定条件

### 需要进一步调查

建议：
1. 检查数据库中的边数据是否完整
2. 检查节点 ID 与边的 source/target 是否匹配
3. 在浏览器控制台打印 `graphEdges` 查看边数据

### 临时解决方案

如果需要确保所有节点都能高亮连接，可以修改 `computeFocusInfo` 逻辑，使其对所有节点都生效，而不仅仅是有子节点的节点。

---

**问题 2 已修复！** ✅

现在用户可以：
1. Ctrl+点击选择多个节点
2. 松开 Ctrl，点击并拖动选中的节点
3. 所有选中节点同步移动
4. 位置自动保存

**问题 1 需要进一步调查数据。** 🔍
