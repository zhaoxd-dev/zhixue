import { useEffect, useState } from 'react';
import {
  Card,
  Button,
  Table,
  Space,
  Modal,
  Form,
  Input,
  Select,
  Tag,
  Typography,
  message,
  Empty,
  Popconfirm,
  Alert,
  Steps,
  Divider,
  Image,
} from 'antd';
import {
  PlusOutlined,
  DeleteOutlined,
  CameraOutlined,
  SearchOutlined,
  BulbOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  TrophyOutlined,
  RocketOutlined,
  EditOutlined,
} from '@ant-design/icons';
import { useChildStore } from '../../stores';
import { homeworkService, modelsService } from '../../services';
import { SUBJECTS, HOMEWORK_STATUS_LABELS } from '../../types';
import type {
  HomeworkEntry,
  HomeworkStatus,
  HintResponse,
  LLMModel,
} from '../../types';
import PhotoUploader from '../../components/PhotoUploader';

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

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

export default function HomeworkPage() {
  const { activeChild } = useChildStore();
  const [entries, setEntries] = useState<HomeworkEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selected, setSelected] = useState<HomeworkEntry | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [hintLoading, setHintLoading] = useState(false);
  const [hints, setHints] = useState<HintResponse[]>([]);
  const [filterStatus, setFilterStatus] = useState<string | undefined>(undefined);
  const [filterSubject, setFilterSubject] = useState<string | undefined>(undefined);
  const [form] = Form.useForm();
  const [submitLoading, setSubmitLoading] = useState(false);
  const [attemptOpen, setAttemptOpen] = useState(false);
  const [attemptForm] = Form.useForm();
  const [attemptLoading, setAttemptLoading] = useState(false);
  const [models, setModels] = useState<LLMModel[]>([]);
  const [selectedModel, setSelectedModel] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (activeChild) loadEntries();
  }, [activeChild, filterStatus, filterSubject]);

  useEffect(() => {
    modelsService.list().then((data) => {
      setModels(data.models);
      if (!selectedModel && data.default_model_id) {
        setSelectedModel(data.default_model_id);
      }
    }).catch(() => {});
  }, []);

  const loadEntries = async () => {
    if (!activeChild) return;
    setLoading(true);
    try {
      const data = await homeworkService.list({
        child_id: activeChild.id,
        status: filterStatus,
        subject: filterSubject,
        limit: 100,
        offset: 0,
      });
      setEntries(data);
    } catch {
      // API may not be ready
    } finally {
      setLoading(false);
    }
  };

  const openCreate = () => {
    form.resetFields();
    form.setFieldsValue({ problem_image_urls: [] });
    setCreateOpen(true);
  };

  const handleCreate = async () => {
    if (!activeChild) return;
    try {
      const values = await form.validateFields();
      const imgUrls: string[] = values.problem_image_urls || [];
      if (imgUrls.length === 0 && !values.problem_content) {
        message.warning('请上传题目照片或输入题目内容');
        return;
      }
      setSubmitLoading(true);
      const entry = await homeworkService.create({
        child_id: activeChild.id,
        problem_image_url: imgUrls[0] || '',
        problem_content: values.problem_content,
        subject: values.subject,
        model_id: selectedModel,
      });
      message.success('题目已上传，正在识别...');
      setCreateOpen(false);
      loadEntries();
      openDetail(entry);
    } catch (err: any) {
      if (err.response) message.error(err.response?.data?.detail || '提交失败');
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await homeworkService.remove(id);
      message.success('已删除');
      loadEntries();
      if (selected?.id === id) {
        setSelected(null);
        setDetailOpen(false);
      }
    } catch {
      message.error('删除失败');
    }
  };

  const openDetail = async (entry: HomeworkEntry) => {
    try {
      const detail = await homeworkService.get(entry.id);
      setSelected(detail);
      setHints([]);
      setDetailOpen(true);
    } catch {
      setSelected(entry);
      setHints([]);
      setDetailOpen(true);
    }
  };

  const handleAnalyze = async () => {
    if (!selected) return;
    setAnalyzing(true);
    try {
      const updated = await homeworkService.analyze(selected.id, selectedModel);
      setSelected(updated);
      message.success('分析完成');
      loadEntries();
    } catch (err: any) {
      message.error(err.response?.data?.detail || '分析失败');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGetHint = async () => {
    if (!selected) return;
    setHintLoading(true);
    try {
      const hint = await homeworkService.getHint(selected.id, selectedModel);
      setHints((prev) => [...prev, hint]);
      // Refresh selected entry to get updated analysis
      const updated = await homeworkService.get(selected.id);
      setSelected(updated);
    } catch (err: any) {
      message.error(err.response?.data?.detail || '获取提示失败');
    } finally {
      setHintLoading(false);
    }
  };

  const handleSubmitAttempt = async () => {
    if (!selected) return;
    try {
      const values = await attemptForm.validateFields();
      setAttemptLoading(true);
      const urls: string[] = values.attempt_images || [];
      const updated = await homeworkService.submitAttempt(selected.id, {
        child_attempt: values.child_attempt,
        child_attempt_image_url: urls[0],
        model_id: selectedModel,
      });
      setSelected(updated);
      setAttemptOpen(false);
      message.success('已提交解答，AI 正在分析');
      loadEntries();
    } catch (err: any) {
      if (err.response) message.error(err.response?.data?.detail || '提交失败');
    } finally {
      setAttemptLoading(false);
    }
  };

  const handleStatusChange = async (entryId: number, status: string) => {
    try {
      const updated = await homeworkService.updateStatus(entryId, status);
      setSelected(updated);
      message.success('状态已更新');
      loadEntries();
    } catch {
      message.error('更新失败');
    }
  };

  // Parse stuck_points from JSON string or plain text
  const parseStuckPoints = (sp?: string): string[] => {
    if (!sp) return [];
    try {
      const parsed = JSON.parse(sp);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // plain text
    }
    return sp.split('\n').filter((s) => s.trim());
  };

  // Parse analysis text and extract hints
  const parseHintsFromAnalysis = (analysis?: string): string[] => {
    if (!analysis) return [];
    const hintRegex = /--- 提示 \d+ ---\n([\s\S]*?)(?=--- 提示|\s*$)/g;
    let match;
    const foundHints: string[] = [];
    while ((match = hintRegex.exec(analysis)) !== null) {
      foundHints.push(match[1].trim());
    }
    return foundHints;
  };

  const statusOptions = Object.entries(HOMEWORK_STATUS_LABELS).map(([v, l]) => ({
    value: v,
    label: l,
  }));

  const columns = [
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (status: HomeworkStatus) => (
        <Tag icon={STATUS_ICONS[status]} color={STATUS_COLORS[status]}>
          {HOMEWORK_STATUS_LABELS[status]}
        </Tag>
      ),
    },
    {
      title: '题目',
      dataIndex: 'problem_content',
      key: 'problem_content',
      render: (content: string, record: HomeworkEntry) => (
        <a onClick={() => openDetail(record)}>
          {content ? (
            <Text ellipsis style={{ maxWidth: 300 }}>
              {content}
            </Text>
          ) : record.problem_image_url ? (
            <Space>
              <CameraOutlined />
              <Text type="secondary">图片题目</Text>
            </Space>
          ) : (
            <Text type="secondary">(无内容)</Text>
          )}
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
      title: '分析',
      dataIndex: 'analysis',
      key: 'analysis',
      width: 80,
      render: (a: string) =>
        a ? (
          <Tag color="green">已分析</Tag>
        ) : (
          <Text type="secondary">未分析</Text>
        ),
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 170,
      render: (t: string) => new Date(t).toLocaleString('zh-CN'),
    },
    {
      title: '操作',
      key: 'actions',
      width: 180,
      render: (_: unknown, record: HomeworkEntry) => (
        <Space>
          <Button
            type="link"
            icon={<SearchOutlined />}
            onClick={() => openDetail(record)}
          >
            查看
          </Button>
          <Popconfirm
            title="确定删除此题目吗？"
            onConfirm={() => handleDelete(record.id)}
          >
            <Button type="link" danger icon={<DeleteOutlined />}>
              删除
            </Button>
          </Popconfirm>
        </Space>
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

  const existingHints = selected ? parseHintsFromAnalysis(selected.analysis) : [];
  const stuckPoints = selected ? parseStuckPoints(selected.stuck_points) : [];

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
        }}
      >
        <Space align="center">
          <Title level={3} style={{ margin: 0 }}>
            作业解析
          </Title>
          <Select
            value={filterStatus}
            onChange={setFilterStatus}
            allowClear
            placeholder="全部状态"
            style={{ width: 120 }}
            options={statusOptions}
          />
          <Select
            value={filterSubject}
            onChange={setFilterSubject}
            allowClear
            placeholder="全部学科"
            style={{ width: 120 }}
            options={Object.entries(SUBJECTS).map(([k, v]) => ({ value: k, label: v }))}
          />
          {models.length > 0 && (
            <Select
              value={selectedModel}
              onChange={setSelectedModel}
              placeholder="AI 模型"
              style={{ width: 180 }}
              options={models.map((m) => ({
                value: m.id,
                label: `${m.name} (${m.provider_name})`,
              }))}
            />
          )}
        </Space>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          上传题目
        </Button>
      </div>

      <Card>
        <Table
          dataSource={entries}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 20 }}
          locale={{ emptyText: '暂无作业题目，点击上方「上传题目」开始' }}
        />
      </Card>

      {/* Create Modal */}
      <Modal
        title="上传作业题目"
        open={createOpen}
        onOk={handleCreate}
        onCancel={() => setCreateOpen(false)}
        confirmLoading={submitLoading}
        okText="提交"
        cancelText="取消"
        width={640}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item
            name="problem_image_urls"
            label="拍照上传题目"
            tooltip="拍下作业题目，AI 会自动识别文字内容"
          >
            <PhotoUploader maxCount={3} />
          </Form.Item>
          <Form.Item name="problem_content" label="或手动输入题目（可选）">
            <TextArea rows={3} placeholder="直接输入题目文字..." />
          </Form.Item>
          <Form.Item name="subject" label="学科（可选）">
            <Select
              allowClear
              placeholder="选择学科"
              options={Object.entries(SUBJECTS).map(([k, v]) => ({ value: k, label: v }))}
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* Detail Modal */}
      <Modal
        title="题目详情与解析"
        open={detailOpen}
        onCancel={() => setDetailOpen(false)}
        footer={null}
        width={800}
      >
        {selected && (
          <div>
            {/* Problem display */}
            <Card
              size="small"
              title="题目"
              style={{ marginBottom: 16 }}
              extra={
                selected.subject && (
                  <Tag>{SUBJECTS[selected.subject] || selected.subject}</Tag>
                )
              }
            >
              {selected.problem_image_url && (
                <div style={{ marginBottom: 12 }}>
                  <Image
                    src={selected.problem_image_url}
                    alt="题目图片"
                    style={{ maxHeight: 250, borderRadius: 8 }}
                  />
                </div>
              )}
              {selected.problem_content && (
                <Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                  {selected.problem_content}
                </Paragraph>
              )}
            </Card>

            {/* Status + Actions */}
            <Space style={{ marginBottom: 16 }} wrap>
              <Tag
                icon={STATUS_ICONS[selected.status]}
                color={STATUS_COLORS[selected.status]}
              >
                {HOMEWORK_STATUS_LABELS[selected.status]}
              </Tag>
              <Button
                type="primary"
                icon={<SearchOutlined />}
                loading={analyzing}
                onClick={handleAnalyze}
              >
                AI 分析
              </Button>
              <Button
                icon={<BulbOutlined />}
                loading={hintLoading}
                onClick={handleGetHint}
                disabled={!selected.analysis}
              >
                获取提示
              </Button>
              <Button
                icon={<EditOutlined />}
                onClick={() => {
                  attemptForm.resetFields();
                  setAttemptOpen(true);
                }}
              >
                提交解答
              </Button>
              {selected.status === 'unresolved' && (
                <Button
                  icon={<CheckCircleOutlined />}
                  onClick={() => handleStatusChange(selected.id, 'resolved')}
                >
                  标记已解决
                </Button>
              )}
              {selected.status === 'resolved' && (
                <Button
                  icon={<TrophyOutlined />}
                  onClick={() => handleStatusChange(selected.id, 'mastered')}
                >
                  标记已掌握
                </Button>
              )}
            </Space>

            {/* Analysis result */}
            {selected.analysis && (
              <Card
                size="small"
                title={
                  <Space>
                    <RocketOutlined style={{ color: '#6366f1' }} />
                    AI 分析结果
                  </Space>
                }
                style={{ marginBottom: 16 }}
              >
                <Paragraph style={{ whiteSpace: 'pre-wrap' }}>
                  {selected.analysis.split('--- 提示')[0].trim()}
                </Paragraph>
              </Card>
            )}

            {/* Stuck points */}
            {stuckPoints.length > 0 && (
              <Alert
                type="warning"
                showIcon
                icon={<ExclamationCircleOutlined />}
                message="可能卡住的地方"
                description={
                  <ul style={{ margin: '8px 0', paddingLeft: 20 }}>
                    {stuckPoints.map((sp, idx) => (
                      <li key={idx}>{sp}</li>
                    ))}
                  </ul>
                }
                style={{ marginBottom: 16 }}
              />
            )}

            {/* Progressive hints */}
            {(existingHints.length > 0 || hints.length > 0) && (
              <Card
                size="small"
                title={
                  <Space>
                    <BulbOutlined style={{ color: '#faad14' }} />
                    逐步提示
                  </Space>
                }
                style={{ marginBottom: 16 }}
              >
                <Steps
                  direction="vertical"
                  size="small"
                  current={Math.max(existingHints.length, hints.length) - 1}
                  items={[
                    ...existingHints.map((h, i) => ({
                      title: `提示 ${i + 1}`,
                      description: h,
                    })),
                    ...hints
                      .filter((h) => h.hint_number > existingHints.length)
                      .map((h) => ({
                        title: `提示 ${h.hint_number}`,
                        description: h.hint,
                      })),
                  ]}
                />
                {existingHints.length + hints.filter((h) => h.hint_number > existingHints.length).length < 5 && (
                  <Button
                    type="dashed"
                    icon={<BulbOutlined />}
                    loading={hintLoading}
                    onClick={handleGetHint}
                    style={{ marginTop: 12 }}
                    block
                  >
                    需要更多提示
                  </Button>
                )}
              </Card>
            )}

            {/* Child attempt */}
            {(selected.child_attempt || selected.child_attempt_image_url) && (
              <Card
                size="small"
                title="孩子的解答"
                style={{ marginBottom: 16 }}
              >
                {selected.child_attempt_image_url && (
                  <div style={{ marginBottom: 8 }}>
                    <Image
                      src={selected.child_attempt_image_url}
                      alt="解答图片"
                      style={{ maxHeight: 200, borderRadius: 8 }}
                    />
                  </div>
                )}
                {selected.child_attempt && (
                  <Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                    {selected.child_attempt}
                  </Paragraph>
                )}
              </Card>
            )}

            <Divider />
            <Text type="secondary" style={{ fontSize: 12 }}>
              创建时间：{new Date(selected.created_at).toLocaleString('zh-CN')}
              {selected.resolved_at &&
                  ` . 解决时间：${new Date(selected.resolved_at).toLocaleString('zh-CN')}`}
            </Text>
          </div>
        )}
      </Modal>

      {/* Submit Attempt Modal */}
      <Modal
        title="提交我的解答"
        open={attemptOpen}
        onOk={handleSubmitAttempt}
        onCancel={() => setAttemptOpen(false)}
        confirmLoading={attemptLoading}
        okText="提交"
        cancelText="取消"
        width={600}
      >
        <Form form={attemptForm} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item name="child_attempt" label="文字解答">
            <TextArea rows={4} placeholder="写下你的解题过程和答案..." />
          </Form.Item>
          <Form.Item name="attempt_images" label="或拍照上传解答">
            <PhotoUploader maxCount={3} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
