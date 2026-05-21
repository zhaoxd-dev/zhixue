import { useEffect, useState, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Card,
  Button,
  Table,
  Space,
  Select,
  Tag,
  Typography,
  Popconfirm,
  message,
  Empty,
  Statistic,
  Row,
  Col,
  Progress,
  List,
  Modal,
  Image,
  Checkbox,
  Input,
  Divider,
  Spin,
  Tooltip,
} from 'antd';
import {
  DownloadOutlined,
  DeleteOutlined,
  ExclamationCircleOutlined,
  CheckCircleOutlined,
  TrophyOutlined,
  WarningOutlined,
  BookOutlined,
  PieChartOutlined,
  EditOutlined,
  PlusOutlined,
  SaveOutlined,
  CloseOutlined,
  ApartmentOutlined,
  LinkOutlined,
} from '@ant-design/icons';
import { useChildStore } from '../../stores';
import { errorBookService, homeworkService, notesService, knowledgeService } from '../../services';
import { SUBJECTS, HOMEWORK_STATUS_LABELS } from '../../types';
import type {
  ErrorBookItem,
  ErrorBookStats,
  HomeworkStatus,
  KnowledgeSummaryItem,
  StudyNote,
  KnowledgePoint,
} from '../../types';

const { Title, Text, Paragraph } = Typography;

const STATUS_COLORS: Record<HomeworkStatus, string> = {
  unresolved: 'orange',
  resolved: 'green',
  mastered: 'blue',
};

const STATUS_ICONS: Record<HomeworkStatus, React.ReactNode> = {
  unresolved: <ExclamationCircleOutlined />,
  resolved: <CheckCircleOutlined />,
  mastered: <TrophyOutlined />,
};

export default function ErrorBookPage() {
  const { activeChild } = useChildStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Track which entry IDs have been auto-opened via URL param (avoid re-opening)
  const autoOpenedRef = useRef<Set<number>>(new Set());

  const handleGoToKnowledge = (pointId: number) => {
    navigate(`/knowledge/focus/${pointId}`);
  };

  const [stats, setStats] = useState<ErrorBookStats | null>(null);
  const [entries, setEntries] = useState<ErrorBookItem[]>([]);
  const [knowledgeSummary, setKnowledgeSummary] = useState<KnowledgeSummaryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string | undefined>(undefined);
  const [filterSubject, setFilterSubject] = useState<string | undefined>(undefined);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<ErrorBookItem | null>(null);
  const [exporting, setExporting] = useState(false);

  // 知识点编辑状态
  const [allKnowledgePoints, setAllKnowledgePoints] = useState<KnowledgePoint[]>([]);
  const [kpEditMode, setKpEditMode] = useState(false);
  const [kpSaving, setKpSaving] = useState(false);
  const [kpNewTitle, setKpNewTitle] = useState('');
  const [kpCreating, setKpCreating] = useState(false);
  // Local copy of KP ids being edited
  const [editKpIds, setEditKpIds] = useState<number[]>([]);

  // 心得体会状态
  const [entryNotes, setEntryNotes] = useState<StudyNote[]>([]);
  const [entryNotesLoading, setEntryNotesLoading] = useState(false);
  const [addingEntryNote, setAddingEntryNote] = useState(false);
  const [entryNoteTitle, setEntryNoteTitle] = useState('');
  const [entryNoteContent, setEntryNoteContent] = useState('');
  const [editingEntryNoteId, setEditingEntryNoteId] = useState<number | null>(null);
  const [editEntryNoteTitle, setEditEntryNoteTitle] = useState('');
  const [editEntryNoteContent, setEditEntryNoteContent] = useState('');

  useEffect(() => {
    if (activeChild) {
      loadAll();
      loadAllKnowledgePoints();
    }
  }, [activeChild, filterStatus, filterSubject]);

  // Auto-open entry from URL param: ?entry=123
  useEffect(() => {
    const entryIdParam = searchParams.get('entry');
    if (!entryIdParam || !activeChild) return;
    const entryId = Number(entryIdParam);
    if (!entryId || autoOpenedRef.current.has(entryId)) return;
    autoOpenedRef.current.add(entryId);
    // Wait for entries to load, then find and open
    const tryOpen = (list: ErrorBookItem[]) => {
      const found = list.find((e) => e.id === entryId);
      if (found) {
        openDetail(found);
      }
    };
    if (entries.length > 0) {
      tryOpen(entries);
    }
    // If entries not yet loaded, the effect will re-run when entries changes
  }, [searchParams, entries, activeChild]);

  const loadAllKnowledgePoints = async () => {
    try {
      const data = await knowledgeService.listPoints();
      setAllKnowledgePoints(data);
    } catch {
      // non-critical
    }
  };

  const loadAll = async () => {
    if (!activeChild) return;
    setLoading(true);
    try {
      const [statsData, entriesData, summaryData] = await Promise.all([
        errorBookService.getStats(activeChild.id),
        errorBookService.list({
          child_id: activeChild.id,
          status: filterStatus,
          subject: filterSubject,
        }),
        errorBookService.getKnowledgeSummary(activeChild.id),
      ]);
      setStats(statsData);
      setEntries(entriesData);
      setKnowledgeSummary(summaryData);
    } catch {
      // API may not be ready
    } finally {
      setLoading(false);
    }
  };

  const handleBatchStatus = async (status: string) => {
    if (selectedIds.length === 0) {
      message.warning('请先选择题目标');
      return;
    }
    try {
      const res = await errorBookService.batchUpdateStatus(selectedIds, status);
      message.success(`已更新 ${res.updated} 道题`);
      setSelectedIds([]);
      loadAll();
    } catch {
      message.error('批量更新失败');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await homeworkService.remove(id);
      message.success('已删除');
      loadAll();
    } catch {
      message.error('删除失败');
    }
  };

  const handleExportPdf = async () => {
    if (!activeChild) return;

    // 检查是否有选中的错题
    if (selectedIds.length === 0) {
      message.warning('请先选择要导出的错题');
      return;
    }

    setExporting(true);
    try {
      console.log('Exporting PDF with params:', {
        child_id: activeChild.id,
        entry_ids: selectedIds, // 使用选中的错题 ID 列表
        include_analysis: true,
      });

      const blob = await errorBookService.exportPdf({
        child_id: activeChild.id,
        entry_ids: selectedIds,
        include_analysis: true,
      });

      console.log('Received blob:', blob, 'size:', blob.size, 'type:', blob.type);

      if (!blob || blob.size === 0) {
        throw new Error('接收到空的 PDF 文件');
      }

      // 使用安全的文件名（避免中文字符问题）
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `errorbook_${timestamp}_${selectedIds.length}items.pdf`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);

      console.log('Triggering download:', filename);
      a.click();

      // 延迟清理，确保下载开始
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        console.log('Cleanup completed');
      }, 100);

      message.success(`PDF 导出成功（共 ${selectedIds.length} 题）`);
    } catch (error) {
      console.error('PDF export error:', error);
      message.error(`导出失败: ${error instanceof Error ? error.message : '未知错误'}`);
    } finally {
      setExporting(false);
    }
  };

  const openDetail = (entry: ErrorBookItem) => {
    setSelectedEntry(entry);
    setDetailOpen(true);
    setAddingEntryNote(false);
    setEditingEntryNoteId(null);
    setKpEditMode(false);
    setKpNewTitle('');
    setEditKpIds(entry.knowledge_point_ids ?? []);
    loadEntryNotes(entry.id);
  };

  const loadEntryNotes = async (entryId: number) => {
    if (!activeChild) return;
    setEntryNotesLoading(true);
    try {
      const data = await notesService.list({
        child_id: activeChild.id,
        error_book_id: entryId,
      });
      setEntryNotes(data);
    } catch {
      setEntryNotes([]);
    } finally {
      setEntryNotesLoading(false);
    }
  };

  // KP editing handlers
  const handleSaveKpEdits = async () => {
    if (!selectedEntry) return;
    setKpSaving(true);
    try {
      await homeworkService.updateKnowledgePoints(selectedEntry.id, editKpIds);
      // Update local entry state so the displayed tags reflect the change
      const updatedEntry = { ...selectedEntry, knowledge_point_ids: editKpIds };
      setSelectedEntry(updatedEntry);
      setEntries((prev) => prev.map((e) => (e.id === selectedEntry.id ? updatedEntry : e)));
      setKpEditMode(false);
      message.success('知识点关联已更新');
    } catch {
      message.error('保存失败，请重试');
    } finally {
      setKpSaving(false);
    }
  };

  const handleQuickCreateKp = async () => {
    const title = kpNewTitle.trim();
    if (!title) return;
    setKpCreating(true);
    try {
      const created = await knowledgeService.quickCreate({ title });
      setAllKnowledgePoints((prev) => [...prev, created]);
      setEditKpIds((prev) => [...prev, created.id]);
      setKpNewTitle('');
      message.success(`已创建知识点「${created.title}」并关联`);
    } catch {
      message.error('创建知识点失败');
    } finally {
      setKpCreating(false);
    }
  };

  const handleAddEntryNote = async () => {
    if (!activeChild || !selectedEntry || !entryNoteTitle.trim() || !entryNoteContent.trim()) return;
    try {
      await notesService.create({
        child_id: activeChild.id,
        error_book_id: selectedEntry.id,
        title: entryNoteTitle.trim(),
        content: entryNoteContent.trim(),
      });
      message.success('心得已添加');
      setAddingEntryNote(false);
      setEntryNoteTitle('');
      setEntryNoteContent('');
      loadEntryNotes(selectedEntry.id);
    } catch {
      message.error('添加失败');
    }
  };

  const handleUpdateEntryNote = async (noteId: number) => {
    if (!editEntryNoteTitle.trim() || !editEntryNoteContent.trim()) return;
    try {
      await notesService.update(noteId, {
        title: editEntryNoteTitle.trim(),
        content: editEntryNoteContent.trim(),
      });
      message.success('已更新');
      setEditingEntryNoteId(null);
      if (selectedEntry) loadEntryNotes(selectedEntry.id);
    } catch {
      message.error('更新失败');
    }
  };

  const handleDeleteEntryNote = async (noteId: number) => {
    try {
      await notesService.remove(noteId);
      message.success('已删除');
      if (selectedEntry) loadEntryNotes(selectedEntry.id);
    } catch {
      message.error('删除失败');
    }
  };

  const parseStuckPoints = (sp?: string): string[] => {
    if (!sp) return [];
    try {
      const parsed = JSON.parse(sp);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // not JSON
    }
    return sp.split('\n').filter((s) => s.trim());
  };

  const columns = [
    {
      title: (
        <Checkbox
          checked={selectedIds.length > 0 && selectedIds.length === entries.length}
          indeterminate={selectedIds.length > 0 && selectedIds.length < entries.length}
          onChange={(e) => {
            if (e.target.checked) {
              setSelectedIds(entries.map((e) => e.id));
            } else {
              setSelectedIds([]);
            }
          }}
        />
      ),
      key: 'select',
      width: 50,
      render: (_: unknown, record: ErrorBookItem) => (
        <Checkbox
          checked={selectedIds.includes(record.id)}
          onChange={(e) => {
            if (e.target.checked) {
              setSelectedIds((prev) => [...prev, record.id]);
            } else {
              setSelectedIds((prev) => prev.filter((id) => id !== record.id));
            }
          }}
        />
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (status: HomeworkStatus) => (
        <Tag color={STATUS_COLORS[status]} icon={STATUS_ICONS[status]}>
          {HOMEWORK_STATUS_LABELS[status]}
        </Tag>
      ),
    },
    {
      title: '题目',
      dataIndex: 'problem_content',
      key: 'problem_content',
      render: (content: string, record: ErrorBookItem) => (
        <a onClick={() => openDetail(record)}>
          <Text ellipsis style={{ maxWidth: 280 }}>
            {content || '(图片题目)'}
          </Text>
        </a>
      ),
    },
    {
      title: '学科',
      dataIndex: 'subject',
      key: 'subject',
      width: 80,
      render: (s: string) => (s ? <Tag>{SUBJECTS[s] || s}</Tag> : '-'),
    },
    {
      title: '知识点',
      dataIndex: 'knowledge_point_titles',
      key: 'kp',
      width: 200,
      render: (titles: string[], record: ErrorBookItem) =>
        titles.length > 0 ? (
          <Space wrap size={4}>
            {titles.slice(0, 3).map((t, i) => {
              const pid = record.knowledge_point_ids?.[i];
              return (
                <Tag
                  key={i}
                  color="geekblue"
                  style={{ fontSize: 11, cursor: pid ? 'pointer' : 'default' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (pid) handleGoToKnowledge(pid);
                  }}
                >
                  {t}
                </Tag>
              );
            })}
            {titles.length > 3 && (
              <Tag style={{ fontSize: 11 }}>+{titles.length - 3}</Tag>
            )}
          </Space>
        ) : (
          <Text type="secondary">-</Text>
        ),
    },
    {
      title: '时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 110,
      render: (t: string) =>
        new Date(t).toLocaleDateString('zh-CN'),
    },
    {
      title: '操作',
      key: 'actions',
      width: 100,
      render: (_: unknown, record: ErrorBookItem) => (
        <Popconfirm
          title="确定删除此错题？"
          onConfirm={() => handleDelete(record.id)}
        >
          <Button type="link" danger icon={<DeleteOutlined />} size="small">
            删除
          </Button>
        </Popconfirm>
      ),
    },
  ];

  if (!activeChild) {
    return (
      <div style={{ textAlign: 'center', paddingTop: 100 }}>
        <Empty description="请先在「孩子档案」中添加孩子信息" />
      </div>
    );
  }

  return (
    <div>
      <Title level={3} style={{ marginBottom: 16 }}>
        错题本
      </Title>

      {/* Stats Cards */}
      {stats && (
        <Row gutter={16} style={{ marginBottom: 24 }}>
          <Col span={4}>
            <Card size="small">
              <Statistic title="总题数" value={stats.total} prefix={<BookOutlined />} />
            </Card>
          </Col>
          <Col span={4}>
            <Card size="small">
              <Statistic
                title="未解决"
                value={stats.unresolved}
                valueStyle={{ color: '#fa8c16' }}
                prefix={<ExclamationCircleOutlined />}
              />
            </Card>
          </Col>
          <Col span={4}>
            <Card size="small">
              <Statistic
                title="已解决"
                value={stats.resolved}
                valueStyle={{ color: '#52c41a' }}
                prefix={<CheckCircleOutlined />}
              />
            </Card>
          </Col>
          <Col span={4}>
            <Card size="small">
              <Statistic
                title="已掌握"
                value={stats.mastered}
                valueStyle={{ color: '#1890ff' }}
                prefix={<TrophyOutlined />}
              />
            </Card>
          </Col>
          <Col span={8}>
            <Card size="small">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <PieChartOutlined style={{ fontSize: 24, color: '#6366f1' }} />
                <div style={{ flex: 1 }}>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    解决率
                  </Text>
                  <Progress
                    percent={Math.round(stats.resolution_rate * 100)}
                    strokeColor="#6366f1"
                    size="small"
                  />
                </div>
              </div>
            </Card>
          </Col>
        </Row>
      )}

      {/* Weak Knowledge Points */}
      {knowledgeSummary.length > 0 && (
        <Card
          size="small"
          title={
            <Space>
              <WarningOutlined style={{ color: '#fa8c16' }} />
              <span>薄弱知识点（按错题频次）</span>
            </Space>
          }
          style={{ marginBottom: 16 }}
        >
          <Space wrap>
            {knowledgeSummary.slice(0, 10).map((item) => (
              <Tooltip key={item.knowledge_point_id} title="点击跳转知识图谱">
                <Tag
                  color="red"
                  style={{ cursor: 'pointer' }}
                  icon={<ApartmentOutlined />}
                  onClick={() => handleGoToKnowledge(item.knowledge_point_id)}
                >
                  {item.title} ({item.error_count}次)
                </Tag>
              </Tooltip>
            ))}
          </Space>
        </Card>
      )}

      {/* Filters + Actions */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
        }}
      >
        <Space>
          <Select
            value={filterStatus}
            onChange={setFilterStatus}
            allowClear
            placeholder="全部状态"
            style={{ width: 120 }}
            options={Object.entries(HOMEWORK_STATUS_LABELS).map(([v, l]) => ({
              value: v,
              label: l,
            }))}
          />
          <Select
            value={filterSubject}
            onChange={setFilterSubject}
            allowClear
            placeholder="全部学科"
            style={{ width: 120 }}
            options={Object.entries(SUBJECTS).map(([k, v]) => ({
              value: k,
              label: v,
            }))}
          />
          {selectedIds.length > 0 && (
            <>
              <Text type="secondary">已选 {selectedIds.length} 道</Text>
              <Button
                size="small"
                onClick={() => handleBatchStatus('resolved')}
              >
                批量标记已解决
              </Button>
              <Button
                size="small"
                onClick={() => handleBatchStatus('mastered')}
              >
                批量标记已掌握
              </Button>
            </>
          )}
        </Space>
        <Button
          icon={<DownloadOutlined />}
          onClick={handleExportPdf}
          loading={exporting}
          disabled={selectedIds.length === 0}
          title={selectedIds.length === 0 ? '请先选择要导出的错题' : `导出选中的 ${selectedIds.length} 题`}
        >
          导出 PDF ({selectedIds.length})
        </Button>
      </div>

      {/* Table */}
      <Card>
        <Table
          dataSource={entries}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 20 }}
          locale={{
            emptyText: '错题本为空，在「作业解析」中添加题目后会自动收录',
          }}
        />
      </Card>

      {/* Detail Modal */}
      <Modal
        title="错题详情"
        open={detailOpen}
        onCancel={() => setDetailOpen(false)}
        footer={[
          <Button key="close" onClick={() => setDetailOpen(false)}>
            关闭
          </Button>,
        ]}
        width={700}
      >
        {selectedEntry && (
          <div>
            <Space style={{ marginBottom: 16 }}>
              <Tag
                icon={STATUS_ICONS[selectedEntry.status]}
                color={STATUS_COLORS[selectedEntry.status]}
              >
                {HOMEWORK_STATUS_LABELS[selectedEntry.status]}
              </Tag>
              {selectedEntry.subject && (
                <Tag>{SUBJECTS[selectedEntry.subject] || selectedEntry.subject}</Tag>
              )}
              <Text type="secondary" style={{ fontSize: 12 }}>
                {new Date(selectedEntry.created_at).toLocaleString('zh-CN')}
              </Text>
            </Space>

            {/* Problem */}
            <Card size="small" title="题目" style={{ marginBottom: 12 }}>
              {selectedEntry.problem_image_url && (
                <div style={{ marginBottom: 8 }}>
                  <Image
                    src={selectedEntry.problem_image_url}
                    alt="题目"
                    style={{ maxHeight: 200, borderRadius: 8 }}
                  />
                </div>
              )}
              {selectedEntry.problem_content && (
                <Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                  {selectedEntry.problem_content}
                </Paragraph>
              )}
            </Card>

            {/* Knowledge points – editable */}
            <div style={{ marginBottom: 12 }}>
              <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text strong style={{ fontSize: 13 }}>
                  涉及知识点:
                </Text>
                {!kpEditMode ? (
                  <Button
                    size="small"
                    icon={<EditOutlined />}
                    onClick={() => {
                      setEditKpIds(selectedEntry.knowledge_point_ids ?? []);
                      setKpNewTitle('');
                      setKpEditMode(true);
                    }}
                  >
                    编辑
                  </Button>
                ) : (
                  <Space>
                    <Button
                      size="small"
                      type="primary"
                      icon={<SaveOutlined />}
                      loading={kpSaving}
                      onClick={handleSaveKpEdits}
                    >
                      保存
                    </Button>
                    <Button
                      size="small"
                      icon={<CloseOutlined/>}
                      onClick={() => {
                        setKpEditMode(false);
                        setKpNewTitle('');
                      }}
                    >
                      取消
                    </Button>
                  </Space>
                )}
              </Space>

              {!kpEditMode ? (
                /* Read-only view: clickable tags */
                <Space wrap>
                  {(selectedEntry.knowledge_point_titles ?? []).length === 0 ? (
                    <Text type="secondary" style={{ fontSize: 12 }}>暂无关联知识点</Text>
                  ) : (
                    selectedEntry.knowledge_point_titles.map((t, i) => {
                      const pid = selectedEntry.knowledge_point_ids?.[i];
                      return (
                        <Tooltip key={i} title="点击跳转知识图谱">
                          <Tag
                            color="geekblue"
                            style={{ cursor: pid ? 'pointer' : 'default' }}
                            onClick={() => pid && handleGoToKnowledge(pid)}
                            icon={pid ? <ApartmentOutlined /> : undefined}
                          >
                            {t}
                          </Tag>
                        </Tooltip>
                      );
                    })
                  )}
                </Space>
              ) : (
                /* Edit mode */
                <div>
                  {/* Multi-select existing KPs */}
                  <Select
                    mode="multiple"
                    style={{ width: '100%', marginBottom: 8 }}
                    placeholder="搜索并关联已有知识点..."
                    value={editKpIds}
                    onChange={(vals) => setEditKpIds(vals as number[])}
                    showSearch
                    filterOption={(input, option) =>
                      String(option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                    }
                    options={allKnowledgePoints.map((kp) => ({
                      value: kp.id,
                      label: kp.title,
                    }))}
                    optionFilterProp="label"
                    allowClear
                    maxTagCount="responsive"
                  />
                  {/* Quick-create new KP */}
                  <Space.Compact style={{ width: '100%' }}>
                    <Input
                      placeholder="新建知识点标题..."
                      value={kpNewTitle}
                      onChange={(e) => setKpNewTitle(e.target.value)}
                      onPressEnter={handleQuickCreateKp}
                      prefix={<PlusOutlined />}
                    />
                    <Button
                      type="primary"
                      icon={<LinkOutlined />}
                      loading={kpCreating}
                      onClick={handleQuickCreateKp}
                      disabled={!kpNewTitle.trim()}
                    >
                      创建并关联
                    </Button>
                  </Space.Compact>
                  {editKpIds.length > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        已选 {editKpIds.length} 个知识点:
                      </Text>
                      <Space wrap style={{ marginTop: 4 }}>
                        {editKpIds.map((id) => {
                          const kp = allKnowledgePoints.find((k) => k.id === id);
                          return (
                            <Tag
                              key={id}
                              color="blue"
                              closable
                              onClose={() => setEditKpIds((prev) => prev.filter((x) => x !== id))}
                            >
                              {kp?.title ?? `#${id}`}
                            </Tag>
                          );
                        })}
                      </Space>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Stuck points */}
            {selectedEntry.stuck_points && (
              <Card
                size="small"
                title="卡点分析"
                style={{ marginBottom: 12 }}
              >
                <List
                  size="small"
                  dataSource={parseStuckPoints(selectedEntry.stuck_points)}
                  renderItem={(item) => (
                    <List.Item>
                      <ExclamationCircleOutlined
                        style={{ color: '#fa8c16', marginRight: 8 }}
                      />
                      {item}
                    </List.Item>
                  )}
                />
              </Card>
            )}

            {/* Analysis */}
            {selectedEntry.analysis && (
              <Card size="small" title="AI 分析" style={{ marginBottom: 12 }}>
                <Paragraph
                  style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: 13 }}
                >
                  {selectedEntry.analysis}
                </Paragraph>
              </Card>
            )}

            {/* Child attempt */}
            {selectedEntry.child_attempt && (
              <Card size="small" title="孩子解答" style={{ marginBottom: 12 }}>
                {selectedEntry.child_attempt_image_url && (
                  <div style={{ marginBottom: 8 }}>
                    <Image
                      src={selectedEntry.child_attempt_image_url}
                      alt="解答"
                      style={{ maxHeight: 150, borderRadius: 8 }}
                    />
                  </div>
                )}
                <Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                  {selectedEntry.child_attempt}
                </Paragraph>
              </Card>
            )}

            {/* 心得体会区域 */}
            <Divider />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text strong style={{ fontSize: 15 }}>心得体会</Text>
              {!addingEntryNote && (
                <Button
                  type="primary"
                  size="small"
                  icon={<PlusOutlined />}
                  onClick={() => setAddingEntryNote(true)}
                >
                  添加心得
                </Button>
              )}
            </div>

            {addingEntryNote && (
              <Card size="small" style={{ marginBottom: 12 }}>
                <Input
                  placeholder="心得标题"
                  value={entryNoteTitle}
                  onChange={(e) => setEntryNoteTitle(e.target.value)}
                  style={{ marginBottom: 8 }}
                />
                <Input.TextArea
                  placeholder="写下你的心得体会..."
                  value={entryNoteContent}
                  onChange={(e) => setEntryNoteContent(e.target.value)}
                  rows={3}
                  style={{ marginBottom: 8 }}
                />
                <Space>
                  <Button
                    type="primary"
                    size="small"
                    icon={<SaveOutlined />}
                    onClick={handleAddEntryNote}
                    disabled={!entryNoteTitle.trim() || !entryNoteContent.trim()}
                  >
                    保存
                  </Button>
                  <Button
                    size="small"
                    icon={<CloseOutlined />}
                    onClick={() => {
                      setAddingEntryNote(false);
                      setEntryNoteTitle('');
                      setEntryNoteContent('');
                    }}
                  >
                    取消
                  </Button>
                </Space>
              </Card>
            )}

            {entryNotesLoading ? (
              <Spin size="small" />
            ) : entryNotes.length > 0 ? (
              <List
                size="small"
                dataSource={entryNotes}
                renderItem={(note) => (
                  <List.Item
                    actions={
                      editingEntryNoteId === note.id
                        ? [
                            <Button
                              key="save"
                              type="link"
                              size="small"
                              icon={<SaveOutlined />}
                              onClick={() => handleUpdateEntryNote(note.id)}
                            />,
                            <Button
                              key="cancel"
                              type="link"
                              size="small"
                              icon={<CloseOutlined />}
                              onClick={() => setEditingEntryNoteId(null)}
                            />,
                          ]
                        : [
                            <Button
                              key="edit"
                              type="link"
                              size="small"
                              icon={<EditOutlined />}
                              onClick={() => {
                                setEditingEntryNoteId(note.id);
                                setEditEntryNoteTitle(note.title);
                                setEditEntryNoteContent(note.content);
                              }}
                            />,
                            <Popconfirm
                              key="del"
                              title="确定删除此心得？"
                              onConfirm={() => handleDeleteEntryNote(note.id)}
                            >
                              <Button
                                type="link"
                                danger
                                size="small"
                                icon={<DeleteOutlined />}
                              />
                            </Popconfirm>,
                          ]
                    }
                  >
                    {editingEntryNoteId === note.id ? (
                      <div style={{ width: '100%' }}>
                        <Input
                          value={editEntryNoteTitle}
                          onChange={(e) => setEditEntryNoteTitle(e.target.value)}
                          size="small"
                          style={{ marginBottom: 4 }}
                        />
                        <Input.TextArea
                          value={editEntryNoteContent}
                          onChange={(e) => setEditEntryNoteContent(e.target.value)}
                          rows={2}
                          size="small"
                        />
                      </div>
                    ) : (
                      <List.Item.Meta
                        title={note.title}
                        description={
                          <div>
                            <Paragraph
                              style={{ margin: 0, fontSize: 13, whiteSpace: 'pre-wrap' }}
                              ellipsis={{ rows: 3, expandable: true, symbol: '展开' }}
                            >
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
                description="暂无心得体会"
                style={{ margin: '12px 0' }}
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
