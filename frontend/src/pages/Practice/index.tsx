import { useEffect, useState, useCallback } from 'react';
import {
  Card,
  Button,
  Table,
  Space,
  Select,
  Tag,
  Typography,
  message,
  Empty,
  Statistic,
  Row,
  Col,
  Progress,
  Modal,
  Input,
  Slider,
  InputNumber,
  Spin,
  Popconfirm,
  Tabs,
  Result,
} from 'antd';
import {
  ThunderboltOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  TrophyOutlined,
  DeleteOutlined,
  SendOutlined,
  StarOutlined,
  ReloadOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import { useChildStore } from '../../stores';
import { practiceService, errorBookService, modelsService } from '../../services';
import type {
  PracticeItem,
  PracticeStats,
  GradeResult,
  ErrorBookItem,
  LLMModel,
} from '../../types';
import { SUBJECTS } from '../../types';

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

export default function PracticePage() {
  const { activeChild } = useChildStore();

  // Error book entries for generation source
  const [errorEntries, setErrorEntries] = useState<ErrorBookItem[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);

  // Practice items
  const [practices, setPractices] = useState<PracticeItem[]>([]);
  const [loadingPractices, setLoadingPractices] = useState(false);

  // Stats
  const [stats, setStats] = useState<PracticeStats | null>(null);

  // Generation modal
  const [genModalOpen, setGenModalOpen] = useState(false);
  const [genErrorId, setGenErrorId] = useState<number | null>(null);
  const [genCount, setGenCount] = useState(3);
  const [genDifficulty, setGenDifficulty] = useState(3);
  const [generating, setGenerating] = useState(false);

  // Answer modal
  const [answerModalOpen, setAnswerModalOpen] = useState(false);
  const [currentPractice, setCurrentPractice] = useState<PracticeItem | null>(null);
  const [childAnswer, setChildAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [gradeResult, setGradeResult] = useState<GradeResult | null>(null);

  // Models
  const [models, setModels] = useState<LLMModel[]>([]);
  const [selectedModel, setSelectedModel] = useState<string | undefined>(undefined);

  // Filters
  const [filterAttempted, setFilterAttempted] = useState<boolean | undefined>(undefined);
  const [filterErrorBookId, setFilterErrorBookId] = useState<number | undefined>(undefined);
  const [activeTab, setActiveTab] = useState('practice');

  useEffect(() => {
    loadModels();
  }, []);

  useEffect(() => {
    if (activeChild) {
      loadAll();
    }
  }, [activeChild, filterAttempted, filterErrorBookId]);

  const loadModels = async () => {
    try {
      const res = await modelsService.list();
      setModels(res.models);
      if (res.default_model_id) setSelectedModel(res.default_model_id);
    } catch {
      // models not available
    }
  };

  const loadAll = useCallback(async () => {
    if (!activeChild) return;
    setLoadingPractices(true);
    setLoadingEntries(true);
    try {
      const [practiceData, errorData, statsData] = await Promise.all([
        practiceService.list({
          child_id: activeChild.id,
          error_book_id: filterErrorBookId,
          attempted: filterAttempted,
        }),
        errorBookService.list({ child_id: activeChild.id, limit: 100 }),
        practiceService.getStats(activeChild.id),
      ]);
      setPractices(practiceData);
      setErrorEntries(errorData);
      setStats(statsData);
    } catch {
      // API may not be ready
    } finally {
      setLoadingPractices(false);
      setLoadingEntries(false);
    }
  }, [activeChild, filterAttempted, filterErrorBookId]);

  // -------- Generate --------
  const openGenModal = (errorBookId: number) => {
    setGenErrorId(errorBookId ?? null);
    setGenCount(3);
    setGenDifficulty(3);
    setGenModalOpen(true);
  };

  const handleGenerate = async () => {
    if (!genErrorId) {
      message.warning('请选择一道错题');
      return;
    }
    setGenerating(true);
    try {
      const items = await practiceService.generate({
        error_book_id: genErrorId,
        count: genCount,
        difficulty: genDifficulty,
        model_id: selectedModel,
      });
      message.success(`已生成 ${items.length} 道练习题`);
      setGenModalOpen(false);
      loadAll();
    } catch {
      message.error('生成失败，请重试');
    } finally {
      setGenerating(false);
    }
  };

  // -------- Answer --------
  const openAnswerModal = (practice: PracticeItem) => {
    setCurrentPractice(practice);
    setChildAnswer(practice.child_answer || '');
    setGradeResult(null);
    setAnswerModalOpen(true);
  };

  const handleSubmitAnswer = async () => {
    if (!currentPractice || !childAnswer.trim()) {
      message.warning('请填写答案');
      return;
    }
    setSubmitting(true);
    try {
      const result = await practiceService.submitAnswer(currentPractice.id, {
        child_answer: childAnswer.trim(),
        model_id: selectedModel,
      });
      setGradeResult(result);
      loadAll();
    } catch {
      message.error('提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await practiceService.remove(id);
      message.success('已删除');
      loadAll();
    } catch {
      message.error('删除失败');
    }
  };

  // -------- Difficulty stars --------
  const DifficultyStars = ({ level }: { level: number }) => (
    <Space size={2}>
      {Array.from({ length: 5 }, (_, i) => (
        <StarOutlined
          key={i}
          style={{ color: i < level ? '#faad14' : '#d9d9d9', fontSize: 12 }}
        />
      ))}
    </Space>
  );

  // -------- Columns --------
  const columns = [
    {
      title: '题目',
      dataIndex: 'problem_content',
      key: 'problem_content',
      render: (content: string, record: PracticeItem) => (
        <a onClick={() => openAnswerModal(record)}>
          <Text ellipsis style={{ maxWidth: 340 }}>
            {content}
          </Text>
        </a>
      ),
    },
    {
      title: '难度',
      dataIndex: 'difficulty',
      key: 'difficulty',
      width: 120,
      render: (d: number) => <DifficultyStars level={d} />,
    },
    {
      title: '状态',
      key: 'status',
      width: 100,
      render: (_: unknown, record: PracticeItem) => {
        if (record.is_correct === true)
          return <Tag icon={<CheckCircleOutlined />} color="success">正确</Tag>;
        if (record.is_correct === false)
          return <Tag icon={<CloseCircleOutlined />} color="error">错误</Tag>;
        return <Tag>未作答</Tag>;
      },
    },
    {
      title: '作答时间',
      dataIndex: 'attempted_at',
      key: 'attempted_at',
      width: 130,
      render: (t: string | null) =>
        t ? new Date(t).toLocaleDateString('zh-CN') : <Text type="secondary">--</Text>,
    },
    {
      title: '操作',
      key: 'actions',
      width: 160,
      render: (_: unknown, record: PracticeItem) => (
        <Space>
          <Button
            type="link"
            size="small"
            icon={<SendOutlined />}
            onClick={() => openAnswerModal(record)}
          >
            {record.child_answer ? '查看' : '作答'}
          </Button>
          <Popconfirm title="确定删除？" onConfirm={() => handleDelete(record.id)}>
            <Button type="link" danger size="small" icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  // Error book source columns (for generation tab)
  const errorColumns = [
    {
      title: '题目',
      dataIndex: 'problem_content',
      key: 'problem_content',
      render: (content: string) => (
        <Text ellipsis style={{ maxWidth: 300 }}>
          {content || '(图片题目)'}
        </Text>
      ),
    },
    {
      title: '学科',
      dataIndex: 'subject',
      key: 'subject',
      width: 80,
      render: (s: string) => (s ? <Tag>{SUBJECTS[s] || s}</Tag> : '--'),
    },
    {
      title: '知识点',
      dataIndex: 'knowledge_point_titles',
      key: 'kp',
      width: 200,
      render: (titles: string[]) =>
        titles?.length > 0 ? (
          <Space wrap size={4}>
            {titles.slice(0, 2).map((t: string, i: number) => (
              <Tag key={i} color="geekblue" style={{ fontSize: 11 }}>
                {t}
              </Tag>
            ))}
            {titles.length > 2 && <Tag style={{ fontSize: 11 }}>+{titles.length - 2}</Tag>}
          </Space>
        ) : '--',
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      render: (_: unknown, record: ErrorBookItem) => (
        <Button
          type="primary"
          size="small"
          icon={<ThunderboltOutlined />}
          onClick={() => openGenModal(record.id)}
        >
          生成练习
        </Button>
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={3} style={{ margin: 0 }}>
          举一反三
        </Title>
        {models.length > 0 && (
          <Select
            value={selectedModel}
            onChange={setSelectedModel}
            style={{ width: 200 }}
            placeholder="选择AI模型"
            options={models.map((m) => ({ value: m.id, label: m.name }))}
          />
        )}
      </div>

      {/* Stats Cards */}
      {stats && (
        <Row gutter={16} style={{ marginBottom: 24 }}>
          <Col span={6}>
            <Card size="small">
              <Statistic
                title="已生成"
                value={stats.total_generated}
                prefix={<FileTextOutlined />}
              />
            </Card>
          </Col>
          <Col span={6}>
            <Card size="small">
              <Statistic
                title="已作答"
                value={stats.total_attempted}
                prefix={<SendOutlined />}
              />
            </Card>
          </Col>
          <Col span={6}>
            <Card size="small">
              <Statistic
                title="答对"
                value={stats.total_correct}
                valueStyle={{ color: '#52c41a' }}
                prefix={<CheckCircleOutlined />}
              />
            </Card>
          </Col>
          <Col span={6}>
            <Card size="small">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <TrophyOutlined style={{ fontSize: 24, color: '#6366f1' }} />
                <div style={{ flex: 1 }}>
                  <Text type="secondary" style={{ fontSize: 12 }}>正确率</Text>
                  <Progress
                    percent={Math.round(stats.accuracy_rate * 100)}
                    strokeColor="#6366f1"
                    size="small"
                  />
                </div>
              </div>
            </Card>
          </Col>
        </Row>
      )}

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'practice',
            label: '练习题列表',
            children: (
              <>
                {/* Filters */}
                <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
                  <Select
                    value={filterAttempted}
                    onChange={setFilterAttempted}
                    allowClear
                    placeholder="全部状态"
                    style={{ width: 130 }}
                    options={[
                      { value: true, label: '已作答' },
                      { value: false, label: '未作答' },
                    ]}
                  />
                  <Select
                    value={filterErrorBookId}
                    onChange={setFilterErrorBookId}
                    allowClear
                    placeholder="来源错题"
                    style={{ width: 240 }}
                    showSearch
                    optionFilterProp="label"
                    options={errorEntries.map((e) => ({
                      value: e.id,
                      label: `#${e.id} ${(e.problem_content || '图片题目').slice(0, 30)}`,
                    }))}
                  />
                  <Button icon={<ReloadOutlined />} onClick={loadAll}>
                    刷新
                  </Button>
                </div>
 
                <Card>
                  <Table
                    dataSource={practices}
                    columns={columns}
                    rowKey="id"
                    loading={loadingPractices}
                    pagination={{ pageSize: 20 }}
                    locale={{ emptyText: '暂无练习题，请从错题中生成' }}
                  />
                </Card>
              </>
            ),
          },
          {
            key: 'generate',
            label: '从错题生成',
            children: (
              <Card>
                <Table
                  dataSource={errorEntries}
                  columns={errorColumns}
                  rowKey="id"
                  loading={loadingEntries}
                  pagination={{ pageSize: 10 }}
                  locale={{ emptyText: '错题本为空，先在「作业解析」中添加题目' }}
                />
              </Card>
            ),
          },
        ]}
      />

      {/* Generate Modal */}
      <Modal
        title="生成练习题"
        open={genModalOpen}
        onCancel={() => setGenModalOpen(false)}
        onOk={handleGenerate}
        confirmLoading={generating}
        okText="开始生成"
      >
        <div style={{ marginBottom: 16 }}>
          <Text strong>来源错题: </Text>
          <Select
            value={genErrorId}
            onChange={setGenErrorId}
            style={{ width: '100%', marginTop: 8 }}
            placeholder="选择错题"
            showSearch
            optionFilterProp="label"
            options={errorEntries.map((e) => ({
              value: e.id,
              label: `#${e.id} ${(e.problem_content || '图片题目').slice(0, 50)}`,
            }))}
          />
        </div>
        <div style={{ marginBottom: 16 }}>
          <Text strong>生成数量: </Text>
          <InputNumber
            min={1}
            max={10}
            value={genCount}
            onChange={(v) => setGenCount(v || 3)}
            style={{ marginLeft: 8 }}
          />
          <Text type="secondary" style={{ marginLeft: 8 }}>道</Text>
        </div>
        <div>
          <Text strong>难度: </Text>
          <Slider
            min={1}
            max={5}
            value={genDifficulty}
            onChange={setGenDifficulty}
            marks={{ 1: '简单', 3: '适中', 5: '困难' }}
            style={{ marginTop: 8 }}
          />
        </div>
        {generating && (
          <div style={{ textAlign: 'center', padding: '16px 0' }}>
            <Spin tip="AI 正在出题..." />
          </div>
        )}
      </Modal>

      {/* Answer + Grade Modal */}
      <Modal
        title="练习作答"
        open={answerModalOpen}
        onCancel={() => {
          setAnswerModalOpen(false);
          setGradeResult(null);
        }}
        footer={null}
        width={650}
      >
        {currentPractice && (
          <div>
            {/* Problem content */}
            <Card size="small" style={{ marginBottom: 16 }}>
              <Text strong>题目: </Text>
              <Paragraph style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>
                {currentPractice.problem_content}
              </Paragraph>
              <div style={{ marginTop: 8 }}>
                <Text type="secondary">难度: </Text>
                <DifficultyStars level={currentPractice.difficulty} />
              </div>
            </Card>

            {/* Grade result */}
            {gradeResult ? (
              <div style={{ marginBottom: 16 }}>
                <Result
                  status={gradeResult.is_correct ? 'success' : 'warning'}
                  title={gradeResult.is_correct ? '回答正确！' : '还需要继续努力'}
                  subTitle={`得分: ${gradeResult.score}`}
                />
                <Card size="small" title="AI 点评" style={{ marginBottom: 12 }}>
                  <Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                    {gradeResult.feedback}
                  </Paragraph>
                </Card>
                {gradeResult.is_correct && gradeResult.correct_steps && (
                  <Card size="small" title="正解题步骤">
                    <Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                      {gradeResult.correct_steps}
                    </Paragraph>
                  </Card>
                )}
                <div style={{ textAlign: 'right', marginTop: 16 }}>
                  <Button onClick={() => { setAnswerModalOpen(false); setGradeResult(null); }}>
                    关闭
                  </Button>
                </div>
              </div>
            ) : currentPractice.child_answer && currentPractice.is_correct !== null ? (
              // Already answered - show previous result
              <div>
                <Card size="small" title="你的答案" style={{ marginBottom: 12 }}>
                  <Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                    {currentPractice.child_answer}
                  </Paragraph>
                </Card>
                <Tag
                  icon={currentPractice.is_correct ? <CheckCircleOutlined /> : <CloseCircleOutlined />}
                  color={currentPractice.is_correct ? 'success' : 'error'}
                  style={{ fontSize: 14, padding: '4px 12px', marginBottom: 12 }}
                >
                  {currentPractice.is_correct ? '回答正确' : '回答错误'}
                </Tag>
                {currentPractice.answer && (
                  <Card size="small" title="参考答案">
                    <Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                      {currentPractice.answer}
                    </Paragraph>
                  </Card>
                )}
                <div style={{ textAlign: 'right', marginTop: 16 }}>
                  <Button onClick={() => setAnswerModalOpen(false)}>关闭</Button>
                </div>
              </div>
            ) : (
              // Answering form
              <div>
                <Text strong>你的答案: </Text>
                <TextArea
                  value={childAnswer}
                  onChange={(e) => setChildAnswer(e.target.value)}
                  rows={4}
                  placeholder="在这里写下你的答案..."
                  style={{ marginTop: 8, marginBottom: 16 }}
                />
                <div style={{ textAlign: 'right' }}>
                  <Space>
                    <Button onClick={() => setAnswerModalOpen(false)}>取消</Button>
                    <Button
                      type="primary"
                      icon={<SendOutlined />}
                      onClick={handleSubmitAnswer}
                      loading={submitting}
                      disabled={!childAnswer.trim()}
                    >
                      提交答案
                    </Button>
                  </Space>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
