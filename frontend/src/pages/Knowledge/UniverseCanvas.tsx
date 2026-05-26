/**
 * UniverseCanvas - Focus + Context star-field engine for Knowledge Universe
 * 
 * Hierarchy:
 * Galaxy  = parent knowledge point (parent_id = null, e.g. "有理数")
 * Star    = child knowledge point (parent_id != null, e.g. "正数和负数")
 * 
 * Default view: only galaxies visible (stars absorbed into galaxy glow).
 * Focus view:   clicked galaxy/star spotlighted, others fade to ~25% opacity,
 *               connected nodes glow at full brightness with labeled edges.
 */
import React, { useRef, useEffect, useCallback, useState } from 'react';
import type { GraphNode, GraphEdge } from '../../types';

// —— Types

export interface CanvasNode extends GraphNode {
  x: number;
  y: number;
  radius: number;
  color: string;
  glowColor: string;
}

interface DragState {
  type: 'pan' | 'connect' | 'drag-nodes';
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  fromNodeId?: string; // for 'connect'
  draggedNodeIds?: Set<string>; // for 'drag-nodes'
  initialPositions?: Map<string, { x: number; y: number }>; // for 'drag-nodes'
}

interface Props {
  graphNodes: GraphNode[];
  graphEdges: GraphEdge[];
  focusedNodeId: string | null;
  onFocusChange: (nodeId: string | null) => void;
  onNodeRightClick: (nodeId: string, x: number, y: number) => void;
  onConnectNodes?: (fromId: string, toId: string) => void;
  onCanvasRightClick?: (x: number, y: number) => void;
  currentSubject?: string;
  currentGrade?: number;
  onResetLayout?: () => void; // Callback to trigger layout reset
}

// —— Constants

const COLORS = {
  background: '#0a0e27',
  stars: '#ffffff',
  mastered: '#52c41a',
  learning: '#faad14',
  weak: '#ff4d4f',
  unknown: '#4a4a6a',
  prerequisite: '#ff6b6b',
  extension: '#4ecdc4',
  parallel: '#45b7d1',
  selected: '#6366f1',
  hover: 'rgba(255, 255, 255, 0.15)',
  connectLine: '#6366f1',
};

const RELATION_LABELS: Record<string, string> = {
  prerequisite: '前置',
  extension: '扩展',
  parallel: '平行',
};

const BG_OPACITY = 0.25;    // Unfocused, unconnected nodes
const CONNECTED_OPACITY = 1.0; // Connected nodes in focus mode
const TRANSITION_SPEED = 0.06; // Camera lerp speed per frame

// —— Helpers

// Node type classification based on filter criteria
type NodeType = 'parent' | 'child' | 'cross';

function getNodeType(
  node: GraphNode,
  currentSubject?: string,
  currentGrade?: number
): NodeType {
  const isMatchingGrade = currentGrade === undefined || node.grade === currentGrade;
  const isMatchingSubject = currentSubject === undefined || node.subject === currentSubject;
  const isCrossGrade = currentGrade !== undefined && node.grade !== currentGrade;
  const isCrossSubject = currentSubject !== undefined && node.subject !== currentSubject;
  const isParent = node.children_count > 0;

  if (isCrossGrade || isCrossSubject) {
    return 'cross';
  } else if (isParent) {
    return 'parent';
  }
  return 'child';
}

function getNodeStyle(
  node: GraphNode,
  nodeType: NodeType,
  isExternal: boolean
): {
  radius: number;
  opacity: number;
  borderStyle: 'solid' | 'dashed' | 'dotted';
  borderWidth: number;
  showIndicator: boolean;
  indicatorText: string;
} {
  const baseRadius = isExternal ? 16 : 20;

  switch (nodeType) {
    case 'parent':
      return {
        radius: baseRadius * 1.2,
        opacity: 1,
        borderStyle: 'solid',
        borderWidth: 3,
        showIndicator: false,
        indicatorText: '',
      };
    case 'child':
      return {
        radius: baseRadius * 0.95,
        opacity: 0.95,
        borderStyle: 'dashed',
        borderWidth: 2,
        showIndicator: false,
        indicatorText: '',
      };
    case 'cross':
      return {
        radius: baseRadius * 0.8,
        opacity: 0.75,
        borderStyle: 'dotted',
        borderWidth: 2,
        showIndicator: true,
        indicatorText: '', // Will be set in drawNode based on current filter
      };
    default:
      return {
        radius: baseRadius,
        opacity: 1,
        borderStyle: 'solid',
        borderWidth: 2,
        showIndicator: false,
        indicatorText: '',
      };
  }
}

function getMasteryColor(level: number): string {
  if (level >= 80) return COLORS.mastered;
  if (level >= 50) return COLORS.learning;
  if (level > 0) return COLORS.weak;
  return COLORS.unknown;
}

function getMasteryGlow(level: number): string {
  if (level >= 80) return 'rgba(82, 196, 26, 0.4)';
  if (level >= 50) return 'rgba(250, 173, 20, 0.4)';
  if (level > 0) return 'rgba(255, 77, 79, 0.4)';
  return 'rgba(74, 74, 106, 0.2)';
}

function getRelationColor(type: string): string {
  return (COLORS as Record<string, string>)[type] || '#888';
}

function lightenColor(hex: string, percent: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, ((num >> 16) & 0xff) + percent);
  const g = Math.min(255, ((num >> 8) & 0xff) + percent);
  const b = Math.min(255, (num & 0xff) + percent);
  return `rgb(${r}, ${g}, ${b})`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// Layout version - bump this when layout algorithm changes to invalidate cached positions
const LAYOUT_VERSION = 3;

// —— Layout

/** Build layout: use force-directed algorithm for better clustering */
function buildLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  customPositions?: Map<string, { x: number; y: number }>,
  layoutVersion?: number,
): {
  galaxies: CanvasNode[];
  childrenMap: Map<string, CanvasNode[]>;
  allNodesMap: Map<string, GraphNode>;
  edges: GraphEdge[];
} {
  const galaxyNodes: GraphNode[] = [];
  const childMap = new Map<string, GraphNode[]>();
  const allNodesMap = new Map<string, GraphNode>();
  const edgesCopy: GraphEdge[] = [...edges];

  for (const n of nodes) {
    allNodesMap.set(n.id, n);
    if (n.parent_id) {
      const parentId = String(n.parent_id);
      if (!childMap.has(parentId)) childMap.set(parentId, []);
      childMap.get(parentId)!.push(n);
    } else {
      galaxyNodes.push(n);
    }
  }

  // Use force-directed layout for galaxies
  const canvasGalaxies = forceDirectedLayout(galaxyNodes, edges, childMap);

  // Apply custom positions only if layout version matches
  if (customPositions && layoutVersion === LAYOUT_VERSION) {
    for (const galaxy of canvasGalaxies) {
      const customPos = customPositions.get(galaxy.id);
      if (customPos) {
        galaxy.x = customPos.x;
        galaxy.y = customPos.y;
      }
    }
  }

  // Convert childre to CanvasNode
  const canvasChildrenMap = new Map<string, CanvasNode[]>();
  for (const [parentId, children] of childMap.entries()) {
    canvasChildrenMap.set(
      parentId,
      children.map((cn) => ({
        ...cn,
        x: 0,
        y: 0,
        radius: 14,
        color: getMasteryColor(cn.mastery_level),
        glowColor: getMasteryGlow(cn.mastery_level),
      })),
    );
  }

  return { galaxies: canvasGalaxies, childrenMap: canvasChildrenMap, allNodesMap, edges: edgesCopy };
}

/** Force-directed layout algorithm */
function forceDirectedLayout(
  galaxyNodes: GraphNode[],
  edges: GraphEdge[],
  childMap: Map<string, GraphNode[]>,
): CanvasNode[] {
  if (galaxyNodes.length === 0) return [];

  // Initialize positions randomly but grouped by chapter
  const chapterGroups: Record<string, GraphNode[]> = {};
  for (const g of galaxyNodes) {
    const ch = g.chapter || '其他';
    if (!chapterGroups[ch]) chapterGroups[ch] = [];
    chapterGroups[ch].push(g);
  }

  const chapters = Object.keys(chapterGroups);
  const chapterCols = Math.ceil(Math.sqrt(chapters.length));
  const chapterSpacing = 1200;

  // Initialize with chapter-based positions
  const positions = new Map<string, { x: number; y: number }>();
  chapters.forEach((chapter, ci) => {
    const col = ci % chapterCols;
    const row = Math.floor(ci / chapterCols);
    const chapterX = col * chapterSpacing;
    const chapterY = row * chapterSpacing;

    const points = chapterGroups[chapter];
    points.forEach((p, pi) => {
      // Add some randomnesss within chapter area
      const angle = (2 * Math.PI * pi) / points.length;
      const radius = 80 + Math.random() * 120;
      positions.set(p.id, {
        x: chapterX + Math.cos(angle) * radius,
        y: chapterY + Math.sin(angle) * radius,
      });
    });
  });

  // Build adjacency map from edges
  const adjacency = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (!adjacency.has(edge.source)) adjacency.set(edge.source, new Set());
    if (!adjacency.has(edge.target)) adjacency.set(edge.target, new Set());
    adjacency.get(edge.source)!.add(edge.target);
    adjacency.get(edge.target)!.add(edge.source);
  }

  // Force-directed simulation parameters
  const iterations = 400; // 进一步增加迭代次数
  const k = 180;
  const c_rep = 8000; // 大幅增加斥力系数
  const c_spring = 0.12; // 降低弹簧系数
  const c_chapter = 0.05; // 降低章节内聚力
  const c_hierarchy = 1.0; // 增强层级引力
  const damping = 0.85; // 增加阻尼以稳定收敛

  // 跨年级节点额外斥力系数
  const crossGradeRepulsion = 1.5;

  // Velocities
  const velocities = new Map<string, { vx: number; vy: number }>();
  galaxyNodes.forEach(n => velocities.set(n.id, { vx: 0, vy: 0 }));

  // Chapter centers
  const chapterCenters = new Map<string, { x: number; y: number }>();
  chapters.forEach((chapter, ci) => {
    const col = ci % chapterCols;
    const row = Math.floor(ci / chapterCols);
    chapterCenters.set(chapter, {
      x: col * chapterSpacing,
      y: row * chapterSpacing,
    });
  });

  // Simulation loop
  for (let iter = 0; iter < iterations; iter++) {
    const forces = new Map<string, { fx: number; fy: number }>();
    galaxyNodes.forEach(n => forces.set(n.id, { fx: 0, fy: 0 }));

    // 1. Repulsive forces - 基于节点半径的动态防重叠
    for (let i = 0; i < galaxyNodes.length; i++) {
      for (let j = i + 1; j < galaxyNodes.length; j++) {
        const n1 = galaxyNodes[i];
        const n2 = galaxyNodes[j];
        const pos1 = positions.get(n1.id)!;
        const pos2 = positions.get(n2.id)!;

        const dx = pos1.x - pos2.x;
        const dy = pos1.y - pos2.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;

        // 动态最小距离：基于两个节点的半径之和 + 边距
        const r1 = 25 + n1.difficulty * 4 + (childMap.get(n1.id)?.length || 0) * 3;
        const r2 = 25 + n2.difficulty * 4 + (childMap.get(n2.id)?.length || 0) * 3;
        const minDist = (r1 + r2) * 1.5 + 40; // 增加边距到1.5倍半径+40px

        // 如果距离太近，增加额外斥力
        const overlap = Math.max(0, minDist - dist);
        const repulsionMultiplier = overlap > 0 ? 3.0 : 1.0;

        // 跨年级节点增加额外斥力
        const isCrossGrade = n1.grade !== n2.grade;
        const gradeMultiplier = isCrossGrade ? crossGradeRepulsion : 1.0;

        // 斥力与距离平方成反比，但保证最小距离
        const effectiveDist = Math.max(dist, minDist * 0.5);
        const force = (c_rep * repulsionMultiplier * gradeMultiplier) / (effectiveDist * effectiveDist);
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;

        const f1 = forces.get(n1.id)!;
        const f2 = forces.get(n2.id)!;
        f1.fx += fx;
        f1.fy += fy;
        f2.fx -= fx;
        f2.fy -= fy;
      }
    }

    // 2. Attractive forces - 根据关系类型设置不同理想距离
    for (const edge of edges) {
      const pos1 = positions.get(edge.source)!;
      const pos2 = positions.get(edge.target)!;
      if (!pos1 || !pos2) continue;

      const dx = pos2.x - pos1.x;
      const dy = pos2.y - pos1.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;

      // 根据关系类型设置理想距离
      let idealDistance = 200; // 默认距离
      if (edge.relation_type === 'parent_child') {
        idealDistance = 90; // 父子关系：紧密
      } else if (edge.relation_type === 'prerequisite') {
        idealDistance = 160; // 前置关系：较近
      } else if (edge.relation_type === 'extension') {
        idealDistance = 240; // 扩展关系：稍远
      } else if (edge.relation_type === 'parallel') {
        idealDistance = 280; // 平行关系：更远
      }

      // 弹簧力：距离越远离理想距离，力越大
      const displacement = dist - idealDistance;
      const force = c_spring * displacement;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;

      const f1 = forces.get(edge.source)!;
      const f2 = forces.get(edge.target)!;
      if (f1) {
        f1.fx += fx;
        f1.fy += fy;
      }
      if (f2) {
        f2.fx -= fx;
        f2.fy -= fy;
      }
    }

    // 3. Chapter cohesion
    for (const n of galaxyNodes) {
      const chapter = n.chapter || '其他';
      const center = chapterCenters.get(chapter);
      if (!center) continue;

      const pos = positions.get(n.id)!;
      const dx = center.x - pos.x;
      const dy = center.y - pos.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;

      //章节内聚力
      const force = c_chapter * dist;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;

      const f = forces.get(n.id)!;
      f.fx += fx;
      f.fy += fy;
    }

    // 4. Hierarchy cohesion - 父子层级引力，确保子节点围绕父节点较近
    for (const [parentId, children] of childMap.entries()) {
      const parentNode = galaxyNodes.find(n => n.id === parentId);
      if (!parentNode) continue;

      const parentPos = positions.get(parentId);
      if (!parentPos) continue;

      const parentRadius = 25 + parentNode.difficulty * 4 + children.length * 3;

      for (const child of children) {
        const childPos = positions.get(child.id);
        if (!childPos) continue;

        const dx = parentPos.x - childPos.x;
        const dy = parentPos.y - childPos.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;

        // 理想距离：父节点半径 + 间距 + 子节点数量调整
        const idealDist = parentRadius + 60 + Math.sqrt(children.length) * 10;

        // 层级引力：距离越远离理想距离，引力越强
        const displacement = dist - idealDist;
        const force = c_hierarchy * displacement;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;

        const childForce = forces.get(child.id)!;
        childForce.fx += fx;
        childForce.fy += fy;

        // 父节点也受到反向力（保持相对位置）
        const parentForce = forces.get(parentId)!;
        parentForce.fx -= fx * 0.4;
        parentForce.fy -= fy * 0.4;
      }
    }

    // 4. Update velocities and positions
    const cooling = 1 - iter / iterations;
    for (const n of galaxyNodes) {
      const force = forces.get(n.id)!;
      const vel = velocities.get(n.id)!;
      const pos = positions.get(n.id)!;

      // Update velocity with damping
      vel.vx = (vel.vx + force.fx) * damping;
      vel.vy = (vel.vy + force.fy) * damping;

      // Update position
      pos.x += vel.vx * cooling;
      pos.y += vel.vy * cooling;
    }
  }

  // Convert to CanvasNode
  return galaxyNodes.map(n => {
    const pos = positions.get(n.id)!;
    const childCount = childMap.get(n.id)?.length || 0;
    const radius = 25 + n.difficulty * 4 + childCount * 3;
    const color = getMasteryColor(n.mastery_level);
    const glowColor = getMasteryGlow(n.mastery_level);
    return { ...n, x: pos.x, y: pos.y, radius, color, glowColor };
  });
}

// Position children in an orbital ring around a galaxy center with optimized spacing
function positionChildren(
  children: CanvasNode[],
  parentX: number,
  parentY: number,
  parentRadius: number,
): CanvasNode[] {
  if (children.length === 0) return [];

  // 根据子节点数量和大小动态计算轨道半径
  const totalChildRadius = children.reduce((sum, c) => sum + c.radius, 0);
  const avgChildRadius = totalChildRadius / children.length;
  // 轨道半径 = 父节点半径 + 基础间距 + 根据子节点数量调整
  const orbitRadius = parentRadius + 50 + Math.sqrt(children.length) * 15 + avgChildRadius * 0.5;

  // 根据子节点的重要性（掌握度）排序，重要的放前面（顶部开始）
  const sortedChildren = [...children].sort((a, b) =>
    (b.mastery_level || 0) - (a.mastery_level || 0)
  );

  return sortedChildren.map((cn, i) => {
    // 均匀分布，从顶部开始 (-PI/2)
    const angle = (2 * Math.PI * i) / children.length - Math.PI / 2;

    // 根据子节点大小微调半径，大节点稍远以避免重叠
    const radiusVariation = 1 + (cn.radius / parentRadius) * 0.1;

    return {
      ...cn,
      x: parentX + Math.cos(angle) * orbitRadius * radiusVariation,
      y: parentY + Math.sin(angle) * orbitRadius * radiusVariation,
    };
  });
}

// Get ancestor path from nodeId to root
function getAncestorPath(nodeId: string, allNodesMap: Map<string, GraphNode>): string[] {
  const path: string[] = [];
  const visited = new Set<string>();
  let current: string | null = nodeId;

  while (current && !visited.has(current)) {
    visited.add(current);
    path.unshift(current);
    const node = allNodesMap.get(current);
    current = node?.parent_id ? String(node.parent_id) : null;
  }

  return path;
}

// Compute world position of any node
function computeNodeWorldPosition(
  nodeId: string,
  layout: ReturnType<typeof buildLayout>,
): { x: number; y: number; radius: number } | null {
  const { galaxies, childrenMap, allNodesMap } = layout;

  //
  const galaxy = galaxies.find((g) => g.id === nodeId);
  if (galaxy) return { x: galaxy.x, y: galaxy.y, radius: galaxy.radius };

  //
  const path = getAncestorPath(nodeId, allNodesMap);
  if (path.length === 0) return null;

  const rootId = path[0];
  const rootGalaxy = galaxies.find((g) => g.id === rootId);
  if (!rootGalaxy) return null;

  //
  let currentX = rootGalaxy.x;
  let currentY = rootGalaxy.y;
  let currentRadius = rootGalaxy.radius;

  for (let i = 1; i < path.length; i++) {
    const parentId = path[i - 1];
    const childId = path[i];
    const children = childrenMap.get(parentId);
    if (!children) return null;

    const positioned = positionChildren(children, currentX, currentY, currentRadius);
    const found = positioned.find((c) => c.id === childId);
    if (!found) return null;

    currentX = found.x;
    currentY = found.y;
    currentRadius = found.radius;
  }

  return { x: currentX, y: currentY, radius: currentRadius };
}

// Get the drill center node ID
function getDrillCenter(
  nodeId: string,
  layout: ReturnType<typeof buildLayout>,
): string | null {
  const { childrenMap, allNodesMap } = layout;

  // If this node has children, it's the drill center
  if (childrenMap.has(nodeId)) return nodeId;

  // If node has a parent, return the parent as drill center
  const node = allNodesMap.get(nodeId);
  if (node?.parent_id) return String(node.parent_id);

  //
  //
  return nodeId;
}

// --- star background ---

function generateStars(count: number, w: number, h: number) {
  const stars = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: Math.random() * w * 4 - w * 2,
      y: Math.random() * h * 4 - h * 2,
      r: Math.random() * 1.5 + 0.5,
      a: Math.random() * 0.5 + 0.3,
    });
  }
  return stars;
}

// —— component

export default function UniverseCanvas({
  graphNodes,
  graphEdges,
  focusedNodeId,
  onFocusChange,
  onNodeRightClick,
  onConnectNodes,
  onCanvasRightClick,
  currentSubject,
  currentGrade,
  onResetLayout,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Camera
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const cameraTargetRef = useRef({ x: 0, y: 0, zoom: 1 });
  const defaultTargetCameraRef = useRef({ x: 0, y: 0, zoom: 1 });

  // Layout data
  const layoutRef = useRef<ReturnType<typeof buildLayout>>({
    galaxies: [],
    childrenMap: new Map(),
    allNodesMap: new Map(),
    edges: [],
  });

  // Interaction state
  const dragRef = useRef<DragState>(null);
  const hoveredNodeRef = useRef<string | null>(null);
  const starsRef = useRef<Array<{ x: number; y: number; r: number; a: number }>>([]);
  const animationRef = useRef<number>(0);
  const sizeRef = useRef({ w: 800, h:600 });
  const pulsePhaseRef = useRef(0);

  // Multi-selection state
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
  const customPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const [layoutVersion, setLayoutVersion] = useState(0);

  // --- Position persistence helpers ---

  const getStorageKey = useCallback(() => {
    if (!currentSubject || !currentGrade) return 'knowledge-layout-default';
    return `knowledge-layout-${currentSubject}-${currentGrade}`;
  }, [currentSubject, currentGrade]);

  const saveCustomPositions = useCallback(() => {
    const key = getStorageKey();
    try {
      const data = {
        positions: Object.fromEntries(customPositionsRef.current),
        timestamp: Date.now(),
        layoutVersion: LAYOUT_VERSION, // Save layout version
      };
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
        // Only load if layout version matches
        if (data.layoutVersion === LAYOUT_VERSION) {
          customPositionsRef.current = new Map(Object.entries(data.positions));
        } else {
          // Layout algorithm changed, clear old positions
          customPositionsRef.current.clear();
          localStorage.removeItem(key);
          console.log('Layout algorithm updated, cleared old positions');
        }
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

  // --- Build layout when data changes ---

  useEffect(() => {
    const layout = buildLayout(graphNodes, graphEdges, customPositionsRef.current, LAYOUT_VERSION);
    layoutRef.current = layout;

    // Auto-fit camera to show all galaxies
    const nodes = layout.galaxies;
    if (nodes.length > 0) {
      const minX = Math.min(...nodes.map(n => n.x));
      const maxX = Math.max(...nodes.map(n => n.x));
      const minY = Math.min(...nodes.map(n => n.y));
      const maxY = Math.max(...nodes.map(n => n.y));
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const rangeX = maxX - minX + 400;
      const rangeY = maxY - minY + 400;
      const fitZoom = Math.min(sizeRef.current.w / rangeX, sizeRef.current.h / rangeY, 1.2);
      const zoom = Math.max(0.3, Math.min(fitZoom, 2));

      cameraRef.current = { x: cx, y: cy, zoom };
      cameraTargetRef.current = { x: cx, y:cy, zoom };
      defaultTargetCameraRef.current = { x: cx, y: cy, zoom };
    }
  }, [graphNodes, graphEdges, layoutVersion]);

  // Generate stars
  useEffect(() => {
    starsRef.current = generateStars(600, sizeRef.current.w, sizeRef.current.h);
  }, []);

  // --- World <-> Screen transforms ----

  const worldToScreen = useCallback((wx: number, wy: number) => {
    const cam = cameraRef.current;
    const s = sizeRef.current;
    return {
      x: (wx - cam.x) * cam.zoom + s.w / 2,
      y: (wy - cam.y) * cam.zoom + s.h / 2,
    };
  }, []);

  const screenToWorld = useCallback((sx: number, sy: number) => {
    const cam = cameraRef.current;
    const s = sizeRef.current;
    return {
      x: (sx - s.w / 2) / cam.zoom + cam.x,
      y: (sy - s.h / 2) / cam.zoom + cam.y,
    };
  }, []);

  // --- Compute focus-related sets ---

  const computeFocusInfo = useCallback(() => {
    const layout = layoutRef.current;
    const fid = focusedNodeId;
    if (!fid) return null;

    const { allNodesMap, childrenMap, edges } = layout;

    // Determine the drill center
    const drillCenterId = getDrillCenter(fid, layout);
    if (!drillCenterId) return null;

    // Determine if the focusd node itself is the drill center or a leaf child
    const highlightLeafId = drillCenterId === fid ? null : fid;

    // Get ancestor path for breadcrumb
    const ancestorPath = getAncestorPath(drillCenterId, allNodesMap);

    // Collect connected node IDs
    const connectedIds = new Set<string>();
    const focusEdges: GraphEdge[] = [];

    // Include the drill center + all its children
    const focusFamilyIds = new Set<string>([drillCenterId]);
    const drillChildren = childrenMap.get(drillCenterId) || [];
    for (const c of drillChildren) focusFamilyIds.add(c.id);

    for (const edge of edges) {
      if (focusFamilyIds.has(edge.source) || focusFamilyIds.has(edge.target)) {
        focusEdges.push(edge);
        connectedIds.add(edge.source);
        connectedIds.add(edge.target);
      }
    }
    // Remove self from connected
    for (const id of focusFamilyIds) connectedIds.delete(id);

    return {
      drillCenterId,
      highlightLeafId,
      ancestorPath,
      connectedIds,
      focusEdges,
      focusFamilyIds,
    };
  }, [focusedNodeId]);

  // --- Hit test ---

  const hitTestNode = useCallback(
    (sx: number, sy: number): CanvasNode | null => {
      const world = screenToWorld(sx, sy);
      const layout = layoutRef.current;
      const fid = focusedNodeId;

      // If in focus mode, test expanded children of the drill center first
      if (fid) {
        const focusInfo = computeFocusInfo();
        if (focusInfo) {
          const drillCenterPos = computeNodeWorldPosition(focusInfo.drillCenterId, layout);
          if (drillCenterPos) {
            const children = layout.childrenMap.get(focusInfo.drillCenterId) || [];
            const positioned = positionChildren(
              children, 
              drillCenterPos.x, 
              drillCenterPos.y, 
              drillCenterPos.radius
            );
            for (let i = positioned.length - 1; i >= 0; i--) {
              const n = positioned[i];
              const dist = Math.sqrt((world.x - n.x) ** 2 + (world.y - n.y) ** 2);
              if (dist <= n.radius + 8) return n;
            }
          }

          // Test connected nodes
          for (const connId of focusInfo.connectedIds) {
            const g = layout.galaxies.find((gg) => gg.id === connId);
            if (g) {
              const dist = Math.sqrt((world.x - g.x) ** 2 + (world.y - g.y) ** 2);
              if (dist <= g.radius + 8) return g;
            }
          }
        }
      }

      // Test all galaxies
      for (let i = layout.galaxies.length - 1; i >= 0; i--) {
        const n = layout.galaxies[i];
        const dist = Math.sqrt((world.x - n.x) ** 2 + (world.y - n.y) ** 2);
        if (dist <= n.radius + 8) return n;
      }

      return null;
    },
    [screenToWorld, focusedNodeId, computeFocusInfo]
  );

  // --- Selection helpers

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

  // --- Drawing helpers ---

  const isExternalNode = useCallback(
    (node: CanvasNode): boolean => {
      //
      if (currentSubject && node.subject !== currentSubject) return true;
      if (currentGrade !== undefined && node.grade !== currentGrade) return true;
      return false;
    },
    [currentSubject, currentGrade]
  );

  const drawNode = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      node: CanvasNode,
      opacity: number,
      isSelected: boolean,
      isConnected: boolean,
      showLabel: boolean,
      pulsePhase?: number,
    ) => {
      const screen = worldToScreen(node.x, node.y);
      const cam = cameraRef.current;
      const { w, h } = sizeRef.current;

      // Determine node type based on filter criteria
      const nodeType = getNodeType(node, currentSubject, currentGrade);
      const nodeStyle = getNodeStyle(node, nodeType, isExternalNode(node));

      // Calculate indicator text for cross nodes
      let indicatorText = nodeStyle.indicatorText;
      if (nodeType === 'cross') {
        const isCrossSubject = currentSubject !== undefined && node.subject !== currentSubject;
        indicatorText = isCrossSubject ? '跨' : '异';
      }

      // Apply node-specific styling
      const finalRadius = nodeStyle.radius;
      const finalR = finalRadius * cam.zoom;

      //
      if (screen.x - finalR * 3 < -50 || screen.x + finalR * 3 > w + 50) return;
      if (screen.y - finalR * 3 < -50 || screen.y + finalR * 3 > h + 50) return;

      ctx.save();
      ctx.globalAlpha = opacity;

      // Glow effect
      const glowRadius = finalR * (isSelected ? 3.5 : isConnected ? 2.8 : 2.2);
      const glow = ctx.createRadialGradient(
        screen.x, screen.y, finalR * 0.3,
        screen.x, screen.y, glowRadius,
      );
      glow.addColorStop(0, node.glowColor);
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Body with gradient
      const bodyGradient = ctx.createRadialGradient(
        screen.x - finalR * 0.2, screen.y - finalR * 0.2, finalR * 0.1,
        screen.x, screen.y, finalR,
      );
      bodyGradient.addColorStop(0, lightenColor(node.color, 40));
      bodyGradient.addColorStop(1, node.color);
      ctx.fillStyle = bodyGradient;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, finalR, 0, Math.PI * 2);
      ctx.fill();

      // Border style based on node type
      if (nodeStyle.borderStyle !== 'solid' || isSelected) {
        ctx.strokeStyle = isSelected ? COLORS.selected : '#fff';
        ctx.lineWidth = nodeStyle.borderWidth;
        if (nodeStyle.borderStyle === 'dashed') {
          ctx.setLineDash([6, 4]);
        } else if (nodeStyle.borderStyle === 'dotted') {
          ctx.setLineDash([2, 3]);
        } else {
          ctx.setLineDash([]);
        }
        ctx.globalAlpha = nodeStyle.opacity;
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, finalR + 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Selection ring
      if (isSelected) {
        ctx.strokeStyle = COLORS.selected;
        ctx.lineWidth = 3;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, finalR + 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      //
      if (pulsePhase !== undefined) {
        const pulseR = finalR + 10 + Math.sin(pulsePhase) * 4;
        ctx.globalAlpha = opacity * (0.4 + Math.sin(pulsePhase) * 0.2);
        ctx.strokeStyle = COLORS.selected;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, pulseR, 0, Math.PI * 2);
        ctx.stroke();
      }

      //
      if (isConnected && !isSelected && pulsePhase !== undefined) {
        const pulseAlpha = 0.5 + Math.sin(pulsePhase) * 0.3;
        ctx.globalAlpha = opacity * pulseAlpha;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, finalR + 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      //
      if (node.id === hoveredNodeRef.current && !isSelected) {
        ctx.globalAlpha = opacity;
        ctx.strokeStyle = COLORS.hover;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, finalR + 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      //
      const isExternal = isExternalNode(node);
      if (isExternal && !isSelected) {
        ctx.globalAlpha = opacity * 0.8;
        ctx.strokeStyle = '#ffa500';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, finalR + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      //
      if (showLabel) {
        ctx.globalAlpha = opacity;
        const fontSize = node.parent_id
          ? Math.max(10, 11* cam.zoom)
          : Math.max(11, 13 * cam.zoom);
        ctx.fillStyle = '#e0e0ff';
        ctx.font = `${fontSize}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const label = node.label.length > 14 ? node.label.slice(0, 14) + '...' : node.label;
        ctx.fillText(label, screen.x, screen.y + finalR + 7);

        let yOffset = screen.y + finalR + 7;

        //
        if (!node.parent_id) {
          ctx.fillStyle = '#99a';
          ctx.font = `${Math.max(9, 10 * cam.zoom)}px sans-serif`;
          ctx.fillText(`${node.mastery_level}%`, screen.x, yOffset);
          yOffset += Math.max(9, 10 * cam.zoom) + 3;
        }

        //
        if (isExternal) {
          ctx.fillStyle = '#ffa500';
          ctx.font = `${Math.max(8, 9 * cam.zoom)}px sans-serif`;
          const subjectMap: Record<string, string> = {
            math: '数学',
            chinese: '语文',
            english: '英语',
            physics: '物理',
            chemistry: '化学',
            biology: '生物',
            history: '历史',
            geography: '地理',
            politics: '政治',
          };
          const gradeLabels = ['小一', '小二', '小三', '小四', '小五', '小六', '初一', '初二', '初三', '高一', '高二', '高三'];
          const subjectLabel = subjectMap[node.subject] || node.subject;
          const gradeLabel = gradeLabels[node.grade] || `${node.grade}年级`;
          ctx.fillText(`${subjectLabel} ${gradeLabel}`, screen.x, yOffset);
        }
      }

      // Draw node type indicator for cross-grade/subject nodes
      if (nodeStyle.showIndicator) {
        const indicatorScreen = worldToScreen(
          node.x + finalRadius * 0.7,
          node.y - finalRadius * 0.7,
        );
        const indicatorR = Math.max(8, 10 * cam.zoom);
        ctx.globalAlpha = nodeStyle.opacity;
        ctx.fillStyle = '#ef4444'; // Red for cross indicator
        ctx.beginPath();
        ctx.arc(indicatorScreen.x, indicatorScreen.y, indicatorR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${indicatorR * 0.8}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(indicatorText, indicatorScreen.x, indicatorScreen.y);
      }

      // Child count badge for parent nodes
      if (nodeType === 'parent' && node.children_count > 0 && !isSelected) {
        const badgeScreen = worldToScreen(
          node.x + finalRadius * 0.55,
          node.y - finalRadius * 0.55,
        );
        const badgeR = Math.max(7, 9 * cam.zoom);
        ctx.globalAlpha = nodeStyle.opacity;
        ctx.fillStyle = '#6366f1';
        ctx.beginPath();
        ctx.arc(badgeScreen.x, badgeScreen.y, badgeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${badgeR}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(node.children_count), badgeScreen.x, badgeScreen.y);
      }

      ctx.restore();
    },
    [worldToScreen, isExternalNode, currentSubject, currentGrade]
  );

  const drawEdge = useCallback((
    ctx: CanvasRenderingContext2D,
    from: { x: number; y: number; radius: number },
    to: { x: number; y: number; radius: number },
    edge: GraphEdge,
    opacity: number,
    showLabel: boolean,
  ) => {
    const cam = cameraRef.current;
    const fromScreen = worldToScreen(from.x, from.y);
    const toScreen = worldToScreen(to.x, to.y);

    const color = getRelationColor(edge.relation_type);

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.strokeStyle = color;
    ctx.lineWidth = showLabel ? 2 : 1.2;
    ctx.setLineDash([6, 4]);

    ctx.beginPath();
    ctx.moveTo(fromScreen.x, fromScreen.y);
    ctx.lineTo(toScreen.x, toScreen.y);
    ctx.stroke();

    // Arrow head
    const angle = Math.atan2(toScreen.y - fromScreen.y, toScreen.x - fromScreen.x);
    const arrowLen = showLabel ? 10 : 7;
    const endX = toScreen.x - Math.cos(angle) * (to.radius * cam.zoom + 4);
    const endY = toScreen.y - Math.sin(angle) * (to.radius * cam.zoom + 4);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(endX, endY);
    ctx.lineTo(endX - arrowLen * Math.cos(angle - 0.3), endY - arrowLen * Math.sin(angle - 0.3));
    ctx.moveTo(endX, endY);
    ctx.lineTo(endX - arrowLen * Math.cos(angle + 0.3), endY - arrowLen * Math.sin(angle + 0.3));
    ctx.stroke();

    //
    if (showLabel) {
      const midX = (fromScreen.x + toScreen.x) / 2;
      const midY = (fromScreen.y + toScreen.y) / 2;
      const typeLabel = RELATION_LABELS[edge.relation_type] || edge.relation_type;
      const text = edge.description
        ? `${typeLabel}: ${edge.description.length > 15 ? edge.description.slice(0, 15) + '...' : edge.description}`
        : typeLabel;

      //
      ctx.font = `${Math.max(10, 11 * cam.zoom)}px sans-serif`;
      const metrics = ctx.measureText(text);
      const pw = metrics.width + 12;
      const ph = 18;
      ctx.globalAlpha = opacity * 0.85;
      ctx.fillStyle = '#0a0e27';
      ctx.beginPath();
      ctx.roundRect(midX - pw / 2, midY - ph / 2, pw, ph, 4);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.stroke();

      ctx.globalAlpha = opacity;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, midX, midY);
    }

    ctx.restore();
  },
  [worldToScreen]
);

  // --- Main render loop

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { w, h } = sizeRef.current;
    const cam = cameraRef.current;
    const target = cameraTargetRef.current;
    const layout = layoutRef.current;
    pulsePhaseRef.current += 0.03;
    const t = pulsePhaseRef.current;

    // 
    cam.x = lerp(cam.x, target.x, TRANSITION_SPEED);
    cam.y = lerp(cam.y, target.y, TRANSITION_SPEED);
    cam.zoom = lerp(cam.zoom, target.zoom, TRANSITION_SPEED);

    //
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, w, h);

    //
    const parallax = 0.3;
    ctx.save();
    for (const star of starsRef.current) {
      const sx = star.x - cam.x * parallax;
      const sy = star.y - cam.y * parallax;
      const wrappedX = ((sx % w) + w) % w;
      const wrappedY = ((sy % h) + h) % h;
      ctx.globalAlpha = star.a * 0.6;
      ctx.fillStyle = COLORS.stars;
      ctx.beginPath();
      ctx.arc(wrappedX, wrappedY, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 
    const focusInfo = computeFocusInfo();
    const inFocusMode = !!focusInfo;

    //
    const galaxyMap = new Map(layout.galaxies.map(g => [g.id, g]));

    //
    const allNodeMap = new Map<string, CanvasNode>();
    for (const g of layout.galaxies) allNodeMap.set(g.id, g);

    //
    let expandedChildren: CanvasNode[] = [];
    let drillCenterPos: { x: number; y: number; radius: number } | null = null;

    if (focusInfo) {
      const focusDrillCenterPos = computeNodeWorldPosition(focusInfo.drillCenterId, layout);
      if (focusDrillCenterPos) {
        drillCenterPos = focusDrillCenterPos;
        const rawChildren = layout.childrenMap.get(focusInfo.drillCenterId) || [];
        expandedChildren = positionChildren(
          rawChildren,
          focusDrillCenterPos.x,
          focusDrillCenterPos.y,
          focusDrillCenterPos.radius
        );
        for (const c of expandedChildren) allNodeMap.set(c.id, c);
      }
    }

    //
    if (!inFocusMode) {
      for (const edge of layout.edges) {
        const from = galaxyMap.get(edge.source);
        const to = galaxyMap.get(edge.target);
        if (from && to) {
          drawEdge(ctx, from, to, edge, 0.25, false);
        }
      }
    }

    //
    for (const galaxy of layout.galaxies) {
      const isSelected = selectedNodeIds.has(galaxy.id);
      
      if (inFocusMode) {
        const isFocusFamily = focusInfo.focusFamilyIds.has(galaxy.id);
        const isConnected = focusInfo.connectedIds.has(galaxy.id);

        if (isFocusFamily) continue;
        if (isConnected) continue;

        //
        drawNode(ctx, galaxy, BG_OPACITY, isSelected, false, true);
      } else {
        //
        drawNode(ctx, galaxy, 1.0, isSelected, false, true);
      }
    }

    //
    if (inFocusMode && focusInfo) {
      //
      for (const edge of focusInfo.focusEdges) {
        const from = allNodeMap.get(edge.source);
        const to = allNodeMap.get(edge.target);
        if (from && to) {
          drawEdge(ctx, from, to, edge, 0.9, true);
        }
      }

      //
      for (const connId of focusInfo.connectedIds) {
        const galaxy = galaxyMap.get(connId);
        if (galaxy) {
          drawNode(ctx, galaxy, CONNECTED_OPACITY, false, true, true, t);
        }
      }

      // --- Pass 4: Drill center + children ---
      if (drillCenterPos) {
        //
        const drillCenterNode = allNodeMap.get(focusInfo.drillCenterId);
        if (drillCenterNode) {
          const isDrillCenterHighlighted = !focusInfo.highlightLeafId;
          drawNode(ctx, drillCenterNode, 1.0, isDrillCenterHighlighted, false, true, t);
        }

        //
        for (const child of expandedChildren) {
          const isHighlighted = child.id === focusInfo.highlightLeafId;
          const opacity = isHighlighted ? 1.0 : 0.9;
          drawNode(ctx, child, opacity, isHighlighted, false, true, isHighlighted ? t : undefined);
        }

        // Draw orbital ring
        const screen = worldToScreen(drillCenterPos.x, drillCenterPos.y);
        if (expandedChildren.length > 0) {
          const orbitR = (drillCenterPos.radius + 50 + expandedChildren.length * 4) * cam.zoom;
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 8]);
          ctx.beginPath();
          ctx.arc(screen.x, screen.y, orbitR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    // --- Drag-connect line ---
    const drag = dragRef.current;
    if (drag && drag.type === 'connect') {
      ctx.save();
      ctx.strokeStyle = COLORS.connectLine;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 4]);
      ctx.globalAlpha = 0.8;
      const fromNode = allNodeMap.get(drag.fromNodeId || '');
      if (fromNode) {
        const fromScreen = worldToScreen(fromNode.x, fromNode.y);
        ctx.beginPath();
        ctx.moveTo(fromScreen.x, fromScreen.y);
        ctx.lineTo(drag.currentX, drag.currentY);
        ctx.stroke();
      }
      ctx.restore();
    }

    // --- HUD: mode indicator ---
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const modeText = inFocusMode ? `聚焦模式 (${Math.round(cam.zoom * 100)}%)` : '概览模式 | 点击星球聚焦';
    ctx.fillText(modeText, 12, h - 12);
  }, [graphNodes, graphEdges, focusedNodeId, worldToScreen, computeFocusInfo, drawNode, drawEdge, selectedNodeIds]);

  // --- Animation loop ---

  useEffect(() => {
    let running = true;
    const loop = () => {
      if (!running) return;
      render();
      animationRef.current = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      running = false;
      cancelAnimationFrame(animationRef.current);
    };
  }, [render]);

  // --- Focus camera targeting ---

  useEffect(() => {
    const layout = layoutRef.current;
    if (!focusedNodeId) {
      //
      const def = defaultTargetCameraRef.current;
      cameraTargetRef.current = { x: def.x, y: def.y, zoom: def.zoom };
      return;
    }

    //
    const pos = computeNodeWorldPosition(focusedNodeId, layout);
    if (pos) {
      //
      const drillCenterId = getDrillCenter(focusedNodeId, layout);
      const ancestorPath = drillCenterId ? getAncestorPath(drillCenterId, layout.allNodesMap) : [];
      const depth = ancestorPath.length;
      const zoomLevel = Math.max(cameraRef.current.zoom, 0.7 + depth * 0.05);

      cameraTargetRef.current = {
        x: pos.x,
        y: pos.y,
        zoom: Math.min(zoomLevel, 1.5),
      };
    }
  }, [focusedNodeId]);

  // --- Resize observer ---

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        sizeRef.current = { w: width, h: height };
        const canvas = canvasRef.current;
        if (canvas) {
          canvas.width = width;
          canvas.height = height;
        }
        starsRef.current = generateStars(600, width, height);
      }
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // --- Mouse events ---

  const getCanvasPos = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getCanvasPos(e);
    const hitNode = hitTestNode(pos.x, pos.y);

    //
    if (e.button === 2) {
      e.preventDefault();
      if (hitNode) {
        onNodeRightClick?.(hitNode.id, e.clientX, e.clientY);
      } else {
        onCanvasRightClick?.(e.clientX, e.clientY);
      }
      return;
    }

    //
    if (e.button === 0) {
      //
      if (hitNode && e.shiftKey) {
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

      //
      if (hitNode && e.ctrlKey) {
        toggleNodeSelection(hitNode.id);
        //
        //
        const willBeSelected = !selectedNodeIds.has(hitNode.id);

        if (willBeSelected) {
          //
          const initialPositions = new Map<string, { x: number; y: number }>();
          const layout = layoutRef.current;

          //
          const nodesToDrag = new Set([...selectedNodeIds, hitNode.id]);

          for (const nodeId of nodesToDrag) {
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
            draggedNodeIds: nodesToDrag,
            initialPositions,
          };
          return;
        } else {
          //
          return;
        }
      }
      
      //Click on selected node -> drag nodes
      if (hitNode && selectedNodeIds.has(hitNode.id)) {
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
          draggedNodeIds: selectedNodeIds,
          initialPositions,
        };
        return;
      }

      // 
      dragRef.current = {
        type: 'pan',
        startX: pos.x,
        startY: pos.y,
        currentX: pos.x,
        currentY: pos.y,
      };
    }
  }, 
  [getCanvasPos, hitTestNode, onNodeRightClick, onCanvasRightClick, selectedNodeIds, toggleNodeSelection]
);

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
        //
        cameraTargetRef.current.x -= dx;
        cameraTargetRef.current.y -= dy;
      } else if (drag.type === 'drag-nodes') {
        //
        const worldStart = screenToWorld(drag.startX, drag.startY);
        const worldCurrent = screenToWorld(pos.x, pos.y);
        const dx = worldCurrent.x - worldStart.x;
        const dy = worldCurrent.y - worldStart.y;

        //
        const layout = layoutRef.current;
        if (drag.initialPositions) {
          for (const nodeId of drag.draggedNodeIds ?? []) {
            const initialPos = drag.initialPositions.get(nodeId);
            if (initialPos) {
              const node = layout.galaxies.find(g => g.id === nodeId);
              if (node) {
                node.x = initialPos.x + dx;
                node.y = initialPos.y + dy;
              }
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
  [getCanvasPos, hitTestNode, screenToWorld]
);

  const handleMouseUp = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getCanvasPos(e);
    const drag = dragRef.current;
    dragRef.current = null;

    //
    if (drag?.type === 'connect' && drag.fromNodeId) {
      const hitNode = hitTestNode(pos.x, pos.y);
      if (hitNode && hitNode.id !== drag.fromNodeId) {
        onConnectNodes?.(drag.fromNodeId, hitNode.id);
      }
      return;
    }

    //
    if (drag?.type === 'drag-nodes') {
      const layout = layoutRef.current;
      if (drag.draggedNodeIds) {
        for (const nodeId of drag.draggedNodeIds) {
          const node = layout.galaxies.find(g => g.id === nodeId);
          if (node) {
            customPositionsRef.current.set(nodeId, { x: node.x, y: node.y });
          }
        }
        saveCustomPositions();
      }
      return;
    }

    //
    if (drag?.type === 'pan') {
      const dist = Math.sqrt(
        (pos.x - drag.startX) ** 2 + (pos.y - drag.startY) ** 2,
      );
      if (dist < 5) {
        const hitNode = hitTestNode(pos.x, pos.y);
        //
        if (hitNode) {
          if (!e.ctrlKey) {
            setSelectedNodeIds(new Set());
          }
          onFocusChange(hitNode.id);
        } else {
          //
          setSelectedNodeIds(new Set());

          if (focusedNodeId) {
            //
            const layout = layoutRef.current;
            const drillCenterId = getDrillCenter(focusedNodeId, layout);
            if (drillCenterId) {
              const drillCenterNode = layout.allNodesMap.get(drillCenterId);
              if (drillCenterNode?.parent_id) {
                //
                onFocusChange(String(drillCenterNode.parent_id));
              } else {
                //
                onFocusChange(null);
              }
            } else {
              onFocusChange(null);
            }
          } else {
            //
            onFocusChange(null);
          }
        }
      }
    }
  }, 
  [getCanvasPos, hitTestNode, onConnectNodes, saveCustomPositions, onFocusChange]
);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const pos = getCanvasPos(e);
    const worldBefore = screenToWorld(pos.x, pos.y);

    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    const newZoom = Math.max(0.08, Math.min(3, cameraRef.current.zoom * factor));
    cameraRef.current.zoom = newZoom;
    cameraTargetRef.current.zoom = newZoom;

    const worldAfter = screenToWorld(pos.x, pos.y);
    cameraRef.current.x -= worldAfter.x - worldBefore.x;
    cameraRef.current.y -= worldAfter.y - worldBefore.y;
    cameraTargetRef.current.x = cameraRef.current.x;
    cameraTargetRef.current.y = cameraRef.current.y;
  },
  [getCanvasPos, screenToWorld]
);

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
  }, []);

  // --- breadcrumb computation ---

  const breadcrumbSegments = useCallback(() => {
    if (!focusedNodeId) return [];
    const layout = layoutRef.current;
    const drillCenterId = getDrillCenter(focusedNodeId, layout);
    if (!drillCenterId) return [];

    const path = getAncestorPath(drillCenterId, layout.allNodesMap);
    return path.map((nodeId) => {
      const node = layout.allNodesMap.get(nodeId);
      return { id: nodeId, label: node?.label || nodeId };
    });
  }, [focusedNodeId]);

  const segments = breadcrumbSegments();

  return (
    <div 
      ref={containerRef}
      style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}
    >
      <canvas
        ref={canvasRef}
        style={{ display: 'block', cursor: 'grab' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onWheel={handleWheel}
        onContextMenu={handleContextMenu}
      />

      {/* Breadcrumb overlay */}
      {segments.length > 0 && (
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            background: 'rgba(10, 14, 39, 0.85)',
            backdropFilter: 'blur(8px)',
            padding: '8px 14px',
            borderRadius: 8,
            border: '1px solid rgba(99, 102, 241, 0.3)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 14,
            color: '#e0e0ff',
            fontFamily: 'sans-serif',
            boxShadow: '0 2px 12px rgba(0, 0, 0, 0.3)',
          }}
        >
          <span
            style={{
              cursor: 'pointer',
              opacity: 0.7,
              transition: 'opacity 0.2s',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.opacity = '1'; }}
            onMouseLeave={(e) => { e.currentTarget.style.opacity = '0.7'; }}
            onClick={() => onFocusChange(null)}
          >
            概览
          </span>
          {segments.map((seg, i) => {
            const isLast = i === segments.length - 1;
            return (
              <span key={seg.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ opacity: 0.5 }}></span>
                <span
                  style={{
                    cursor: isLast ? 'default' : 'pointer',
                    opacity: isLast ? 1 : 0.7,
                    fontWeight: isLast ? 600 : 400,
                    transition: 'opacity 0.2s',
                  }}
                  onMouseEnter={(e) => !isLast && (e.currentTarget.style.opacity = '1')}
                  onMouseLeave={(e) => !isLast && (e.currentTarget.style.opacity = '0.7')}
                  onClick={() => !isLast && onFocusChange(seg.id)}
                >
                  {seg.label}
                </span>
              </span>
            );
          })}
        </div>
      )}

      {/* Reset Layout Button - Always show when onResetLayout is provided */}
      {onResetLayout && (
        <div style={{
          position: 'absolute',
          top: 12,
          right: 12,
          background: 'rgba(10, 14, 39, 0.85)',
          backdropFilter: 'blur(8px)',
          padding: '6px 12px',
          borderRadius: 8,
          border: '1px solid rgba(99, 102, 241, 0.3)',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 12,
          color: '#e0e0ff',
          fontFamily: 'sans-serif',
          boxShadow: '0 2px 12px rgba(0, 0, 0, 0.3)',
          cursor: 'pointer',
          opacity: 0.7,
          transition: 'opacity 0.2s, transform 0.2s',
        }}
          onMouseEnter={(e) => {
            e.currentTarget.style.opacity = '1';
            e.currentTarget.style.transform = 'scale(1.05)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.opacity = '0.7';
            e.currentTarget.style.transform = 'scale(1)';
          }}
          onClick={resetLayout}
          title="重置布局（清除自定义位置并重新计算）"
        >
          <span style={{ fontSize: 14 }}>⟲</span>
          <span>重置布局</span>
        </div>
      )}
    </div>
  );
}
