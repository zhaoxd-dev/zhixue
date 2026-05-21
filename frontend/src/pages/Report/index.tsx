import { useEffect, useState, useCallback } from 'react';
import {
  Card,
  Row,
  Col,
  Statistic,
  Typography,
  Select,
  Space,
  Empty,
  Tag,
  Progress,
  Spin,
  Alert,
  Table,
  Segmented,
} from 'antd';
import {
  BookOutlined,
  RobotOutlined,
  FormOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  TrophyOutlined,
  WarningOutlined,
  ThunderboltOutlined,
  RiseOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import { Line, Column, Pie, Radar } from '@ant-design/charts';
import { useChildStore } from '../../stores';
import { reportService, modelsService } from '../../services';
import { SUBJECTS, GRADE_LABELS } from '../../types';
import type {
  LearningReport,
  MasteryTrendPoint,
  LLMModel,
} from '../../types';

const { Title, Text, Paragraph } = Typography;

export default function ReportPage() {
  const { activeChild } = useChildStore();

  const [report, setReport] = useState<LearningReport | null>(null);
  const [trend, setTrend] = useState<MasteryTrendPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [period, setPeriod] = useState<string>('week');
  const [trendSubject, setTrendSubject] = useState<string | undefined>(undefined);

  // Models
  const [models, setModels] = useState<LLMModel[]>([]);
  const [selectedModel, setSelectedModel] = useState<string | undefined>(undefined);

  useEffect(() => {
    loadModels();
  }, []);

  useEffect(() => {
    if (activeChild) loadReport();
  }, [activeChild, period, selectedModel]);

  useEffect(() => {
    if (activeChild) loadTrend();
  }, [activeChild, trendSubject]);

  const loadModels = async () => {
    try {
      const res = await modelsService.list();
      setModels(res.models);
      if (res.default_model_id) setSelectedModel(res.default_model_id);
    } catch { /* ignore */ }
  };

  const loadReport = useCallback(async () => {
    if (!activeChild) return;
    setLoading(true);
    try {
      const data = await reportService.getReport({
        child_id: activeChild.id,
        period,
        model_id: selectedModel,
      });
      setReport(data);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [activeChild, period, selectedModel]);

  const loadTrend = useCallback(async () => {
    if (!activeChild) return;
    try {
      const data = await reportService.getTrend({
        child_id: activeChild.id,
        subject: trendSubject,
        days: 90,
      });
      setTrend(data);
    } catch { /* ignore */ }
  }, [activeChild, trendSubject]);

  if (!activeChild) {
    return (
      <div style={{ textAlign: 'center', paddingTop: 100 }}>
        <Empty description="请先在「孩子档案」中添加孩子信息" />
      </div>
    );
  }

  const periodLabel = period === 'week' ? '周' : '月';

  // —— Chart configs ————————————————————

  const dailyTrendData = (report?.daily_trend || []).flatMap((d) => [
    { date: d.date.slice(5), type: '学习记录', value: d.learning_records },
    { date: d.date.slice(5), type: '错题', value: d.homework },
    { date: d.date.slice(5), type: '练习', value: d.practice },
    { date: d.date.slice(5), type: 'AI辅导', value: d.tutor_messages },
  ]);

  const dailyColumnConfig = {
    data: dailyTrendData,
    xField: 'date',
    yField: 'value',
    colorField: 'type',
    stack: true,
    height: 280,
    legend: { position: 'top' as const },
    axis: {
      y: { title: '次数' },
    },
  };

  const subjectPieData = (report?.mastery.by_subject || []).map((s) => ({
    subject: s.subject_name,
    count: s.count,
  }));

  const subjectPieConfig = {
    data: subjectPieData,
    angleField: 'count',
    colorField: 'subject',
    height: 240,
    innerRadius: 0.5,
    label: {
      text: (d: { subject: string; count: number }) => `${d.subject}: ${d.count}`,
      position: 'outside' as const,
    },
    legend: { position: 'bottom' as const },
  };

  const radarData = (report?.mastery.by_subject || []).map((s) => ({
    subject: s.subject_name,
    mastery: s.avg_mastery,
  }));

  const radarConfig = {
    data: radarData,
    xField: 'subject',
    yField: 'mastery',
    height: 280,
    area: { style: { fillOpacity: 0.3 } },
    scale: { y: { domainMax: 100, domainMin: 0 } },
    axis: {
      y: { title: '掌握度 %' },
    },
  };

  const trendLineData = trend.map((t) => ({
    week: t.week_start.slice(5),
    mastery: t.avg_mastery,
    count: t.points_count,
  }));

  const trendLineConfig = {
    data: trendLineData,
    xField: 'week',
    yField: 'mastery',
    height: 280,
    point: { shapeField: 'circle', sizeField: 3 },
    scale: { y: { domainMax: 100, domainMin: 0 } },
    axis: {
      y: { title: '平均掌握度 %' },
    },
    style: { lineWidth: 2 },
  };

  // —— Subject mastery table columns ————————————————————
  
  const subjectColumns = [
    {
      title: '学科',
      dataIndex: 'subject_name',
      key: 'subject_name',
      width: 100,
      render: (name: string) => <Tag color="blue">{name}</Tag>,
    },
    {
      title: '知识点',
      dataIndex: 'count',
      key: 'count',
      width: 80,
      render: (v: number) => `${v} 个`,
    },
    {
      title: '平均掌握度',
      dataIndex: 'avg_mastery',
      key: 'avg_mastery',
      width: 180,
      render: (v: number) => (
        <Progress
          percent={Math.round(v)}
          size="small"
          strokeColor={v >= 80 ? '#52c41a' : v >= 50 ? '#faad14' : '#ff4d4f'}
        />
      ),
    },
    {
      title: '已掌握',
      dataIndex: 'mastered',
      key: 'mastered',
      width: 80,
      render: (v: number) => <Text style={{ color: '#52c41a' }}>{v}</Text>,
    },
    {
      title: '薄弱',
      dataIndex: 'struggling',
      key: 'struggling',
      width: 80,
      render: (v: number) => (
        <Text style={{ color: v > 0 ? '#ff4d4f' : undefined }}>{v}</Text>
      ),
    },
  ];

  return (
    <Spin spinning={loading}>
      <div>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <Title level={3} style={{ margin: 0 }}>
            学习报告
            {report && (
              <Text type="secondary" style={{ fontSize: 14, marginLeft: 12 }}>
                {report.child_name} · {GRADE_LABELS[report.grade]} · {periodLabel}报
              </Text>
            )}
          </Title>
          <Space>
            <Segmented
              value={period}
              onChange={(v) => setPeriod(v as string)}
              options={[
                { label: '周报', value: 'week' },
                { label: '月报', value: 'month' },
              ]}
            />
            {models.length > 0 && (
              <Select
                value={selectedModel}
                onChange={setSelectedModel}
                style={{ width: 180 }}
                placeholder="AI模型"
                allowClear
                options={models.map((m) => ({ value: m.id, label: m.name }))}
              />
            )}
          </Space>
        </div>

        {report && (
          <>
            {/* Activity Summary Cards */}
            <Row gutter={[12, 12]} style={{ marginBottom: 24 }}>
              <Col xs={12} sm={8} md={4}>
                <Card size="small">
                  <Statistic
                    title="学习记录"
                    value={report.activity.learning_records_count}
                    prefix={<BookOutlined />}
                    suffix="条"
                  />
                </Card>
              </Col>
              <Col xs={12} sm={8} md={4}>
                <Card size="small">
                  <Statistic
                    title="AI辅导"
                    value={report.activity.tutor_sessions_count}
                    prefix={<RobotOutlined />}
                    suffix="次"
                  />
                </Card>
              </Col>
              <Col xs={12} sm={8} md={4}>
                <Card size="small">
                  <Statistic
                    title="辅导消息"
                    value={report.activity.tutor_messages_count}
                    prefix={<FileTextOutlined />}
                    suffix="条"
                  />
                </Card>
              </Col>
              <Col xs={12} sm={8} md={4}>
                <Card size="small">
                  <Statistic
                    title="作业/错题"
                    value={report.activity.homework_count}
                    prefix={<FormOutlined />}
                    suffix="道"
                  />
                </Card>
              </Col>
              <Col xs={12} sm={8} md={4}>
                <Card size="small">
                  <Statistic
                    title="练习完成"
                    value={report.activity.practice_attempted}
                    prefix={<ThunderboltOutlined />}
                    suffix="道"
                  />
                </Card>
              </Col>
              <Col xs={12} sm={8} md={4}>
                <Card size="small">
                  <Statistic
                    title="练习正确"
                    value={report.activity.practice_correct}
                    valueStyle={{ color: '#52c41a' }}
                    prefix={<CheckCircleOutlined />}
                    suffix="道"
                  />
                </Card>
              </Col>
            </Row>

            {/* Charts Row 1: Daily trend + Subject pie */}
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col xs={24} lg={16}>
                <Card title={`每日活动趋势（近${period === 'week' ? '7' : '30'}天）`} size="small">
                  {dailyTrendData.length > 0 ? (
                    <Column {...dailyColumnConfig} />
                  ) : (
                    <Empty description="暂无活动数据" style={{ padding: '40px 0' }} />
                  )}
                </Card>
              </Col>
              <Col xs={24} lg={8}>
                <Card title="知识点学科分布" size="small">
                  {subjectPieData.length > 0 ? (
                    <Pie {...subjectPieConfig} />
                  ) : (
                    <Empty description="暂无数据" style={{ padding: '40px 0' }} />
                  )}
                </Card>
              </Col>
            </Row>

            {/* Charts Row 2: Radar + Mastery overview */}
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col xs={24} lg={8}>
                <Card title="各科掌握度雷达图" size="small">
                  {radarData.length > 0 ? (
                    <Radar {...radarConfig} />
                  ) : (
                    <Empty description="暂无数据" style={{ padding: '40px 0' }} />
                  )}
                </Card>
              </Col>
              <Col xs={24} lg={16}>
                <Card
                  title={
                    <Space>
                      知识掌握度概览
                      <Tag color="green">{report.mastery.mastered_count} 已掌握</Tag>
                      <Tag color="red">{report.mastery.struggling_count} 薄弱</Tag>
                    </Space>
                  }
                  size="small"
                  extra={
                    <Space>
                      <TrophyOutlined style={{ color: '#6366f1' }} />
                      <Text strong>平均 {report.mastery.avg_mastery}%</Text>
                    </Space>
                  }
                >
                  <Table
                    dataSource={report.mastery.by_subject}
                    columns={subjectColumns}
                    rowKey="subject"
                    pagination={false}
                    size="small"
                    locale={{ emptyText: '暂无掌握度数据' }}
                  />
                </Card>
              </Col>
            </Row>

            {/* Error Analysis + Mastery Trend */}
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col xs={24} lg={12}>
                <Card title={`错题分析（${periodLabel}）`} size="small">
                  <Row gutter={16}>
                    <Col span={8}>
                      <Statistic
                        title="新增错题"
                        value={report.errors.new_errors}
                        prefix={<CloseCircleOutlined />}
                        valueStyle={{ color: '#ff4d4f' }}
                      />
                    </Col>
                    <Col span={8}>
                      <Statistic
                        title={`${periodLabel}内解决`}
                        value={report.errors.resolved_in_period}
                        prefix={<CheckCircleOutlined />}
                        valueStyle={{ color: '#52c41a' }}
                      />
                    </Col>
                    <Col span={8}>
                      <Statistic
                        title="当前未解决"
                        value={report.errors.current_unresolved}
                        prefix={<WarningOutlined />}
                        valueStyle={{ color: '#faad14' }}
                      />
                    </Col>
                  </Row>
                  {report.errors.weak_knowledge_points.length > 0 && (
                    <div style={{ marginTop: 16 }}>
                      <Text strong style={{ fontSize: 13 }}>
                        <WarningOutlined style={{ color: '#fa8c16', marginRight: 4 }} />
                        薄弱知识点 TOP 5
                      </Text>
                      <div style={{ marginTop: 8 }}>
                        <Space wrap>
                          {report.errors.weak_knowledge_points.map((wp) => (
                            <Tag key={wp.knowledge_point_id} color="volcano">
                              {wp.title}
                              <Text type="secondary" style={{ fontSize: 11, marginLeft: 4 }}>
                                ({wp.error_count}次)
                              </Text>
                            </Tag>
                          ))}
                        </Space>
                      </div>
                    </div>
                  )}
                </Card>
              </Col>
              <Col xs={24} lg={12}>
                <Card
                  title="掌握度趋势"
                  size="small"
                  extra={
                    <Select
                      value={trendSubject}
                      onChange={setTrendSubject}
                      allowClear
                      placeholder="全部学科"
                      style={{ width: 120 }}
                      options={Object.entries(SUBJECTS).map(([k, v]) => ({
                        value: k,
                        label: v,
                      }))}
                    />
                  }
                >
                  {trendLineData.length > 0 ? (
                    <Line {...trendLineConfig} />
                  ) : (
                    <Empty
                      description="暂无趋势数据"
                      style={{ padding: '40px 0' }}
                      image={<RiseOutlined style={{ fontSize: 48, color: '#d9d9d9' }} />}
                    />
                  )}
                </Card>
              </Col>
            </Row>

            {/* AI Assessment */}
            {report.ai_assessment && (
              <Card
                title={
                  <Space>
                    <RobotOutlined style={{ color: '#6366f1' }} />
                    AI {periodLabel}评语
                  </Space>
                }
                size="small"
                style={{ marginBottom: 16 }}
              >
                <Alert
                  type="info"
                  showIcon={false}
                  description={
                    <Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: 14, lineHeight: 1.8 }}>
                      {report.ai_assessment}
                    </Paragraph>
                  }
                  style={{ background: '#f6f0ff', border: '1px solid #d3adf7' }}
                />
              </Card>
            )}
          </>
        )}

        {!report && !loading && (
          <Empty description="点击加载报告" style={{ paddingTop: 80 }} />
        )}
      </div>
    </Spin>
  );
}
