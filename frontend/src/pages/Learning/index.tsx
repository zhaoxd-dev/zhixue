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
  Popconfirm,
  message,
  Empty,
  Tooltip,
  Badge,
  Spin,
  List,
  Progress,
} from 'antd';
import {
  PlusOutlined,
  DeleteOutlined,
  FileTextOutlined,
  CameraOutlined,
  VideoCameraOutlined,
  ReadOutlined,
  BulbOutlined,
  ExperimentOutlined,
} from '@ant-design/icons';
import { useChildStore } from '../../stores';
import { learningService } from '../../services';
import { RECORD_TYPE_LABELS } from '../../types';
import type {
  LearningRecord,
  RecordType,
  ExtractedKnowledge,
} from '../../types';
import PhotoUploader from '../../components/PhotoUploader';

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

const RECORD_TYPE_ICONS: Record<RecordType, React.ReactNode> = {
  note: <FileTextOutlined />,
  photo: <CameraOutlined />,
  video: <VideoCameraOutlined />,
  class_note: <ReadOutlined />,
};

const RECORD_TYPE_COLORS: Record<RecordType, string> = {
  note: 'blue',
  photo: 'green',
  video: 'purple',
  class_note: 'orange',
};

export default function LearningPage() {
  const { activeChild } = useChildStore();
  const [records, setRecords] = useState<LearningRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [detailModal, setDetailModal] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<LearningRecord | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractResult, setExtractResult] = useState<ExtractedKnowledge[]>([]);
  const [filterType, setFilterType] = useState<string | undefined>(undefined);
  const [form] = Form.useForm();
  const [submitLoading, setSubmitLoading] = useState(false);

  useEffect(() => {
    if (activeChild) loadRecords();
  }, [activeChild, filterType]);

  const loadRecords = async () => {
    if (!activeChild) return;
    setLoading(true);
    try {
      const data = await learningService.list({
        child_id: activeChild.id,
        record_type: filterType,
      });
      setRecords(data);
    } catch (err) {
      message.error('加载记录失败');
    } finally {
      setLoading(false);
    }
  };

  const openCreate = () => {
    form.resetFields();
    form.setFieldsValue({ record_type: 'note', media_urls: [] });
    setModalOpen(true);
  };

  const handleCreate = async () => {
    if (!activeChild) return;
    try {
      const values = await form.validateFields();
      setSubmitLoading(true);
      await learningService.create({
        child_id: activeChild.id,
        record_type: values.record_type,
        title: values.title,
        content: values.content,
        media_urls: values.media_urls || [],
      });
      message.success('学习记录已保存');
      setModalOpen(false);
      loadRecords();
    } catch (err: any) {
      if (err.response) message.error(err.response?.data?.detail || '保存失败');
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await learningService.remove(id);
      message.success('已删除');
      loadRecords();
    } catch {
      message.error('删除失败');
    }
  };

  const openDetail = (record: LearningRecord) => {
    setSelectedRecord(record);
    setExtractResult([]);
    setDetailModal(true);
  };

  const handleExtract = async () => {
    if (!selectedRecord) return;
    setExtracting(true);
    setExtractResult([]);
    try {
      const res = await learningService.extractKnowledge(selectedRecord.id);
      setExtractResult(res.extracted);
      message.success(`提取到 ${res.extracted.length} 个知识点`);
      loadRecords();
    } catch (err: any) {
      message.error(err.response?.data?.detail || 'AI 提取失败');
    } finally {
      setExtracting(false);
    }
  };

  const recordTypeOptions = Object.entries(RECORD_TYPE_LABELS).map(
    ([value, label]) => ({ value, label })
  );

  const columns = [
    {
      title: '类型',
      dataIndex: 'record_type',
      key: 'record_type',
      width: 120,
      render: (type: RecordType) => (
        <Tag color={RECORD_TYPE_COLORS[type]} icon={RECORD_TYPE_ICONS[type]}>
          {RECORD_TYPE_LABELS[type]}
        </Tag>
      ),
    },
    {
      title: '标题',
      dataIndex: 'title',
      key: 'title',
      render: (title: string, record: LearningRecord) => (
        <a onClick={() => openDetail(record)}>{title || '(无标题)'}</a>
      ),
    },
    {
      title: '内容摘要',
      dataIndex: 'content',
      key: 'content',
      ellipsis: true,
      render: (content: string) =>
        content ? (
          <Text ellipsis style={{ maxWidth: 300 }}>
            {content}
          </Text>
        ) : (
          <Text type="secondary">--</Text>
        ),
    },
    {
      title: '附件',
      dataIndex: 'media_urls',
      key: 'media_urls',
      width: 80,
      render: (urls: string[]) =>
        urls?.length > 0 ? (
          <Badge count={urls.length} size="small">
            <CameraOutlined style={{ fontSize: 18 }} />
          </Badge>
        ) : (
            '-'
        ),
    },
    {
      title: '知识点',
      dataIndex: 'extracted_knowledge_ids',
      key: 'knowledge',
      width: 90,
      render: (ids: number[]) =>
        ids?.length > 0 ? (
          <Tag color="geekblue">{ids.length} 个</Tag>
        ) : (
          <Text type="secondary">未提取</Text>
        ),
    },
    {
      title: '记录时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 170,
      render: (t: string) => new Date(t).toLocaleString('zh-CN'),
    },
    {
      title: '操作',
      key: 'actions',
      width: 180,
      render: (_: unknown, record: LearningRecord) => (
        <Space>
          <Tooltip title="AI 提取知识点">
            <Button
              type="link"
              icon={<BulbOutlined />}
              onClick={() => {
                openDetail(record);
                setTimeout(() => handleExtract(), 100);
              }}
            >
              提取
            </Button>
          </Tooltip>
          <Popconfirm
            title="确定删除此记录吗？"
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
            学习记录
          </Title>
          <Select
            value={filterType}
            onChange={setFilterType}
            allowClear
            placeholder="全部类型"
            style={{ width: 140 }}
            options={recordTypeOptions}
          />
        </Space>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          记录新内容
        </Button>
      </div>

      <Card>
        <Table
          dataSource={records}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 20 }}
          locale={{ emptyText: '暂无学习记录，点击上方按钮开始记录' }}
        />
      </Card>

      {/* 新增记录 Modal */}
      <Modal
        title="记录新的学习内容"
        open={modalOpen}
        onOk={handleCreate}
        onCancel={() => setModalOpen(false)}
        confirmLoading={submitLoading}
        okText="保存"
        cancelText="取消"
        width={640}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item
            name="record_type"
            label="记录类型"
            rules={[{ required: true, message: '请选择记录类型' }]}
          >
            <Select options={recordTypeOptions} />
          </Form.Item>
          <Form.Item name="title" label="标题">
            <Input placeholder="给这次学习记录起个名字（选填）" />
          </Form.Item>
          <Form.Item name="content" label="文字内容">
            <TextArea
              rows={4}
              placeholder="记录课堂内容、笔记、心得..."
            />
          </Form.Item>
          <Form.Item
            name="media_urls"
            label="上传照片/视频"
            tooltip="支持拍照上传课堂笔记、板书、教材内容等"
          >
            <PhotoUploader maxCount={9} acceptVideo />
          </Form.Item>
        </Form>
      </Modal>

      {/* 记录详情 + AI 提取 Modal */}
      <Modal
        title="学习记录详情"
        open={detailModal}
        onCancel={() => setDetailModal(false)}
        footer={[
          <Button key="close" onClick={() => setDetailModal(false)}>
            关闭
          </Button>,
          <Button
            key="extract"
            type="primary"
            icon={<ExperimentOutlined />}
            loading={extracting}
            onClick={handleExtract}
          >
            AI 提取知识点
          </Button>,
        ]}
        width={700}
      >
        {selectedRecord && (
          <div>
            <Space style={{ marginBottom: 16 }}>
              <Tag
                icon={RECORD_TYPE_ICONS[selectedRecord.record_type]}
                color={RECORD_TYPE_COLORS[selectedRecord.record_type]}
              >
                {RECORD_TYPE_LABELS[selectedRecord.record_type]}
              </Tag>
              <Text type="secondary">
                {new Date(selectedRecord.created_at).toLocaleString('zh-CN')}
              </Text>
            </Space>

            {selectedRecord.title && (
              <Title level={4}>{selectedRecord.title}</Title>
            )}

            {selectedRecord.content && (
              <Card size="small" style={{ marginBottom: 16 }}>
                <Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                  {selectedRecord.content}
                </Paragraph>
              </Card>
            )}

            {selectedRecord.media_urls?.length > 0 && (
              <Card
                size="small"
                title={`附件 (${selectedRecord.media_urls.length})`}
                style={{ marginBottom: 16 }}
              >
                <Space wrap>
                  {selectedRecord.media_urls.map((url, idx) =>
                    url.match(/\.(mp4|mov|webm|avi)$/i) ? (
                      <video
                        key={idx}
                        src={url}
                        controls
                        style={{
                          width: 200,
                          borderRadius: 8,
                        }}
                      />
                    ) : (
                      <img
                        key={idx}
                        src={url}
                        alt={`附件${idx + 1}`}
                        style={{
                          width: 120,
                          height: 120,
                          objectFit: 'cover',
                          borderRadius: 8,
                          cursor: 'pointer',
                        }}
                        onClick={() => window.open(url, '_blank')}
                      />
                    )
                  )}
                </Space>
              </Card>
            )}

            {/* AI 提取结果 */}
            {extracting && (
              <Card size="small" style={{ textAlign: 'center', padding: 24 }}>
                <Spin tip="AI 正在分析学习内容，提取知识点..." />
              </Card>
            )}

            {extractResult.length > 0 && (
              <Card
                size="small"
                title={
                  <Space>
                    <BulbOutlined style={{ color: '#faad14' }} />
                    AI 提取的知识点
                  </Space>
                }
              >
                <List
                  size="small"
                  dataSource={extractResult}
                  renderItem={(item) => (
                    <List.Item
                      extra={
                        <Space>
                          <Progress
                            type="circle"
                            percent={Math.round(item.confidence * 100)}
                            size={36}
                            strokeColor={
                              item.confidence >= 0.8
                                ? '#52c41a'
                                : item.confidence >= 0.5
                                ? '#faad14'
                                : '#ff4d4f'
                            }
                          />
                          {item.matched_point_id && (
                            <Tag color="green">已匹配</Tag>
                          )}
                        </Space>
                      }
                    >
                      <List.Item.Meta
                        title={item.title}
                        description={
                          item.matched_point_id
                            ? `匹配到知识点 #${item.matched_point_id}`
                            : '未匹配到现有知识点'
                        }
                      />
                    </List.Item>
                  )}
                />
              </Card>
            )}

            {selectedRecord.extracted_knowledge_ids?.length > 0 &&
                extractResult.length === 0 && (
                    <Card size="small">
                      <Text>
                        已关联 {selectedRecord.extracted_knowledge_ids.length} 个知识点
                      </Text>
                      <Space wrap style={{ marginTop: 8 }}>
                        {selectedRecord.extracted_knowledge_ids.map((id) => (
                          <Tag key={id} color="geekblue">
                            知识点 #{id}
                          </Tag>
                        ))}
                      </Space>
                    </Card>
                )}
          </div>
        )}
      </Modal>
    </div>
  );
}
