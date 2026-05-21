# 知识图谱布局 - 快速参考

## 🎯 三层距离体系

```
最小距离 : 理想距离 : 星系间距
  120px  :  180px   :  1200px
   1     :   1.5    :    10
```

## ⚙️ 关键参数（UniverseCanvas.tsx, lines 204-210）

```typescript
const iterations = 200;        // 迭代次数
const k = 180;                // 理想距离（知识点舒适间距）
const minDistance = 120;      // 最小距离（防止重叠）
const c_rep = 30000;          // 斥力常数（推开节点）
const c_spring = 0.2;         // 弹簧常数（拉近连接节点）
const c_chapter = 0.08;       // 章节内聚（聚拢同章节）
const damping = 0.88;         // 阻尼系数（收敛速度）
const chapterSpacing = 1200;  // 星系间距（章节中心距离）
```

## 🔧 快速调优

### 知识点太拥挤
```typescript
minDistance: 150      // ↑ +25%
k: 200               // ↑ +11%
c_rep: 40000         // ↑ +33%
```

### 知识点太分散
```typescript
minDistance: 100      // ↓ -17%
k: 150               // ↓ -17%
c_rep: 20000         // ↓ -33%
```

### 星系聚类不明显
```typescript
chapterSpacing: 1500  // ↑ +25%
c_chapter: 0.12      // ↑ +50%
```

### 星系太分散
```typescript
chapterSpacing: 1000  // ↓ -17%
c_chapter: 0.05      // ↓ -38%
```

## 🎨 差异化斥力

```typescript
const sameChapter = (n1.chapter || '其他') === (n2.chapter || '其他');
const repulsionMultiplier = sameChapter ? 1.0 : 0.3;
```

- **同章节**：1.0× 完整斥力（防止拥挤）
- **不同章节**：0.3× 减弱斥力（允许更紧密）

## 📊 性能参考

| 节点数 | 计算时间 | 状态 |
|--------|----------|------|
| 10     | < 15ms   | ✅ 极快 |
| 50     | < 130ms  | ✅ 快速 |
| 100    | < 650ms  | ✅ 可接受 |
| 200+   | > 1s     | ⚠️ 考虑优化 |

## 🚀 新功能

### 1. 层次管理（右键菜单）
- **移动到...** (`DragOutlined`) - 选择新父节点
- **设为独立知识点** (`DisconnectOutlined`) - 移除父节点

**API:** `POST /api/knowledge/points/move`

### 2. 双向导航（详情面板）
- **← 前置知识点** - 当前节点是目标的边
- **→ 后续知识点** - 当前节点是源的边

**文件:** `PointDetailPanel.tsx` (lines 324-503)

## 📚 文档索引

| 文档 | 内容 |
|------|------|
| `FORCE_DIRECTED_LAYOUT.md` | 算法详解、参数说明、调优指南 |
| `KNOWLEDGE_HIERARCHY.md` | 层次管理功能、API 文档 |
| `KNOWLEDGE_NAVIGATION.md` | 双向导航、探索技巧 |
| `LAYOUT_OPTIMIZATION.md` | 参数调优历程、用户体验改进 |
| `PHASE_10_SUMMARY.md` | 完整总结、测试验证、改进对比 |
| `AGENTS.md` | 项目规则（Phase 10 章节） |

## 🧪 测试清单

- [ ] 知识点间距 120-180px（舒适）
- [ ] 同章节知识点聚在一起
- [ ] 不同章节距离 1200px（明显）
- [ ] 需要平移访问不同星系
- [ ] 点击知识点准确（不误点）
- [ ] 拖动画布流畅
- [ ] 缩放正常工作
- [ ] 移动知识点成功
- [ ] 设为独立知识点成功
- [ ] 循环依赖检测有效
- [ ] 双向导航正常

## 🎯 用户体验目标

✅ **舒适的间距** - 知识点不拥挤，易于点击
✅ **明显的聚类** - 章节形成清晰的"星系"
✅ **自然的关联** - 相关知识点聚在一起
✅ **流畅的航行** - 从一个星系到另一个星系

---

**快速开始：**
1. 打开知识图谱页面
2. 观察星系分布（章节聚类）
3. 点击知识点查看详情
4. 使用前置/后续导航探索
5. 右键点击调整层次结构
6. 拖动画布在星系间航行

**遇到问题？**
- 知识点太拥挤 → 增加 `minDistance` 和 `k`
- 星系不明显 → 增加 `chapterSpacing`
- 性能慢 → 减少 `iterations` 或使用四叉树优化
