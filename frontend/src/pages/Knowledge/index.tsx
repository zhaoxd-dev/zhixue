import { useCallback, useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Select,
  Space,
  Typography,
  Empty,
  Spin,
  Button,
  Dropdown,
  message,
  Modal,
} from 'antd';
import {
  PlusOutlined,
  CameraOutlined,
  DownloadOutlined,
  DeleteOutlined,
  ApartmentOutlined,
  NodeIndexOutlined,
  MergeCellsOutlined,
  ExclamationCircleOutlined,
  DragOutlined,
  DisconnectOutlined,
  FilePdfOutlined,
} from '@ant-design/icons';
import { useChildStore } from '../../stores';
import { knowledgeService } from '../../services';
import { SUBJECTS, GRADE_LABELS } from '../../types';
import type {
  GraphNode as GNode,
  GraphEdge,
  KnowledgePoint,
  KnowledgeRelation,
} from '../../types';

import UniverseCanvas from './UniverseCanvas';
import PointDetailPanel from './PointDetailPanel';
import PointEditModal from './PointEditModal';
import RelationModal from './RelationModal';
import ImageRecognizeModal from './ImageRecognizeModal';

const { Title, Text } = Typography;

export default function KnowledgePage() {
  const { activeChild } = useChildStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // 默认使用孩子的配置：科目默认第一个关心科目或数学，年级默认孩子当前年级
  const defaultSubject = searchParams.get('subject') ||
    (activeChild?.subjects && activeChild.subjects.length > 0 ? activeChild.subjects[0] : 'math');
  const defaultGrade = searchParams.get('grade')
    ? Number(searchParams.get('grade'))
    : activeChild?.grade;

  const [subject, setSubject] = useState<string>(defaultSubject);
  const [grade, setGrade] = useState<number | undefined>(defaultGrade);
  const [loading, setLoading] = useState(false);
  const [graphNodes, setGraphNodes] = useState<GNode[]>([]);
  const [graphEdges, setGraphEdges] = useState<GraphEdge[]>([]);

  // All knowledge points (flat list for selectors)
  const [allPoints, setAllPoints] = useState<KnowledgePoint[]>([]);

  // Focus state: driven by canvas clicks or URL ?focus= param
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);

  // Read ?focus=<id> param on mount and set focus
  useEffect(() => {
    const focusParam = searchParams.get('focus');
    if (focusParam) {
      setFocusedNodeId(focusParam);
    }
  }, [searchParams]);

  // Modals
  const [pointEditOpen, setPointEditOpen] = useState(false);
  const [editingPoint, setEditingPoint] = useState<KnowledgePoint | null>(null);
  const [relationModalOpen, setRelationModalOpen] = useState(false);
  const [editingRelation, setEditingRelation] = useState<KnowledgeRelation | null>(null);
  const [connectFromId, setConnectFromId] = useState<number | undefined>();
  const [connectToId, setConnectToId] = useState<number | undefined>();
  const [imageRecognizeOpen, setImageRecognizeOpen] = useState(false);

  // Merge modal
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState<number | undefined>();
  const [mergeTargetId, setMergeTargetId] = useState<number | undefined>();
  const [merging, setMerging] = useState(false);

  // Move modal
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [movePointId, setMovePointId] = useState<number | undefined>();
  const [moveTargetId, setMoveTargetId] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);

  // Context menu
  const [contextMenu, setContextMenu] = useState<{
    nodeId?: string;
    x: number;
    y: number;
    visible: boolean;
  }>({ x: 0, y: 0, visible: false });

  // —— Data loading ——

  const loadGraph = useCallback(async () => {
    if (!activeChild) return;
    setLoading(true);
    try {
      const data = await knowledgeService.getGraph(activeChild.id, {
        subject: subject || undefined,
        grade: grade || undefined,
      });
      setGraphNodes(data.nodes);
      setGraphEdges(data.edges);
    } catch {
      setGraphNodes([]);
      setGraphEdges([]);
    } finally {
      setLoading(false);
    }
  }, [activeChild, subject, grade]);

  const loadAllPoints = useCallback(async () => {
    try {
      const points = await knowledgeService.listPoints({
        subject: subject || undefined,
        grade: grade || undefined,
      });
      setAllPoints(points);
    } catch {
      setAllPoints([]);
    }
  }, [subject, grade]);

  // Update grade when activeChild changes (if not already set)
  useEffect(() => {
    if (activeChild?.grade && grade === undefined) {
      setGrade(activeChild.grade);
    }
  }, [activeChild?.id, activeChild?.grade]);

  useEffect(() => {
    if (activeChild) {
      loadGraph();
      loadAllPoints();
    }
  }, [activeChild, subject, grade, loadGraph, loadAllPoints]);

  // —— Canvas callbacks ——

  const handleFocusChange = useCallback((nodeId: string | null) => {
    console.log('[KnowledgePage] handleFocusChange called with:', nodeId);
    setFocusedNodeId(nodeId);
  }, []);

  const handleResetLayout = useCallback(() => {
    message.success('布局已重置');
    // Force reload graph to trigger re-layout
    loadGraph();
  }, [loadGraph]);

  const handleNodeRightClick = useCallback(
    (nodeId: string, x: number, y: number) => {
      setContextMenu({ nodeId, x, y, visible: true });
    },
    []
  );

  const handleCanvasRightClick = useCallback((x: number, y: number) => {
    setContextMenu({ x, y, visible: true });
  }, []);

  const handleConnectNodes = useCallback(
    (fromId: string, toId: string) => {
      setConnectFromId(Number(fromId));
      setConnectToId(Number(toId));
      setEditingRelation(null);
      setRelationModalOpen(true);
    },
    []
  );

  // —— Action handlers ——

  // Helper: Get all descendant IDs of a knowledge point (for preventing circular parent references)
  const getDescendantIds = useCallback((pointId: number, points: KnowledgePoint[]): Set<number> => {
      const descendants = new Set<number>();
      const queue = [pointId];

      while (queue.length > 0) {
        const currentId = queue.shift()!;
        const children = points.filter((p) => p.parent_id === currentId);
        children.forEach((child) => {
          if (!descendants.has(child.id)) {
            descendants.add(child.id);
            queue.push(child.id);
          }
        });
      }

      return descendants;
    }, []);

  const handleCreatePoint = () => {
    setEditingPoint(null);
    setPointEditOpen(true);
  };

  const handleCreateChildPoint = (parentId: number) => {
    const parent = allPoints.find((p) => p.id === parentId);
    if (parent) {
      // Create a partial point with parent_id preset
      setEditingPoint({ parent_id: parentId } as KnowledgePoint);
      setPointEditOpen(true);
    }
  };

  const handleEditPoint = (pointId: number) => {
    const point = allPoints.find((p) => p.id === pointId);
    if (point) {
      setEditingPoint(point);
      setPointEditOpen(true);
    }
  };

  const handleDeletePoint = async (pointId: number) => {
    const point = allPoints.find((p) => p.id === pointId);
    Modal.confirm({
      title: '确认删除知识点',
      icon: <ExclamationCircleOutlined />,
      content: (
        <div>
          <p>确定要删除知识点「{point?.title}」吗？</p>
          <p style={{ color: '#ff4d4f', fontSize: 12 }}>
            此操作将同时删除该知识点的所有关联关系、掌握度记录等数据，且不可恢复。
          </p>
        </div>
      ),
      okText: '确认',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        try {
          await knowledgeService.deletePoint(pointId);
          message.success('知识点已删除');
          setFocusedNodeId(null);
          loadGraph();
          loadAllPoints();
        } catch (err: any) {
          message.error(err?.response?.data?.detail || '删除失败');
        }
      },
    });
  };

  const handleOpenMerge = (sourceId: number) => {
    setMergeSourceId(sourceId);
    setMergeTargetId(undefined);
    setMergeModalOpen(true);
  };

  const handleMergePoints = async () => {
    if (!mergeSourceId || !mergeTargetId) {
      message.warning('请选择目标知识点');
      return;
    }
    if (mergeSourceId === mergeTargetId) {
      message.warning('源知识点和目标知识点不能相同');
      return;
    }
    setMerging(true);
    try {
      const result = await knowledgeService.mergePoints(mergeSourceId, mergeTargetId);
      message.success(result.message);
      setMergeModalOpen(false);
      setFocusedNodeId(null);
      loadGraph();
      loadAllPoints();
    } catch (err: any) {
      message.error(err?.response?.data?.detail || '合并失败');
    } finally {
      setMerging(false);
    }
  };

  const handleOpenMove = (pointId: number) => {
    const point = allPoints.find((p) => p.id === pointId);
    if (!point) return;

    setMovePointId(pointId);
    setMoveTargetId(point.parent_id || null);
    setMoveModalOpen(true);
  };

  const handleMoveToIndependent = async (pointId: number) => {
    const point = allPoints.find((p) => p.id === pointId);
    if (!point) return;

    if (point.parent_id === null) {
      message.info('该知识点已经是顶层知识点');
      return;
    }

    Modal.confirm({
      title: '独立知识点',
      icon: <ExclamationCircleOutlined />,
      content: `确定要将「${point.title}」独立为顶层知识点吗？`,
      okText: '确定',
      cancelText: '取消',
      onOk: async () => {
        try {
          const result = await knowledgeService.movePoint(pointId, null);
          message.success(result.message);
          loadGraph();
          loadAllPoints();
        } catch (err: any) {
          message.error(err?.response?.data?.detail || '独立失败');
        }
      },
    });
  };

  const handleMovePoint = async () => {
    if (!movePointId) {
      message.warning('请选择要移动的知识点');
      return;
    }

    const point = allPoints.find((p) => p.id === movePointId);
    if (!point) return;

    // 如果目标是 null，表示移到顶层
    if (moveTargetId === null) {
      if (point.parent_id === null) {
        message.info('该知识点已经是顶层知识点');
        setMoveModalOpen(false);
        return;
      }
    } else {
      // 如果目标和当前父节点相同，不需要移动
      if (moveTargetId === point.parent_id) {
        message.info('知识点已在该位置');
        setMoveModalOpen(false);
        return;
      }

      // 不能移到自己下面
      if (moveTargetId === movePointId) {
        message.warning('不能将知识点移到自己下面');
        return;
      }
    }

    setMoving(true);
    try {
      const result = await knowledgeService.movePoint(movePointId, moveTargetId);
      message.success(result.message);
      setMoveModalOpen(false);
      loadGraph();
      loadAllPoints();
    } catch (err: any) {
      message.error(err?.response?.data?.detail || '移动失败');
    } finally {
      setMoving(false);
    }
  };

  const handleEditRelation = async (relationId: number) => {
    try {
      const relations = await knowledgeService.listRelations();
      const relation = relations.find((r) => r.id === relationId);
      if (relation) {
        setEditingRelation(relation);
        setConnectFromId(relation.from_point_id);
        setConnectToId(relation.to_point_id);
        setRelationModalOpen(true);
      }
    } catch {
      message.error('无法加载关联信息');
    }
  };

  const handleDeleteRelation = async (relationId: number) => {
    try {
      await knowledgeService.deleteRelation(relationId);
      message.success('航路已删除');
      loadGraph();
    } catch {
      message.error('删除失败');
    }
  };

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

      //  构建文件名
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

  const handleExportPdf = async () => {
    if (!activeChild) return;
    try {
      const blob = await knowledgeService.exportPdf(
        activeChild.id,
        subject || undefined,
        grade || undefined
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      let filename = `knowledge_${activeChild.id}`;
      if (subject) filename += `_${subject}`;
      if (grade) filename += `_grade${grade}`;
      filename += '.pdf';
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      message.success('PDF已导出');
    } catch {
      message.error('导出PDF失败');
    }
  };

  const handleNavigateToPoint = useCallback((pointId: string) => {
    setFocusedNodeId(pointId);
  }, []);

  const handleNavigateToError = useCallback((errorId: number) => {
    navigate(`/errorbook?entry=${errorId}`);
  }, [navigate]);

  const handleRefresh = () => {
    loadGraph();
    loadAllPoints();
  };

  // --- Subject Options ---

  const subjectOptions =
    activeChild?.subjects?.map((s) => ({
      value: s,
      label: SUBJECTS[s] || s,
    })) || Object.entries(SUBJECTS).map(([value, label]) => ({ value, label }));

  // --- Context menu items ---

  const contextMenuItems = contextMenu.nodeId
    ? [
        {
          key: 'edit',
          icon: <ApartmentOutlined />,
          label: '编辑知识点',
          onClick: () => {
            handleEditPoint(Number(contextMenu.nodeId));
            setContextMenu((c) => ({ ...c, visible: false }));
          },
        },
        {
          key: 'createChild',
          icon: <PlusOutlined />,
          label: '创建子知识点',
          onClick: () => {
            handleCreateChildPoint(Number(contextMenu.nodeId));
            setContextMenu((c) => ({ ...c, visible: false }));
          },
        },
        {
          key: 'connect',
          icon: <NodeIndexOutlined />,
          label: '建立航路',
          onClick: () => {
            setConnectFromId(Number(contextMenu.nodeId));
            setConnectToId(undefined);
            setEditingRelation(null);
            setRelationModalOpen(true);
            setContextMenu((c) => ({ ...c, visible: false }));
          },
        },
        {
          type: 'divider' as const
        },
        {
          key: 'move',
          icon: <DragOutlined />,
          label: '移动到...',
          onClick: () => {
            handleOpenMove(Number(contextMenu.nodeId));
            setContextMenu((c) => ({ ...c, visible: false }));
          },
        },
        {
          key: 'independent',
          icon: <DisconnectOutlined />,
          label: '独立出来',
          onClick: () => {
            handleMoveToIndependent(Number(contextMenu.nodeId));
            setContextMenu((c) => ({ ...c, visible: false }));
          },
        },
        {
          key: 'merge',
          icon: <MergeCellsOutlined />,
          label: '合并知识点',
          onClick: () => {
            handleOpenMerge(Number(contextMenu.nodeId));
            setContextMenu((c) => ({ ...c, visible: false }));
          },
        },
        {
          type: 'divider' as const
        },
        {
          key: 'delete',
          icon: <DeleteOutlined />,
          label: '删除知识点',
          danger: true,
          onClick: () => {
            handleDeletePoint(Number(contextMenu.nodeId));
            setContextMenu((c) => ({ ...c, visible: false }));
          },
        },
      ]
    : [
        {
          key: 'create',
          icon: <PlusOutlined />,
          label: '创建新星球',
          onClick: () => {
            handleCreatePoint();
            setContextMenu((c) => ({ ...c, visible: false }));
          },
        },
      ];

  // --- Derive numeric point ID for detail panel ---

  const selectedPointId = focusedNodeId ? Number(focusedNodeId) : null;

  // --- Render ---

  if (!activeChild) {
    return (
      <div style={{ textAlign: 'center', paddingTop: 100 }}>
        <Empty description="请先在【孩子档案】中添加孩子信息" />
      </div>
    );
  }

  const fromPointName = allPoints.find((p) => p.id === connectFromId)?.title;
  const toPointName = allPoints.find((p) => p.id === connectToId)?.title;

  // Calculate available parent points (exclude self and descendants to prevent circular references)
  const availableParentPoints = editingPoint
    ? (() => {
        const excludedIds = getDescendantIds(editingPoint.id, allPoints);
        excludedIds.add(editingPoint.id);  // Also exclude self
        return allPoints
          .filter((p) => !excludedIds.has(p.id))
          .map((p) => ({ id: p.id, title: p.title }));
      })()
    : allPoints.map((p) => ({ id: p.id, title: p.title })); // When creating, allow any point as parent

  return (
    <div style={{ height: 'calc(100vh - 64px)', display: 'flex', flexDirection: 'column' }}>
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 16px',
          background: 'rgba(10, 14, 39, 0.9)',
          borderBottom: '1px solid rgba(99, 102, 241, 0.2)',
        }}
      >
        <Space>
          <Title level={4} style={{ margin: 0, color: '#e0e0ff' }}>
            知识宇宙
          </Title>
          <Select
            value={subject}
            onChange={setSubject}
            style={{ width: 120 }}
            options={subjectOptions}
            placeholder="选择科目"
          />
          <Select
            value={grade}
            onChange={setGrade}
            style={{ width: 120 }}
            allowClear
            placeholder="选择年级"
            options={Object.entries(GRADE_LABELS).map(([v, l]) => ({
              value: Number(v),
              label: l,
            }))}
          />
        </Space>
        <Space>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '4px 12px',
            background: 'rgba(255, 165, 0, 0.1)',
            borderRadius: 4,
            border: '1px dashed rgba(255, 165, 0, 0.5)',
          }}>
            <span style={{
              width: 12,
              height: 12,
              borderRadius: '50%',
              border: '2px dashed #ffa500',
              display: 'inline-block',
            }}></span>
            <Text style={{ color: '#ffa500', fontSize: 12 }}>跨年级/跨学科连接</Text>
          </div>
          <Button
            icon={<PlusOutlined />}
            onClick={handleCreatePoint}
            style={{ color: '#e0e0ff', borderColor: '#6366f1' }}
          >
            新建星球
          </Button>
          <Button
            icon={<CameraOutlined />}
            onClick={() => setImageRecognizeOpen(true)}
            style={{ color: '#e0e0ff', borderColor: '#6366f1' }}
          >
            图片识别
          </Button>
          <Button
            icon={<DownloadOutlined />}
            onClick={handleExportXmind}
            style={{ color: '#e0e0ff', borderColor: '#6366f1' }}
          >
            导出思维导图
          </Button>
          <Button
            icon={<FilePdfOutlined />}
            onClick={handleExportPdf}
            style={{ color: '#e0e0ff', borderColor: '#6366f1' }}
          >
            导出PDF
          </Button>
        </Space>
      </div>

      {/* Main content */}
      <div style={{ flex: 1, display: 'flex', position: 'relative', overflow: 'hidden' }}>
        {/* Canvas */}
        <div style={{ flex: 1, position: 'relative' }}>
          {loading ? (
            <div
              style={{
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: '#0a0e27',
              }}
            >
              <Spin size="large" tip={<span style={{ color: '#e0e0ff' }}>加载知识宇宙...</span>}/>
            </div>
          ) : graphNodes.length > 0 ? (
            <UniverseCanvas
              graphNodes={graphNodes}
              graphEdges={graphEdges}
              focusedNodeId={focusedNodeId}
              onFocusChange={handleFocusChange}
              onNodeRightClick={handleNodeRightClick}
              onCanvasRightClick={handleCanvasRightClick}
              onConnectNodes={handleConnectNodes}
              currentSubject={subject}
              currentGrade={grade}
              onResetLayout={handleResetLayout}
            />
          ) : (
            <div
              style={{
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: '#0a0e27',
              }}
            >
              <Empty
                description={
                  <span style={{ color: '#8888cc' }}>
                    暂无知识点数据。点击「新建星球」或「图片识别」开始探索
                  </span>
                }
              />
            </div>
          )}

          {/* Legend */}
          <div
            style={{
              position: 'absolute',
              bottom: 32,
              left: 12,
              background: 'rgba(10, 14, 39, 0.85)',
              border: '1px solid rgba(99, 102, 241, 0.2)',
              borderRadius: 8,
              padding: '8px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <span style={{ fontSize: 11, color: '#888', fontWeight: 600 }}>图例</span>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {[
                { color: '#52c41a', label: '已掌握' },
                { color: '#faad14', label: '学习中' },
                { color: '#ff4d4f', label: '需加强' },
                { color: '#4a4a6a', label: '未学习' },
              ].map((item) => (
                <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <div style={{ width: 10, height: 10, borderRadius: '50%', background: item.color }} />
                  <span style={{ fontSize: 11, color: '#aaa' }}>{item.label}</span>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {[
                { color: '#ff6b6b', label: '前置航路', dash: true },
                { color: '#4ecdc4', label: '扩展航路' },
                { color: '#45b7d1', label: '平行航路' },
              ].map((item) => (
                <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <div
                    style={{
                      width: 18,
                      height: 2,
                      background: item.color,
                      borderStyle: item.dash ? 'dashed' : 'solid',
                    }}
                  />
                  <span style={{ fontSize: 11, color: '#aaa' }}>{item.label}</span>
                </div>
              ))}
            </div>
            <span style={{ fontSize: 10, color: '#666' }}>点击星球聚焦 | Shift+拖拽建立航路</span>
          </div>

          {/* Context menu dropdown */}
          {contextMenu.visible && (
            <Dropdown
              menu={{ items: contextMenuItems }}
              open={contextMenu.visible}
              onOpenChange={(open) => {
                if (!open) setContextMenu((c) => ({ ...c, visible: false }));
              }}
            >
              <div
                style={{
                  position: 'fixed',
                  left: contextMenu.x,
                  top: contextMenu.y,
                  width: 1,
                  height: 1,
                }}
              />
            </Dropdown>
          )}
        </div>

        {/* Detail panel */}
        {selectedPointId && (
          <div style={{
            position: 'fixed',
            top: 64,
            right: 0,
            bottom: 0,
            width: 400,
            zIndex: 1000,
            background: 'rgba(15, 20, 50, 0.98)',
            borderLeft: '2px solid #6366f1',
            overflow: 'auto',
            boxShadow: '-4px 0 12px rgba(0, 0, 0, 0.3)',
            animation: 'slideInRight 0.3s ease-out',
          }}>
            <style>{`
              @keyframes slideInRight {
                from { 
                  transform: translateX(100%);
                  opacity: 0;
                }
                to {
                  transform: translateX(0);
                  opacity: 1;
                }
              }
            `}</style>
            <PointDetailPanel
              pointId={selectedPointId}
              edges={graphEdges}
              allPoints={graphNodes.map((n) => ({ id: n.id, label: n.label }))}
              onClose={() => setFocusedNodeId(null)}
              onEditPoint={handleEditPoint}
              onEditRelation={handleEditRelation}
              onDeleteRelation={handleDeleteRelation}
              onNavigateToPoint={handleNavigateToPoint}
              onNavigateToError={handleNavigateToError}
            />
          </div>
        )}
      </div>

      {/* Modals */}
      <PointEditModal
        open={pointEditOpen}
        onClose={() => { setPointEditOpen(false); setEditingPoint(null); }}
        onSuccess={handleRefresh}
        editingPoint={editingPoint}
        parentPoints={availableParentPoints}
        allPoints={allPoints}
        defaultSubject={subject}
        defaultGrade={grade}
      />

      <RelationModal
        open={relationModalOpen}
        onClose={() => { setRelationModalOpen(false); setEditingRelation(null); setConnectFromId(undefined); setConnectToId(undefined); }}
        onSuccess={handleRefresh}
        fromPointId={connectFromId}
        fromPointName={fromPointName}
        toPointId={connectToId}
        toPointName={toPointName}
        existingRelation={editingRelation || undefined}
        allPoints={allPoints.map((p) => ({ id: p.id, title: p.title }))}
      />

      <ImageRecognizeModal
        open={imageRecognizeOpen}
        onClose={() => setImageRecognizeOpen(false)}
        onSuccess={handleRefresh}
        defaultSubject={subject}
        defaultGrade={grade || activeChild?.grade}
      />

      {/* Merge Modal */}
      <Modal
        open={mergeModalOpen}
        title={
          <Space>
            <MergeCellsOutlined />
            合并知识点
          </Space>
        }
        onCancel={() => setMergeModalOpen(false)}
        onOk={handleMergePoints}
        okText="确认合并"
        cancelText="取消"
        confirmLoading={merging}
        width={500}
      >
        <div style={{ marginBottom: 16 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            将源知识点的所有关联（关系、掌握度、错题本、学习记录等）转移到目标知识点，然后删除源知识点。
          </Text>
        </div>
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          <div>
            <Text strong>源知识点（将被删除）：</Text>
            <div style={{ marginTop: 8 }}>
              <Select
                value={mergeSourceId}
                onChange={setMergeSourceId}
                style={{ width: '100%' }}
                placeholder="选择要合并的源知识点"
                showSearch
                filterOption={(input, option) =>
                  (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                }
                options={allPoints.map((p) => ({
                  value: p.id,
                  label: `${p.title} (${SUBJECTS[p.subject] || p.subject})`,
                }))}
              />
            </div>
          </div>
          <div>
            <Text strong>目标知识点（保留）：</Text>
            <div style={{ marginTop: 8 }}>
              <Select
                value={mergeTargetId}
                onChange={setMergeTargetId}
                style={{ width: '100%' }}
                placeholder="选择目标知识点"
                showSearch
                filterOption={(input, option) =>
                  (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                }
                options={allPoints
                  .filter((p) => p.id !== mergeSourceId)
                  .map((p) => ({
                    value: p.id,
                    label: `${p.title} (${SUBJECTS[p.subject] || p.subject})`,
                  }))}
              />
            </div>
          </div>
        </Space>
        {mergeSourceId && mergeTargetId && (
          <div style={{ marginTop: 16, padding: 12, background: '#fff7e6', borderRadius: 8, border: '1px solid #ffd591' }}>
            <Space direction="vertical" size={4}>
              <Text strong style={{ color: '#fa8c16' }}>
                <ExclamationCircleOutlined /> 合并预览
              </Text>
              <Text style={{ fontSize: 12 }}>
                「{allPoints.find((p) => p.id === mergeSourceId)?.title}」→ 「
                {allPoints.find((p) => p.id === mergeTargetId)?.title}」
              </Text>
              <Text type="secondary" style={{ fontSize: 11 }}>
                此操作不可撤销，请确认后再执行。
              </Text>
            </Space>
          </div>
        )}
      </Modal>

      {/* Move Modal */}
      <Modal
        open={moveModalOpen}
        title={
          <Space>
            <DragOutlined />
            移动知识点
          </Space>
        }
        onCancel={() => setMoveModalOpen(false)}
        onOk={handleMovePoint}
        okText="确认移动"
        cancelText="取消"
        confirmLoading={moving}
        width={500}
      >
        <div style={{ marginBottom: 16 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            将知识点移动到另一个知识点下作为子知识点，或选择「顶层」将其独立出来。
          </Text>
        </div>
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          <div>
            <Text strong>要移动的知识点：</Text>
            <div style={{ marginTop: 8 }}>
              <Select
                value={movePointId}
                onChange={setMovePointId}
                style={{ width: '100%' }}
                placeholder="选择要移动的知识点"
                showSearch
                filterOption={(input, option) =>
                  (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                }
                options={allPoints.map((p) => ({
                  value: p.id,
                  label: `${p.title} (${SUBJECTS[p.subject] || p.subject})`,
                }))}
              />
            </div>
          </div>
          <div>
            <Text strong>移动到：</Text>
            <div style={{ marginTop: 8 }}>
              <Select
                value={moveTargetId}
                onChange={setMoveTargetId}
                style={{ width: '100%' }}
                placeholder="选择目标父知识点"
                showSearch
                allowClear
                filterOption={(input, option) =>
                  (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                }
                options={[
                  { value: null, label: '🌐 顶层（独立知识点）' },
                  ...allPoints
                    .filter((p) => p.id !== movePointId)
                    .map((p) => ({
                      value: p.id,
                      label: `${p.title} (${SUBJECTS[p.subject] || p.subject})`,
                    })),
                ]}
              />
            </div>
          </div>
        </Space>
        {movePointId && moveTargetId !== undefined && (
          <div style={{ marginTop: 16, padding: 12, background: '#e6f7ff', borderRadius: 8, border: '1px solid #91d5ff' }}>
            <Space direction="vertical" size={4}>
              <Text strong style={{ color: '#1890ff' }}>
                <DragOutlined /> 移动预览
              </Text>
              <Text style={{ fontSize: 12 }}>
                「{allPoints.find((p) => p.id === movePointId)?.title}」→{' '}
                {moveTargetId === null
                  ? '「顶层（独立知识点）」'
                  : `「${allPoints.find((p) => p.id === moveTargetId)?.title}」下`}
              </Text>
            </Space>
          </div>
        )}
      </Modal>
    </div>
  );
}
