# 知识图谱交互增强 - 实现计划

## 🎯 需求概述

### 1. 点击高亮连接网络
- **行为**：点击知识点时，高亮该节点及其所有连接的节点和边
- **保留**：现有的展开子节点功能（焦点模式）
- **实现**：增强 `computeFocusInfo`，确保所有连接的节点都被高亮

### 2. 框选多个节点
- **交互**：鼠标左键在空白区域拖动 → 绘制矩形选择框
- **检测**：释放鼠标时，选中矩形内的所有节点
- **视觉**：半透明蓝色矩形框

### 3. Ctrl+点击多选
- **交互**：Ctrl+左键点击节点 → 添加/移除到选中集合
- **视觉**：选中节点显示蓝色高亮边框

### 4. 拖动选中节点
- **交互**：点击选中节点并拖动 → 所有选中节点同步移动
- **智能检测**：
  - 点击选中节点 → 拖动节点
  - 点击空白区域 → 框选或平移画布

### 5. 位置持久化
- **存储**：localStorage，按学科+年级分别存储
- **格式**：`knowledge-layout-${subject}-${grade}`
- **内容**：节点 ID → {x, y} 位置映射
- **加载**：页面加载时恢复自定义位置
- **重置**：添加"重置布局"按钮清除自定义位置

## 📐 技术设计

### 1. 状态管理

```typescript
// 新增状态
const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
const [selectionRect, setSelectionRect] = useState<{
  startX: number;
  startY: number;
  endX: number;
  endY: number;
} | null>(null);

// 自定义位置存储（ref，不触发重渲染）
const customPositionsRef = useRef<Map<string, {x: number, y: number}>>(new Map());
```

### 2. DragState 扩展

```typescript
interface DragState {
  type: 'pan' | 'connect' | 'select' | 'drag-nodes';
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  fromNodeId?: string;           // for 'connect'
  draggedNodeIds?: Set<string>;  // for 'drag-nodes'
  initialPositions?: Map<string, {x: number, y: number}>; // for 'drag-nodes'
}
```

### 3. 鼠标事件逻辑

#### handleMouseDown
```typescript
const hitNode = hitTestNode(pos.x, pos.y);

if (e.button === 0) {
  if (e.shiftKey && hitNode) {
    // Shift+点击 → 连接模式（现有）
    dragRef.current = { type: 'connect', ... };
  } else if (e.ctrlKey && hitNode) {
    // Ctrl+点击 → 多选（不拖动）
    toggleNodeSelection(hitNode.id);
    return;
  } else if (hitNode && selectedNodeIds.has(hitNode.id)) {
    // 点击选中节点 → 拖动节点
    dragRef.current = {
      type: 'drag-nodes',
      draggedNodeIds: new Set(selectedNodeIds),
      initialPositions: capturePositions(selectedNodeIds),
      ...
    };
  } else if (!hitNode) {
    // 点击空白 → 框选
    dragRef.current = { type: 'select', ... };
  } else {
    // 点击未选中节点 → 平移画布（现有）
    dragRef.current = { type: 'pan', ... };
  }
}
```

#### handleMouseMove
```typescript
if (drag.type === 'select') {
  // 更新选择框
  setSelectionRect({ startX: drag.startX, startY: drag.startY, endX: pos.x, endY: pos.y });
} else if (drag.type === 'drag-nodes') {
  // 批量移动节点
  const dx = pos.x - drag.currentX;
  const dy = pos.y - drag.currentY;
  for (const nodeId of drag.draggedNodeIds) {
    const initial = drag.initialPositions.get(nodeId);
    customPositionsRef.current.set(nodeId, {
      x: initial.x + dx,
      y: initial.y + dy
    });
  }
}
```

#### handleMouseUp
```typescript
if (drag.type === 'select') {
  // 检测矩形内的节点
  const nodesInRect = getNodesInRect(selectionRect);
  setSelectedNodeIds(new Set(nodesInRect.map(n => n.id)));
  setSelectionRect(null);
} else if (drag.type === 'drag-nodes') {
  // 保存位置到 localStorage
  saveCustomPositions();
}
```

### 4. 位置持久化

```typescript
// 存储格式
interface LayoutStorage {
  positions: Record<string, {x: number, y: number}>;
  timestamp: number;
  version: number; // 用于未来兼容性
}

// localStorage key
const getStorageKey = (subject?: string, grade?: number) => {
  if (!subject || !grade) return 'knowledge-layout-default';
  return `knowledge-layout-${subject}-${grade}`;
};

// 保存
const saveCustomPositions = () => {
  const key = getStorageKey(currentSubject, currentGrade);
  const data: LayoutStorage = {
    positions: Object.fromEntries(customPositionsRef.current),
    timestamp: Date.now(),
    version: 1,
  };
  localStorage.setItem(key, JSON.stringify(data));
};

// 加载
const loadCustomPositions = () => {
  const key = getStorageKey(currentSubject, currentGrade);
  const stored = localStorage.getItem(key);
  if (stored) {
    const data: LayoutStorage = JSON.parse(stored);
    customPositionsRef.current = new Map(Object.entries(data.positions));
  }
};

// 重置
const resetLayout = () => {
  const key = getStorageKey(currentSubject, currentGrade);
  localStorage.removeItem(key);
  customPositionsRef.current.clear();
  setSelectedNodeIds(new Set());
  // 触发重新布局
  forceUpdate();
};
```

### 5. 布局计算集成

```typescript
// 在 buildLayout 中优先使用自定义位置
const buildLayout = useCallback(() => {
  // ... 现有布局计算 ...
  
  // 应用自定义位置
  for (const galaxy of galaxies) {
    const customPos = customPositionsRef.current.get(galaxy.id);
    if (customPos) {
      galaxy.x = customPos.x;
      galaxy.y = customPos.y;
    }
  }
  
  // ... 返回布局 ...
}, [graphNodes, graphEdges, customPositionsRef.current]);
```

### 6. 渲染增强

```typescript
// 绘制选中节点高亮
for (const nodeId of selectedNodeIds) {
  const node = allNodeMap.get(nodeId);
  if (node) {
    const screen = worldToScreen(node.x, node.y);
    ctx.strokeStyle = COLORS.selected; // #6366f1
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, node.radius + 5, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// 绘制选择框
if (selectionRect) {
  const start = worldToScreen(selectionRect.startX, selectionRect.startY);
  const end = worldToScreen(selectionRect.endX, selectionRect.endY);
  ctx.fillStyle = 'rgba(99, 102, 241, 0.1)';
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.5)';
  ctx.lineWidth = 2;
  ctx.fillRect(start.x, start.y, end.x - start.x, end.y - start.y);
  ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
}
```

### 7. UI 组件

```typescript
// 在面包屑导航旁边添加重置按钮
<Button
  size="small"
  icon={<ReloadOutlined />}
  onClick={resetLayout}
  style={{ marginLeft: 8 }}
>
  重置布局
</Button>
```

## 🔄 交互流程

### 场景 1：框选节点
1. 用户在空白区域按下鼠标左键
2. 拖动鼠标 → 绘制蓝色半透明矩形
3. 释放鼠标 → 选中矩形内的所有节点
4. 选中节点显示蓝色边框

### 场景 2：Ctrl+多选
1. 用户 Ctrl+点击节点 A → 节点 A 被选中（蓝色边框）
2. 用户 Ctrl+点击节点 B → 节点 A 和 B 都被选中
3. 用户 Ctrl+点击节点 A → 节点 A 被取消选中，只有 B 被选中

### 场景 3：拖动选中节点
1. 用户选中节点 A、B、C
2. 点击节点 B 并拖动 → A、B、C 同步移动
3. 释放鼠标 → 位置保存到 localStorage

### 场景 4：位置持久化
1. 用户在"数学 - 7年级"拖动节点到新位置
2. 刷新页面 → 节点位置保持不变
3. 切换到"数学 - 8年级" → 使用算法布局（不同的 localStorage key）
4. 切换回"数学 - 7年级" → 恢复之前的自定义位置

### 场景 5：重置布局
1. 用户点击"重置布局"按钮
2. 清除当前学科+年级的自定义位置
3. 清除选中状态
4. 重新运行力导向布局算法

## 🎨 视觉设计

### 选中节点
- 边框颜色：`#6366f1`（indigo）
- 边框宽度：3px
- 边框偏移：radius + 5px
- 动画：可选的脉冲效果

### 选择框
- 填充：`rgba(99, 102, 241, 0.1)`（半透明蓝色）
- 边框：`rgba(99, 102, 241, 0.5)`（半透明蓝色）
- 边框宽度：2px
- 虚线：可选

### 重置按钮
- 位置：面包屑导航右侧
- 图标：`ReloadOutlined`
- 尺寸：small
- 样式：默认按钮

## 🧪 测试计划

### 功能测试
1. **框选**
   - [ ] 空白区域拖动绘制矩形
   - [ ] 矩形内节点被选中
   - [ ] 选中节点显示蓝色边框

2. **Ctrl+多选**
   - [ ] Ctrl+点击添加节点到选中集合
   - [ ] Ctrl+点击已选中节点移除
   - [ ] 多个节点可同时选中

3. **拖动节点**
   - [ ] 点击选中节点开始拖动
   - [ ] 所有选中节点同步移动
   - [ ] 释放鼠标后位置保存

4. **位置持久化**
   - [ ] 拖动后刷新页面，位置保持
   - [ ] 切换学科/年级，使用独立布局
   - [ ] 重置布局清除自定义位置

5. **点击高亮**
   - [ ] 点击节点高亮所有连接的节点和边
   - [ ] 保留展开子节点功能

### 边界测试
- [ ] 选择框跨越画布边界
- [ ] 拖动节点到画布外
- [ ] localStorage 存储大小限制
- [ ] 节点数量 > 100 时的性能

### 兼容性测试
- [ ] 与现有焦点模式兼容
- [ ] 与 Shift+连接模式兼容
- [ ] 与右键菜单兼容
- [ ] 与缩放/平移兼容

## 📝 实现顺序

1. ✅ 探索代码结构
2. ✅ 设计状态管理
3. ⏳ 增强 computeFocusInfo（高亮连接）
4. ⏳ 实现框选功能
5. ⏳ 实现 Ctrl+多选
6. ⏳ 实现拖动选中节点
7. ⏳ 实现位置持久化
8. ⏳ 添加重置布局按钮
9. ⏳ 渲染选中节点高亮
10. ⏳ 测试验证
11. ⏳ TypeScript 类型检查和构建

---

**预计完成时间**：根据代码复杂度，预计需要完整实现和测试。

**关键风险**：
- 拖动节点与平移画布的冲突检测
- localStorage 存储大小限制（每个域名 5-10MB）
- 自定义位置与力导向布局的冲突

**缓解措施**：
- 智能检测点击目标（选中节点 vs 空白区域）
- 只存储被移动过的节点位置
- 自定义位置优先级高于算法布局
