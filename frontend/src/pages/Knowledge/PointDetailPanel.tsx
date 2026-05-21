/**
 * PointDetailPanel - Right sidebar showing knowledge point details
 * Includes mastery, notes, related errors, and connections
 */
import { useState, useEffect } from 'react';
import {
  Typography,
  Tag,
  Progress,
  Descriptions,
  Card,
  Space,
  Button,
  Input,
  List,
  Empty,
  Spin,
  Divider,
  Popconfirm,
  message,
  Tooltip,
} from 'antd';
import {
  EditOutlined,
  DeleteOutlined,
  PlusOutlined,
  SaveOutlined,
  CloseOutlined,
  LinkOutlined,
  ExperimentOutlined,
} from '@ant-design/icons';
import { knowledgeService, notesService, errorBookService } from '../../services';
import { useChildStore } from '../../stores';
import { SUBJECTS, GRADE_LABELS } from '../../types';
import type {
  KnowledgePointDetail,
  StudyNote,
  GraphEdge,
  ErrorBookItem,
} from '../../types';

const { Title, Text, Paragraph } = Typography;

const MASTERY_COLORS: Record<string, string> = {
  high: '#52c41a',
  medium: '#faad14',
  low: '#ff4d4f',
  none: '#d9d9d9',
};

function getMasteryColor(level: number): string {
  if (level >= 80) return MASTERY_COLORS.high;
  if (level >= 50) return MASTERY_COLORS.medium;
  if (level > 0) return MASTERY_COLORS.low;
  return MASTERY_COLORS.none;
}

const RELATION_LABELS: Record<string, string> = {
  prerequisite: '前置知识',
  extension: '扩展知识',
  parallel: '平行知识',
};

const RELATION_COLORS: Record<string, string> = {
  prerequisite: '#ff6b6b',
  extension: '#4ecdc4',
  parallel: '#45b7d1',
};

interface Props {
  pointId: number | null;
  edges: GraphEdge[];
  allPoints: Array<{ id: string; label: string }>;
  onClose: () => void;
  onEditPoint: (pointId: number) => void;
  onEditRelation: (relationId: number) => void;
  onDeleteRelation: (relationId: number) => void;
  onNavigateToPoint: (pointId: string) => void;
  onNavigateToError: (errorId: number) => void;
}

export default function PointDetailPanel({
  pointId,
  edges,
  allPoints,
  onClose,
  onEditPoint,
  onEditRelation,
  onDeleteRelation,
  onNavigateToPoint,
  onNavigateToError,
}: Props) {
  const { activeChild } = useChildStore();
  const [detail, setDetail] = useState<KnowledgePointDetail | null>(null);
  const [loading, setLoading] = useState(false);

  // Notes state
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [addingNote, setAddingNote] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteContent, setNewNoteContent] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');

  // Related errors
  const [relatedErrors, setRelatedErrors] = useState<ErrorBookItem[]>([]);

  useEffect(() => {
    if (pointId) {
      loadDetail(pointId);
      loadNotes(pointId);
      loadRelatedErrors(pointId);
    }
  }, [pointId]);

  const loadDetail = async (pid: number) => {
    setLoading(true);
    try {
      const d = await knowledgeService.getPoint(pid);
      setDetail(d);
    } catch {
      setDetail(null);
    } finally {
      setLoading(false);
    }
  };

  const loadNotes = async (pid: number) => {
    if (!activeChild) return;
    setNotesLoading(true);
    try {
      const data = await notesService.list({
        child_id: activeChild.id,
        knowledge_point_id: pid,
      });
      setNotes(data);
    } catch {
      setNotes([]);
    } finally {
      setNotesLoading(false);
    }
  };

  const loadRelatedErrors = async (pid: number) => {
    if (!activeChild) return;
    try {
      const allErrors = await errorBookService.list({
        child_id: activeChild.id,
        limit: 200,
      });
      // Filter errors that reference this knowledge point
      const related = allErrors.filter(
        (e) => e.knowledge_point_ids?.includes(pid)
      );
      setRelatedErrors(related);
    } catch {
      setRelatedErrors([]);
    }
  };

  const handleAddNote = async () => {
    if (!activeChild || !pointId || !newNoteTitle.trim() || !newNoteContent.trim()) return;
    try {
      await notesService.create({
        child_id: activeChild.id,
        knowledge_point_id: pointId,
        title: newNoteTitle.trim(),
        content: newNoteContent.trim(),
      });
      message.success('心得已添加');
      setAddingNote(false);
      setNewNoteTitle('');
      setNewNoteContent('');
      loadNotes(pointId);
    } catch {
      message.error('添加失败');
    }
  };

  const handleUpdateNote = async (noteId: number) => {
    if (!editTitle.trim() || !editContent.trim()) return;
    try {
      await notesService.update(noteId, {
        title: editTitle.trim(),
        content: editContent.trim(),
      });
      message.success('已更新');
      setEditingNoteId(null);
      if (pointId) loadNotes(pointId);
    } catch {
      message.error('更新失败');
    }
  };

  const handleDeleteNote = async (noteId: number) => {
    try {
      await notesService.remove(noteId);
      message.success('已删除');
      if (pointId) loadNotes(pointId);
    } catch {
      message.error('删除失败');
    }
  };

  if (!pointId) return null;

  // Find edges related to this point
  const pointIdStr = String(pointId);
  const relatedEdges = edges.filter(
    (e) => e.source === pointIdStr || e.target === pointIdStr
  );
  const pointNameMap = new Map(allPoints.map((p) => [p.id, p.label]));

  return (
    <div
      style={{
        width: 380,
        height: '100%',
        background: 'rgba(15, 20, 50, 0.95)',
        borderLeft: '1px solid rgba(99, 102, 241, 0.3)',
        overflowY: 'auto',
        padding: 20,
        color: '#e0e0ff',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={5} style={{ margin: 0, color: '#e0e0ff' }}>
          知识点详情
        </Title>
        <Space>
          <Button
            type="text"
            size="small"
            icon={<EditOutlined />}
            onClick={() => onEditPoint(pointId)}
            style={{ color: '#8888cc' }}
          />
          <Button
            type="text"
            size="small"
            icon={<CloseOutlined />}
            onClick={onClose}
            style={{ color: '#8888cc' }}
          />
        </Space>
      </div>

      {loading ? (
        <Spin />
      ) : detail ? (
        <>
          {/* Basic info */}
          <Descriptions
            column={1}
            size="small"
            labelStyle={{ color: '#8888cc' }}
            contentStyle={{ color: '#e0e0ff' }}
          >
            <Descriptions.Item label="名称">
              <Text strong style={{ color: '#e0e0ff' }}>{detail.title}</Text>
            </Descriptions.Item>
            <Descriptions.Item label="科目">
              <Tag color="blue">{SUBJECTS[detail.subject] || detail.subject}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="年级">
              {GRADE_LABELS[detail.grade]}
            </Descriptions.Item>
            {detail.chapter && (
              <Descriptions.Item label="章节">{detail.chapter}</Descriptions.Item>
            )}
            <Descriptions.Item label="难度">
              {'★'.repeat(detail.difficulty)}{'☆'.repeat(5 - detail.difficulty)}
            </Descriptions.Item>
            {detail.mastery_level !== undefined && (
              <Descriptions.Item label="掌握度">
                <Progress
                  percent={detail.mastery_level}
                  strokeColor={getMasteryColor(detail.mastery_level)}
                  size="small"
                />
              </Descriptions.Item>
            )}
          </Descriptions>

          {detail.content && (
            <Card
              size="small"
              title={<span style={{ color: '#ccc' }}>知识点内容</span>}
              style={{ marginTop: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
            >
              <Paragraph style={{ color: '#ccc', margin: 0 }}>{detail.content}</Paragraph>
            </Card>
          )}

          {detail.tags && detail.tags.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <Text style={{ color: '#8888cc' }}>标签: </Text>
              {detail.tags.map((t) => (
                <Tag key={t} style={{ margin: 4 }}>{t}</Tag>
              ))}
            </div>
          )}

          {/* Sub-knowledge points */}
          {detail.children_points && detail.children_points.length > 0 && (
            <Card
              size="small"
              title={<span style={{ color: '#ccc' }}>子知识点（城市）</span>}
              style={{ marginTop: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
            >
              {detail.children_points.map((cp) => (
                <Tag key={cp.id} style={{ margin: 4, cursor: 'pointer' }} 
                  onClick={() => onNavigateToPoint(String(cp.id))}
                >
                  {cp.title}
                </Tag>
              ))}
            </Card>
          )}

          {/* Related connections (航路) */}
          <Divider style={{ borderColor: 'rgba(255,255,255,0.1)' }} />
          <Text strong style={{ color: '#e0e0ff', fontSize: 14 }}>航路连接</Text>

          {relatedEdges.length > 0 ? (
            <div style={{ marginTop: 8 }}>
              {/* Incoming edges (前置知识点) */}
              {(() => {
                const incomingEdges = relatedEdges.filter(e => e.target === pointIdStr);
                return incomingEdges.length > 0 && (
                  <>
                    <Text style={{ color: '#8888cc', fontSize: 13, display: 'block', marginBottom: 8 }}>
                      ← 前置知识点 ({incomingEdges.length})
                    </Text>
                    <List
                      size="small"
                      dataSource={incomingEdges}
                      style={{ marginBottom: 16 }}
                      renderItem={(edge) => {
                        const otherId = edge.source;
                        const otherName = pointNameMap.get(otherId) || `#${otherId}`;
                        return (
                          <List.Item
                            style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', padding: '8px 0' }}
                            actions={[
                              <Button
                                key="edit"
                                type="text"
                                size="small"
                                icon={<EditOutlined />}
                                onClick={() => onEditRelation(Number(edge.id))}
                                style={{ color: '#8888cc' }}
                              />,
                              <Popconfirm
                                key="del"
                                title="删除此航路？"
                                onConfirm={() => onDeleteRelation(Number(edge.id))}
                              >
                                <Button type="text" danger size="small" icon={<DeleteOutlined />} />
                              </Popconfirm>,
                            ]}
                          >
                            <div style={{ cursor: 'pointer', flex: 1 }} onClick={() => onNavigateToPoint(otherId)}>
                              <Tag color={RELATION_COLORS[edge.relation_type]}>
                                {RELATION_LABELS[edge.relation_type]}
                              </Tag>
                              <Text style={{ color: '#ccc' }}>
                                {otherName}
                              </Text>
                              {edge.description && (
                                <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>
                                  {edge.description}
                                </div>
                              )}
                            </div>
                            {edge.linked_error_book_ids && edge.linked_error_book_ids.length > 0 && (
                              <div style={{ marginTop: 4 }}>
                                {edge.linked_error_book_ids.map((eid) => (
                                  <Tag
                                    key={eid}
                                    color="volcano"
                                    style={{ cursor: 'pointer', fontSize: 11 }}
                                    onClick={(e) => { e.stopPropagation(); onNavigateToError(eid); }}
                                  >
                                    <ExperimentOutlined /> 错题#{eid}
                                  </Tag>
                                ))}
                              </div>
                            )}
                            {edge.external_links && edge.external_links.length > 0 && (
                              <div style={{ marginTop: 4 }}>
                                {edge.external_links.map((link, i) => (
                                  <Tooltip key={i} title={link.url}>
                                    <Tag
                                      color="cyan"
                                      style={{ cursor: 'pointer', fontSize: 11 }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        window.open(link.url, '_blank');
                                      }}
                                    >
                                      <LinkOutlined /> {link.title || '链接'}
                                    </Tag>
                                  </Tooltip>
                                ))}
                              </div>
                            )}
                          </List.Item>
                        );
                      }}
                    />
                  </>
                );
              })()}

              {/* Outgoing edges (后续知识点) */}
              {(() => {
                const outgoingEdges = relatedEdges.filter(e => e.source === pointIdStr);
                return outgoingEdges.length > 0 && (
                  <>
                    <Text style={{ color: '#8888cc', fontSize: 13, display: 'block', marginBottom: 8 }}>
                      → 后续知识点 ({outgoingEdges.length})
                    </Text>
                    <List
                      size="small"
                      dataSource={outgoingEdges}
                      renderItem={(edge) => {
                        const otherId = edge.target;
                        const otherName = pointNameMap.get(otherId) || `#${otherId}`;
                        return (
                          <List.Item
                            style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', padding: '8px 0' }}
                            actions={[
                              <Button
                                key="edit"
                                type="text"
                                size="small"
                                icon={<EditOutlined />}
                                onClick={() => onEditRelation(Number(edge.id))}
                                style={{ color: '#8888cc' }}
                              />,
                              <Popconfirm
                                key="del"
                                title="删除此航路？"
                                onConfirm={() => onDeleteRelation(Number(edge.id))}
                              >
                                <Button type="text" danger size="small" icon={<DeleteOutlined />} />
                              </Popconfirm>,
                            ]}
                          >
                            <div style={{ cursor: 'pointer', flex: 1 }} onClick={() => onNavigateToPoint(otherId)}>
                              <Tag color={RELATION_COLORS[edge.relation_type]}>
                                {RELATION_LABELS[edge.relation_type]}
                              </Tag>
                              <Text style={{ color: '#ccc' }}>
                                {otherName}
                              </Text>
                              {edge.description && (
                                <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>
                                  {edge.description}
                                </div>
                              )}
                              {edge.linked_error_book_ids && edge.linked_error_book_ids.length > 0 && (
                                <div style={{ marginTop: 4 }}>
                                  {edge.linked_error_book_ids.map((eid) => (
                                    <Tag
                                      key={eid}
                                      color="volcano"
                                      style={{ cursor: 'pointer', fontSize: 11 }}
                                      onClick={(e) => { e.stopPropagation(); onNavigateToError(eid); }}
                                    >
                                      <ExperimentOutlined /> 错题#{eid}
                                    </Tag>
                                  ))}
                                </div>
                              )}
                              {edge.external_links && edge.external_links.length > 0 && (
                                <div style={{ marginTop: 4 }}>
                                  {edge.external_links.map((link, i) => (
                                    <Tooltip key={i} title={link.url}>
                                      <Tag
                                        color="cyan"
                                        style={{ cursor: 'pointer', fontSize: 11 }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          window.open(link.url, '_blank');
                                        }}
                                      >
                                        <LinkOutlined /> {link.title || '链接'}
                                      </Tag>
                                    </Tooltip>
                                  ))}
                                </div>
                              )}
                            </div>
                          </List.Item>
                        );
                      }}
                    />
                  </>
                );
              })()}
            </div>
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={<span style={{ color: '#666' }}>暂无航路连接</span>}
              style={{ margin: '12px 0' }}
            />
          )}

          {/* Related Errors */}
          {relatedErrors.length > 0 && (
            <>
              <Divider style={{ borderColor: 'rgba(255,255,255,0.1)' }} />
              <Text strong style={{ color: '#e0e0ff', fontSize: 14 }}>关联错题</Text>
              <List
                size="small"
                dataSource={relatedErrors}
                style={{ marginTop: 8 }}
                renderItem={(err) => (
                  <List.Item
                    style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', padding: '6px 0', cursor: 'pointer' }}
                    onClick={() => onNavigateToError(err.id)}
                  >
                    <Tag color={err.status === 'mastered' ? 'green' : err.status === 'resolved' ? 'blue' : 'red'}>
                      {err.status === 'mastered' ? '已掌握' : err.status === 'resolved' ? '已解决' : '未解决'}
                    </Tag>
                    <Text style={{ color: '#ccc', fontSize: 13 }} ellipsis>
                      #{err.id} {(err.problem_content || '').slice(0, 30)}
                    </Text>
                  </List.Item>
                )}
              />
            </>
          )}

          {/* Study Notes */}
          <Divider style={{ borderColor: 'rgba(255,255,255,0.1)' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text strong style={{ color: '#e0e0ff', fontSize: 14 }}>心得体会</Text>
            {!addingNote && (
              <Button
                type="primary"
                size="small"
                icon={<PlusOutlined />}
                onClick={() => setAddingNote(true)}
              >
                添加
              </Button>
            )}
          </div>

          {addingNote && (
            <Card size="small" style={{ marginBottom: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
              <Input
                placeholder="心得标题"
                value={newNoteTitle}
                onChange={(e) => setNewNoteTitle(e.target.value)}
                style={{ marginBottom: 8 }}
              />
              <Input.TextArea
                placeholder="写下你的心得体会..."
                value={newNoteContent}
                onChange={(e) => setNewNoteContent(e.target.value)}
                rows={3}
                style={{ marginBottom: 8 }}
              />
              <Space>
                <Button
                  type="primary"
                  size="small"
                  icon={<SaveOutlined />}
                  onClick={handleAddNote}
                  disabled={!newNoteTitle.trim() || !newNoteContent.trim()}
                >
                  保存
                </Button>
                <Button
                  size="small"
                  icon={<CloseOutlined />}
                  onClick={() => { setAddingNote(false); setNewNoteTitle(''); setNewNoteContent(''); }}
                >
                  取消
                </Button>
              </Space>
            </Card>
          )}

          {notesLoading ? (
            <Spin size="small" />
          ) : notes.length > 0 ? (
            <List
              size="small"
              dataSource={notes}
              renderItem={(note) => (
                <List.Item
                  style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}
                  actions={
                    editingNoteId === note.id
                      ? [
                        <Button key="save" type="link" size="small" icon={<SaveOutlined />} onClick={() => handleUpdateNote(note.id)} />,
                        <Button key="cancel" type="link" size="small" icon={<CloseOutlined />} onClick={() => setEditingNoteId(null)} />,
                        ]
                      : [
                          <Button key="edit" type="link" size="small" icon={<EditOutlined />} onClick={() => { setEditingNoteId(note.id); setEditTitle(note.title); setEditContent(note.content); }} />,
                          <Popconfirm key="del" title="确定删除？" onConfirm={() => handleDeleteNote(note.id)}>
                            <Button type="link" danger size="small" icon={<DeleteOutlined />} />
                          </Popconfirm>,
                        ]
                  }
                >
                  {editingNoteId === note.id ? (
                    <div style={{ width: '100%' }}>
                      <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} size="small" style={{ marginBottom: 4 }} />
                      <Input.TextArea value={editContent} onChange={(e) => setEditContent(e.target.value)} rows={2} size="small" />
                    </div>
                  ) : (
                    <List.Item.Meta
                      title={<span style={{ color: '#e0e0ff' }}>{note.title}</span>}
                      description={
                        <div>
                          <Paragraph style={{ margin: 0, fontSize: 13, color: '#aaa', whiteSpace: 'pre-wrap' }} ellipsis={{ rows: 3, expandable: true, symbol: '展开' }}>
                            {note.content}
                          </Paragraph>
                          <Text type="secondary" style={{ fontSize: 11 }}>
                            {new Date(note.updated_at).toLocaleString('zh-CN')}
                          </Text>
                        </div>
                      }
                    />
                  )}
                </List.Item>
              )}
            />
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={<span style={{ color: '#666' }}>暂无心得体会</span>}
              style={{ margin: '12px 0' }}
            />
          )}
        </>
      ) : (
        <Empty description={<span style={{ color: '#666' }}>加载失败</span>} />
      )}
    </div>
  );
}
