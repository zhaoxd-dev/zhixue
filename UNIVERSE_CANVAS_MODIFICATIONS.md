# UniverseCanvas.tsx 修改清单

## 修改概述

由于需要添加多选、框选、拖动和位置持久化功能，需要对 UniverseCanvas.tsx 进行大规模修改。

## 关键修改点

### 1. 导入和类型定义（已完成）
- ✅ 添加 `useState` 导入
- ✅ 扩展 `DragState` 类型，添加 `'select'` 和 `'drag-nodes'` 类型
- ✅ 添加 `SelectionRect` 接口
- ✅ 添加 `onResetLayout` 到 Props

### 2. buildLayout 函数（已完成）
- ✅ 添加 `customPositions` 参数
- ✅ 在布局计算后应用自定义位置

### 3. 组件状态（待实现）

需要在组件函数开始处添加：

```typescript
// 在 timeRef 后面添加：

// ─── New: Multi-selection and custom positions ─────────────────────

const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null);
const customPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
const [layoutVersion, setLayoutVersion] = useState(0);

// ─── Position persistence helpers ──────────────────────────────────

const getStorageKey = useCallback(() => {
  if (!currentSubject || !currentGrade) return 'knowledge-layout-default';
  return `knowledge-layout-${currentSubject}-${currentGrade}`;
}, [currentSubject, currentGrade]);

const saveCustomPositions = useCallback(() => {
  const key = getStorageKey();
  const data = {
    positions: Object.fromEntries(customPositionsRef.current),
    timestamp: Date.now(),
    version: 1,
  };
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn('Failed to save custom positions:', e);
  }
}, [getStorageKey]);

const loadCustomPositions = useCallback(() => {
  const key = getStorageKey();
  try {
    const stored = localStorage.getItem(key);
    if (stored) {
      const data = JSON.parse(stored);
      customPositionsRef.current = new Map(Object.entries(data.positions));
    } else {
      customPositionsRef.current.clear();
    }
  } catch (e) {
    console.warn('Failed to load custom positions:', e);
    customPositionsRef.current.clear();
  }
}, [getStorageKey]);

const resetLayout = useCallback(() => {
  const key = getStorageKey();
  try {
    localStorage.removeItem(key);
  } catch (e) {
    console.warn('Failed to remove custom positions:', e);
  }
  customPositionsRef.current.clear();
  setSelectedNodeIds(new Set());
  setLayoutVersion(v => v + 1);
  onResetLayout?.();
}, [getStorageKey, onResetLayout]);

// Load custom positions when subject/grade changes
useEffect(() => {
  loadCustomPositions();
  setLayoutVersion(v => v + 1);
}, [currentSubject, currentGrade, loadCustomPositions]);
```

### 4. 修改 buildLayout 调用（待实现）

将：
```typescript
const layout = buildLayout(graphNodes, graphEdges);
```

改为：
```typescript
const layout = buildLayout(graphNodes, graphEdges, customPositionsRef.current);
```

并添加 `layoutVersion` 到依赖数组：
```typescript
}, [graphNodes, graphEdges, layoutVersion]);
```

### 5. 添加辅助函数（待实现）

在 `handleMouseDown` 之前添加：

```typescript
// ─── Selection helpers ─────────────────────────────────────────────

const getNodesInRect = useCallback((rect: SelectionRect): CanvasNode[] => {
  const layout = layoutRef.current;
  const result: CanvasNode[] = [];
  
  // Convert screen rect to world coordinates
  const worldStart = screenToWorld(rect.startX, rect.startY);
  const worldEnd = screenToWorld(rect.endX, rect.endY);
  
  const minX = Math.min(worldStart.x, worldEnd.x);
  const maxX = Math.max(worldStart.x, worldEnd.x);
  const minY = Math.min(worldStart.y, worldEnd.y);
  const maxY = Math.max(worldStart.y, worldEnd.y);
  
  for (const galaxy of layout.galaxies) {
    if (galaxy.x >= minX && galaxy.x <= maxX && galaxy.y >= minY && galaxy.y <= maxY) {
      result.push(galaxy);
    }
  }
  
  return result;
}, [screenToWorld]);

const toggleNodeSelection = useCallback((nodeId: string) => {
  setSelectedNodeIds(prev => {
    const next = new Set(prev);
    if (next.has(nodeId)) {
      next.delete(nodeId);
    } else {
      next.add(nodeId);
    }
    return next;
  });
}, []);
```

### 6. 修改 handleMouseDown（待实现）

完全重写鼠标按下逻辑以支持多选和拖动：

```typescript
const handleMouseDown = useCallback(
  (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getCanvasPos(e);
    const hitNode = hitTestNode(pos.x, pos.y);

    // Right click - context menu
    if (e.button === 2) {
      e.preventDefault();
      if (hitNode) {
        onNodeRightClick?.(hitNode.id, e.clientX, e.clientY);
      } else {
        onCanvasRightClick?.(e.clientX, e.clientY);
      }
      return;
    }

    // Left click
    if (e.button === 0) {
      // Shift + click on node → connect mode
      if (e.shiftKey && hitNode) {
        dragRef.current = {
          type: 'connect',
          startX: pos.x,
          startY: pos.y,
          fromNodeId: hitNode.id,
          currentX: pos.x,
          currentY: pos.y,
        };
        return;
      }

      // Ctrl + click on node → toggle selection
      if (e.ctrlKey && hitNode) {
        toggleNodeSelection(hitNode.id);
        return;
      }

      // Click on selected node → drag nodes
      if (hitNode && selectedNodeIds.has(hitNode.id)) {
        const initialPositions = new Map<string, { x: number; y: number }>();
        for (const nodeId of selectedNodeIds) {
          const node = layoutRef.current.galaxies.find(g => g.id === nodeId);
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

      // Click on empty space → box select
      if (!hitNode) {
        dragRef.current = {
          type: 'select',
          startX: pos.x,
          startY: pos.y,
          currentX: pos.x,
          currentY: pos.y,
        };
        return;
      }

      // Click on unselected node → pan (existing behavior)
      dragRef.current = {
        type: 'pan',
        startX: pos.x,
        startY: pos.y,
        currentX: pos.x,
        currentY: pos.y,
      };
    }
  },
  [getCanvasPos, hitTestNode, onNodeRightClick, onCanvasRightClick, toggleNodeSelection, selectedNodeIds],
);
```

### 7. 修改 handleMouseMove（待实现）

添加框选和拖动节点的处理：

```typescript
const handleMouseMove = useCallback(
  (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getCanvasPos(e);
    const drag = dragRef.current;

    if (drag) {
      if (drag.type === 'pan') {
        const dx = (pos.x - drag.currentX) / cameraRef.current.zoom;
        const dy = (pos.y - drag.currentY) / cameraRef.current.zoom;
        cameraRef.current.x -= dx;
        cameraRef.current.y -= dy;
        cameraTargetRef.current.x -= dx;
        cameraTargetRef.current.y -= dy;
      } else if (drag.type === 'select') {
        // Update selection rectangle
        setSelectionRect({
          startX: drag.startX,
          startY: drag.startY,
          endX: pos.x,
          endY: pos.y,
        });
      } else if (drag.type === 'drag-nodes') {
        // Move selected nodes
        const worldStart = screenToWorld(drag.startX, drag.startY);
        const worldCurrent = screenToWorld(pos.x, pos.y);
        const dx = worldCurrent.x - worldStart.x;
        const dy = worldCurrent.y - worldStart.y;

        for (const nodeId of drag.draggedNodeIds!) {
          const initial = drag.initialPositions!.get(nodeId);
          if (initial) {
            const node = layoutRef.current.galaxies.find(g => g.id === nodeId);
            if (node) {
              node.x = initial.x + dx;
              node.y = initial.y + dy;
              customPositionsRef.current.set(nodeId, { x: node.x, y: node.y });
            }
          }
        }
      }
      drag.currentX = pos.x;
      drag.currentY = pos.y;
    } else {
      const hitNode = hitTestNode(pos.x, pos.y);
      const newHovered = hitNode?.id || null;
      if (newHovered !== hoveredNodeRef.current) {
        hoveredNodeRef.current = newHovered;
        const canvas = canvasRef.current;
        if (canvas) {
          canvas.style.cursor = newHovered ? 'pointer' : 'grab';
        }
      }
    }
  },
  [getCanvasPos, hitTestNode, screenToWorld],
);
```

### 8. 修改 handleMouseUp（待实现）

添加框选完成和保存位置的处理：

```typescript
const handleMouseUp = useCallback(
  (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getCanvasPos(e);
    const drag = dragRef.current;
    dragRef.current = null;

    if (drag?.type === 'connect' && drag.fromNodeId) {
      const hitNode = hitTestNode(pos.x, pos.y);
      if (hitNode && hitNode.id !== drag.fromNodeId) {
        onConnectNodes?.(drag.fromNodeId, hitNode.id);
      }
      return;
    }

    if (drag?.type === 'select') {
      // Complete box selection
      if (selectionRect) {
        const nodesInRect = getNodesInRect(selectionRect);
        setSelectedNodeIds(new Set(nodesInRect.map(n => n.id)));
      }
      setSelectionRect(null);
      return;
    }

    if (drag?.type === 'drag-nodes') {
      // Save custom positions
      saveCustomPositions();
      return;
    }

    if (drag?.type === 'pan') {
      const dist = Math.sqrt(
        (pos.x - drag.startX) ** 2 + (pos.y - drag.startY) ** 2,
      );
      if (dist < 5) {
        const hitNode = hitTestNode(pos.x, pos.y);
        if (hitNode) {
          onFocusChange(hitNode.id);
        } else {
          // Click on empty space
          if (focusedNodeId) {
            const layout = layoutRef.current;
            const drillCenterId = getDrillCenter(focusedNodeId, layout);
            if (drillCenterId) {
              const drillCenterNode = layout.allNodesMap.get(drillCenterId);
              if (drillCenterNode?.parent_id) {
                onFocusChange(String(drillCenterNode.parent_id));
              } else {
                onFocusChange(null);
              }
            } else {
              onFocusChange(null);
            }
          }
        }
      }
    }
  },
  [
    getCanvasPos,
    hitTestNode,
    onConnectNodes,
    selectionRect,
    getNodesInRect,
    saveCustomPositions,
    onFocusChange,
    focusedNodeId,
  ],
);
```

### 9. 修改渲染函数（待实现）

在 `render` 函数的末尾，绘制选中节点高亮和选择框之前添加：

```typescript
// ── Pass 6: Selected nodes highlight ──
for (const nodeId of selectedNodeIds) {
  const node = allNodeMap.get(nodeId);
  if (node) {
    const screen = worldToScreen(node.x, node.y);
    ctx.save();
    ctx.strokeStyle = COLORS.selected;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, node.radius * cam.zoom + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

// ── Pass 7: Selection rectangle ──
if (selectionRect) {
  ctx.save();
  ctx.fillStyle = 'rgba(99, 102, 241, 0.1)';
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.5)';
  ctx.lineWidth = 2;
  const w = selectionRect.endX - selectionRect.startX;
  const h = selectionRect.endY - selectionRect.startY;
  ctx.fillRect(selectionRect.startX, selectionRect.startY, w, h);
  ctx.strokeRect(selectionRect.startX, selectionRect.startY, w, h);
  ctx.restore();
}
```

## 实施步骤

由于修改较多，建议：

1. 先备份原文件（已完成）
2. 逐步添加新状态和辅助函数
3. 修改鼠标事件处理
4. 修改渲染逻辑
5. 测试每个功能

## 风险和注意事项

- 确保 `customPositionsRef.current` 在 `buildLayout` 调用时已加载
- 框选和拖动可能与现有的平移冲突，需要仔细测试
- localStorage 可能达到容量限制，需要错误处理
- 选中节点的高亮应该在所有其他元素之上渲染
