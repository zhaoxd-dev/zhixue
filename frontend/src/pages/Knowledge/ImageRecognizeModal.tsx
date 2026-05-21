/**
 * ImageRecognizeModal - Upload image and recognize knowledge points via AI
 */
import { useState } from 'react';
import {
  Modal,
  Upload,
  Select,
  Button,
  List,
  Tag,
  Space,
  Typography,
  message,
  Spin,
  Progress,
  Divider,
} from 'antd';
import {
  UploadOutlined,
  PlusOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  RocketOutlined,
} from '@ant-design/icons';
import { uploadService, knowledgeService } from '../../services';
import { SUBJECTS } from '../../types';
import type { RecognizedPoint } from '../../types';

const { Text } = Typography;

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  defaultSubject?: string;
  defaultGrade?: number;
}

export default function ImageRecognizeModal({
  open,
  onClose,
  onSuccess,
  defaultSubject,
  defaultGrade,
}: Props) {
  const [imageUrl, setImageUrl] = useState<string>('');
  const [subject, setSubject] = useState<string>(defaultSubject || '');
  const [recognizing, setRecognizing] = useState(false);
  const [recognized, setRecognized] = useState<RecognizedPoint[]>([]);
  const [creating, setCreating] = useState<Set<number>>(new Set());
  const [created, setCreated] = useState<Set<number>>(new Set());
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const res = await uploadService.uploadImage(file);
      setImageUrl(res.url);
      message.success('图片上传成功');
    } catch {
      message.error('上传失败');
    } finally {
      setUploading(false);
    }
    return false; // Prevent default upload behavior
  };

  const handleRecognize = async () => {
    if (!imageUrl) {
      message.warning('请先上传图片');
      return;
    }
    setRecognizing(true);
    setRecognized([]);
    try {
      const res = await knowledgeService.recognizeImage({
        image_url: imageUrl,
        subject: subject || undefined,
      });
      setRecognized(res.recognized);
      if (res.recognized.length === 0) {
        message.info('未识别到知识点，请尝试更清晰的图片');
      } else {
        const newCount = res.recognized.filter((r) => r.is_new).length;
        const existCount = res.recognized.length - newCount;
        message.success(`识别到 ${res.recognized.length} 个知识点（${existCount} 个已知，${newCount} 个新发现）`);
      }
    } catch {
      message.error('识别失败');
    } finally {
      setRecognizing(false);
    }
  };

  const handleCreatePoint = async (item: RecognizedPoint, index: number) => {
    if (!subject || !defaultGrade) {
      message.warning('请先选择科目');
      return;
    }
    setCreating((prev) => new Set([...prev, index]));
    try {
      await knowledgeService.createPoint({
        title: item.title,
        subject: subject,
        grade: defaultGrade || 7,
        difficulty: 1,
        source: 'extracted',
        tags: ['AI识别'],
      });
      setCreated((prev) => new Set([...prev, index]));
      message.success(`新星球「${item.title}」已创建`);
    } catch (err: any) {
      message.error(err.response?.data?.detail || '创建失败');
    } finally {
      setCreating((prev) => {
        const next = new Set(prev);
        next.delete(index);
        return next;
      });
    }
  };

  const handleBatchCreate = async () => {
    const newPoints = recognized
      .map((r, _index: number) => ({ ...r, _index }))
      .filter((r) => r.is_new && !created.has(r._index));

    if (newPoints.length === 0) {
      message.info('没有需要创建的新知识点');
      return;
    }

    for (const p of newPoints) {
      await handleCreatePoint(p, p._index);
    }
    onSuccess();
  };

  const handleClose = () => {
    setImageUrl('');
    setRecognized([]);
    setCreated(new Set());
    onClose();
  };

  return (
    <Modal
      title={
        <Space>
          <RocketOutlined />
          <span>图片识别知识点</span>
        </Space>
      }
      open={open}
      onCancel={handleClose}
      footer={null}
      width={640}
    >
      <div style={{ marginTop: 16 }}>
        {/* Upload area */}
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          <div style={{ display: 'flex', gap: 12 }}>
            <Upload
              beforeUpload={(file) => { handleUpload(file); return false; }}
              showUploadList={false}
              accept="image/*"
            >
              <Button icon={<UploadOutlined />} loading={uploading}>
                上传图片
              </Button>
            </Upload>
            <Select
              value={subject || undefined}
              onChange={setSubject}
              style={{ width: 120 }}
              placeholder="选择科目"
              allowClear
              options={Object.entries(SUBJECTS).map(([v, l]) => ({ value: v, label: l }))}
            />
            <Button
              type="primary"
              onClick={handleRecognize}
              loading={recognizing}
              disabled={!imageUrl}
            >
              开始识别
            </Button>
          </div>

          {/* Image preview */}
          {imageUrl && (
            <div style={{ textAlign: 'center', background: '#f5f5f5', padding: 8, borderRadius: 8 }}>
              <img
                src={imageUrl}
                alt="uploaded"
                style={{ maxWidth: '100%', maxHeight: 200, objectFit: 'contain' }}
              />
            </div>
          )}

          {recognizing && (
            <div style={{ textAlign: 'center', padding: 20 }}>
              <Spin tip="AI正在分析图片中的知识点..." />
            </div>
          )}

          {/* Recognition results */}
          {recognized.length > 0 && (
            <>
              <Divider>识别结果</Divider>
              <List
                size="small"
                dataSource={recognized}
                renderItem={(item, index) => (
                  <List.Item
                    actions={
                      item.is_new && !created.has(index)
                        ? [
                          <Button
                            key="create"
                            type="primary"
                            size="small"
                            icon={<PlusOutlined />}
                            loading={creating.has(index)}
                            onClick={() => handleCreatePoint(item, index)}
                          >
                            创建星球
                          </Button>,
                        ]
                        : undefined
                    }
                  >
                    <List.Item.Meta
                      avatar={
                        item.is_new ? (
                          created.has(index) ? (
                            <CheckCircleOutlined style={{ color: '#52c41a', fontSize: 18 }} />
                          ) : (
                            <ExclamationCircleOutlined style={{ color: '#faad14', fontSize: 18 }} />
                          )
                        ) : (
                          <CheckCircleOutlined style={{ color: '#1890ff', fontSize: 18 }} />
                        )
                      }
                      title={
                        <Space>
                          <Text>{item.title}</Text>
                          {item.is_new ? (
                            created.has(index) ? (
                              <Tag color="green">已创建</Tag>
                            ) : (
                              <Tag color="orange">新发现</Tag>
                            )
                          ) : (
                            <Tag color="blue">已存在</Tag>
                          )}
                        </Space>
                      }
                      description={
                        <Progress
                          percent={Math.round(item.confidence * 100)}
                          size="small"
                          format={(p) => `${p}%置信度`}
                          style={{ width: 180 }}
                        />
                      }
                    />
                  </List.Item>
                )}
              />

              {recognized.some((r, i) => r.is_new && !created.has(i)) && (
                <Button
                  type="primary"
                  block
                  icon={<RocketOutlined />}
                  onClick={handleBatchCreate}
                  style={{ marginTop: 12 }}
                >
                  一键创建所有新星球
                </Button>
              )}
            </>
          )}
        </Space>
      </div>
    </Modal>
  );
}
