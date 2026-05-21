import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Layout,
  List,
  Button,
  Input,
  Form,
  Modal,
  message,
  Spin,
  Select,
  Empty,
  Popconfirm,
  Avatar,
  Tooltip,
  Divider,
  Typography,
  Space,
  Tag,
} from 'antd';
import {
  PlusOutlined,
  SendOutlined,
  DeleteOutlined,
  RobotOutlined,
  UserOutlined,
  MessageOutlined,
  PictureOutlined,
  ExportOutlined,
  SaveOutlined,
  LoadingOutlined,
} from '@ant-design/icons';
import { useChildStore } from '../../stores';
import { tutorService, uploadService, homeworkService, modelsService } from '../../services';
import { SUBJECTS } from '../../types';
import type {  ChatSession,  ChatMessage,  LLMModel,  LLMProvider,  TutorSummary,  StreamChunk,} from '../../types';

const { Sider, Content } = Layout;
const { Text, Paragraph, Title } = Typography;
const { TextArea } = Input;

interface DisplayMessage {
  id: number | string;
  role: 'user' | 'assistant';
  content: string;
  media_urls?: string[];
  created_at: string;
  isStreaming?: boolean;
}

export default function TutorPage() {
  const { activeChild } = useChildStore();
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [loadingSessions, setloadingSessions] = useState(false);
  const [loadingMessages, setloadingMessages] = useState(false);
  const [subject, setSubject] = useState<string | undefined>(undefined);
  const [availableModels, setAvailableModels] = useState<LLMModel[]>([]);
  const [availableProviders, setAvailableProviders] = useState<LLMProvider[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<string | undefined>(undefined);
  const [selectedModel, setSelectedModel] = useState<string | undefined>(undefined);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Export to error book
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportSummarizing, setExportSummarizing] = useState(false);
  const [exportSaving, setExportSaving] = useState(false);
  const [exportSummary, setExportSummary] = useState<TutorSummary | null>(null);
  const [exportForm] = Form.useForm();

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (activeChild) loadSessions();
  }, [activeChild]);

  useEffect(() => {
    loadModels();
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const loadModels = async () => {
    try {
      const data = await modelsService.list();
      setAvailableModels(data.models);
      setAvailableProviders(data.providers);
      if (!selectedModel && data.default_model_id) {
        setSelectedModel(data.default_model_id);
        // Derive provider from default model id ("provider:model")
        const providerId = data.default_model_id.split(':')[0];
        setSelectedProvider(providerId);
      }
    } catch {
      // API may not be ready
    }
  };

  const loadSessions = async () => {
    if (!activeChild) return;
    setloadingSessions(true);
    try {
      const data = await tutorService.listSessions(activeChild.id);
      setSessions(data);
    } catch {
      // API may not be ready
    } finally {
      setloadingSessions(false);
    }
  };

  const loadSessionMessages = async (session: ChatSession) => {
    setActiveSession(session);
    setloadingMessages(true);
    try {
      const detail = await tutorService.getSession(session.id);
      setMessages(
        detail.messages.map((m: ChatMessage) => ({
          ...m,
          isStreaming: false,
        }))
      );
    } catch {
      message.error('加载对话失败');
    } finally {
      setloadingMessages(false);
    }
  };

  const handleNewSession = async () => {
    if (!activeChild) return;
    try {
      const session = await tutorService.createSession({
        child_id: activeChild.id,
        subject,
      });
      setSessions((prev) => [session, ...prev]);
      setActiveSession(session);
      setMessages([]);
    } catch {
      message.error('创建对话失败');
    }
  };

  const handleDeleteSession = async (sessionId: number) => {
    try {
      await tutorService.deleteSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSession?.id === sessionId) {
        setActiveSession(null);
        setMessages([]);
      }
      message.success('已删除');
    } catch {
      message.error('删除失败');
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length) return;
    try {
      const uploads = Array.from(files).map((f) => uploadService.uploadImage(f));
      const results = await Promise.all(uploads);
      setImageUrls((prev) => [...prev, ...results.map((r) => r.url)]);
    } catch {
      message.error('图片上传失败');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeImage = (idx: number) => {
    setImageUrls((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSend = async () => {
    if (!activeSession || (!inputText.trim() && imageUrls.length === 0)) return;
    if (sending) return;

    const userContent = inputText.trim();
    const userImages = [...imageUrls];
    setInputText('');
    setImageUrls([]);
    setSending(true);

    const userMsg: DisplayMessage = {
      id: `temp-user-${Date.now()}`,
      role: 'user',
      content: userContent,
      media_urls: userImages.length > 0 ? userImages : undefined,
      created_at: new Date().toISOString(),
    };

    const assistantMsg: DisplayMessage = {
      id: `temp-assistant-${Date.now()}`,
      role: 'assistant',
      content: '',
      created_at: new Date().toISOString(),
      isStreaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);

    try {
      await tutorService.chatStream(
        {
          session_id: activeSession.id,
          content: userContent,
          media_urls: userImages,
          model_id: selectedModel,
        },
        (chunk: StreamChunk) => {
          if (chunk.content) {
            setMessages((prev) => {
              const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (updated[lastIdx]?.role === 'assistant') {
                updated[lastIdx] = {
                  ...updated[lastIdx],
                  content: updated[lastIdx].content + chunk.content,
                };
              }
              return updated;
            });
          }
          if (chunk.done) {
            setMessages((prev) => {
              const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (updated[lastIdx]?.role === 'assistant') {
                updated[lastIdx] = {
                  ...updated[lastIdx],
                  isStreaming: false,
                  id: chunk.message_id || updated[lastIdx].id,
                };
              }
              return updated;
            });
            // Update session title in sidebar
            loadSessions();
          }
        },
        (err: Error) => {
          message.error(`AI 回复失败: ${err.message}`);
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsg.id));
        }
      );
    } catch {
      message.error('发送失败，请重试');
      setMessages((prev) => prev.filter((m) => m.id !== assistantMsg.id));
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Models filtered by selected provider
  const filteredModels = selectedProvider
    ? availableModels.filter((m) => m.provider_id === selectedProvider)
    : availableModels;

  const handleProviderChange = (providerId: string) => {
    setSelectedProvider(providerId);
    // Auto-select first model of the new provider
    const providerModels = availableModels.filter((m) => m.provider_id === providerId);
    if (providerModels.length > 0) {
      setSelectedModel(providerModels[0].id);
    } else {
      setSelectedModel(undefined);
    }
  };

  // Export to error book logic
  const handleOpenExport = async () => {
    if (!activeSession) return;
    setExportModalOpen(true);
    setExportSummarizing(true);
    setExportSummary(null);
    exportForm.resetFields();
    try {
      const summary = await tutorService.summarize(activeSession.id, selectedModel);
      setExportSummary(summary);
      exportForm.setFieldsValue({
        problem_content: summary.problem_content,
        stuck_points: summary.stuck_points,
        subject: summary.subject,
      });
    } catch {
      message.error('AI 摘要生成失败，请手动填写');
      exportForm.setFieldsValue({
        problem_content: '',
        stuck_points: '',
        subject: undefined,
      });
    } finally {
      setExportSummarizing(false);
    }
  };

  const handleSaveToErrorBook = async () => {
    if (!activeChild || !activeSession) return;
    try {
      const values = await exportForm.validateFields();
      setExportSaving(true);
      const imageUrlsFromSummary = exportSummary?.image_urls ?? [];
      await homeworkService.create({
        child_id: activeChild.id,
        problem_image_url: imageUrlsFromSummary.length > 0 ? imageUrlsFromSummary[0] : undefined,
        problem_content: values.problem_content,
        subject: values.subject,
      });
      message.success('已成功导入错题本！');
      setExportModalOpen(false);
      navigate('/errorbook');
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'errorFields' in err) return; // form validation
      message.error('保存失败，请重试');
    } finally {
      setExportSaving(false);
    }
  };

  if (!activeChild) {
    return (
      <div style={{ textAlign: 'center', paddingTop: 100 }}>
        <Empty description="请先在「孩子档案」中添加孩子信息" />
      </div>
    );
  }

  return (
    <Layout style={{ height: 'calc(100vh - 128px)', borderRadius: 12, overflow: 'hidden' }}>
      {/* Session sidebar */}
      <Sider
        width={280}
        style={{
          background: '#fafafa',
          borderRight: '1px solid #f0f0f0',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ padding: 16 }}>
          <Space direction="vertical" style={{ width: '100%' }} size={8}>
            {availableProviders.length > 0 && (
              <Select
                value={selectedProvider}
                onChange={handleProviderChange}
                placeholder="选择服务商"
                style={{ width: '100%' }}
                options={availableProviders.map((p) => ({
                  value: p.id,
                  label: p.name,
                }))}
              />
            )}
            {selectedProvider && filteredModels.length > 0 && (
              <Select
                value={selectedModel}
                onChange={setSelectedModel}
                placeholder="选择模型"
                style={{ width: '100%' }}
                options={filteredModels.map((m) => ({
                  value: m.id,
                  label: (
                    <span>
                      <span style={{ fontWeight: 500 }}>{m.name}</span>
                      {m.is_multimodal && (
                        <span style={{ color: '#999', fontSize: 11, marginLeft: 4 }}>
                          多模态
                        </span>
                      )}
                    </span>
                  ),
                }))}
              />
            )}
            <Select
              value={subject}
              onChange={setSubject}
              allowClear
              placeholder="选择学科（可选）"
              style={{ width: '100%' }}
              options={Object.entries(SUBJECTS).map(([k, v]) => ({ value: k, label: v }))}
            />
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={handleNewSession}
              block
            >
              新对话
            </Button>
          </Space>
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: '0 8px' }}>
          {loadingSessions ? (
            <div style={{ textAlign: 'center', padding: 20 }}>
              <Spin size="small" />
            </div>
          ) : sessions.length === 0 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="暂无对话"
              style={{ marginTop: 40 }}
            />
          ) : (
            <List
              dataSource={sessions}
              renderItem={(session) => (
                <List.Item
                  style={{
                    padding: '10px 12px',
                    cursor: 'pointer',
                    borderRadius: 8,
                    marginBottom: 4,
                    background:
                      activeSession?.id === session.id ? '#e6f4ff' : 'transparent',
                    border: 'none',
                  }}
                  onClick={() => loadSessionMessages(session)}
                  extra={
                    <Popconfirm
                      title="删除此对话？"
                      onConfirm={(e) => {
                        e?.stopPropagation();
                        handleDeleteSession(session.id);
                      }}
                      onCancel={(e) => e?.stopPropagation()}
                    >
                      <Button
                        type="text"
                        size="small"
                        icon={<DeleteOutlined />}
                        onClick={(e) => e.stopPropagation()}
                        danger
                      />
                    </Popconfirm>
                  }
                >
                  <List.Item.Meta
                    avatar={<MessageOutlined style={{ color: '#6366f1' }} />}
                    title={
                      <Text
                        ellipsis
                        style={{
                          fontSize: 13,
                          fontWeight: activeSession?.id === session.id ? 600 : 400,
                        }}
                      >
                        {session.title || '新对话'}
                      </Text>
                    }
                    description={
                      <Text type="secondary" style={{ fontSize: 11 }}>
                        {new Date(session.updated_at).toLocaleString('zh-CN')}
                        {session.message_count > 0 && ` · ${session.message_count} 条`}
                      </Text>
                    }
                  />
                </List.Item>
              )}
            />
          )}
        </div>
      </Sider>

      {/* Chat area */}
      <Content
        style={{
          display: 'flex',
          flexDirection: 'column',
          background: '#fff',
        }}
      >
        {!activeSession ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <RobotOutlined style={{ fontSize: 64, color: '#d9d9d9' }} />
            <Title level={4} type="secondary">
              AI 智能辅导
            </Title>
            <Text type="secondary">
              选择左侧对话或点击「新对话」开始提问
            </Text>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleNewSession}>
              开始新对话
            </Button>
          </div>
        ) : (
          <>
            {/* Session header bar */}
            <div
              style={{
                padding: '10px 20px',
                borderBottom: '1px solid #f0f0f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: '#fff',
                flexShrink: 0,
              }}
            >
              <Space>
                <MessageOutlined style={{ color: '#6366f1' }} />
                <Text strong style={{ fontSize: 14 }}>
                  {activeSession.title || '未命名对话'}
                </Text>
              </Space>
              <Tooltip title="将本次对话中的错题导入错题本">
                <Button
                  size="small"
                  icon={<ExportOutlined />}
                  onClick={handleOpenExport}
                  disabled={messages.length === 0}
                >
                  导入错题本
                </Button>
              </Tooltip>
            </div>

            {/* Messages area */}
            <div
              style={{
                flex: 1,
                overflow: 'auto',
                padding: '16px 24px',
              }}
            >
              {loadingMessages ? (
                <div style={{ textAlign: 'center', padding: 40 }}>
                  <Spin tip="加载对话..." />
                </div>
              ) : messages.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    padding: 60,
                  }}
                >
                  <RobotOutlined
                    style={{ fontSize: 48, color: '#d9d9d9', marginBottom: 16 }}
                  />
                  <Paragraph type="secondary">
                    你好！我是你的 AI 学习助手。有什么不懂的问题都可以问我哦！
                  </Paragraph>
                  <Paragraph type="secondary" style={{ fontSize: 12 }}>
                    我不会直接告诉你答案，而是会引导你一步一步思考 :)
                  </Paragraph>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    style={{
                      display: 'flex',
                      gap: 12,
                      marginBottom: 20,
                      flexDirection: msg.role === 'user' ? 'row-reverse' : 'row',
                    }}
                  >
                    <Avatar
                      size={36}
                      icon={msg.role === 'user' ? <UserOutlined /> : <RobotOutlined />}
                      style={{
                        backgroundColor:
                          msg.role === 'user' ? '#6366f1' : '#52c41a',
                        flexShrink: 0,
                      }}
                    />
                    <div
                      style={{
                        maxWidth: '70%',
                        padding: '10px 16px',
                        borderRadius: 12,
                        background: msg.role === 'user' ? '#6366f1' : '#f5f5f5',
                        color: msg.role === 'user' ? '#fff' : '#333',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        lineHeight: 1.7,
                        fontSize: 14,
                      }}
                    >
                      {msg.media_urls && msg.media_urls.length > 0 && (
                        <div style={{ marginBottom: 8 }}>
                          {msg.media_urls.map((url, idx) => (
                            <img
                              key={idx}
                              src={url}
                              alt=""
                              style={{
                                maxWidth: 200,
                                maxHeight: 150,
                                borderRadius: 8,
                                marginRight: 8,
                                cursor: 'pointer',
                              }}
                              onClick={() => window.open(url, '_blank')}
                            />
                          ))}
                        </div>
                      )}
                      {msg.content}
                      {msg.isStreaming && (
                        <LoadingOutlined
                          style={{ marginLeft: 4, fontSize: 14 }}
                        />
                      )}
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Image preview bar */}
            {imageUrls.length > 0 && (
                <div
                  style={{
                    padding: '8px 24px 0',
                    display: 'flex',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  {imageUrls.map((url, idx) => (
                    <div
                      key={idx}
                      style={{ position: 'relative', display: 'inline-block' }}
                    >
                      <img
                        src={url}
                        alt=""
                        style={{
                          width: 60,
                          height: 60,
                          objectFit: 'cover',
                          borderRadius: 8,
                          border: '1px solid #d9d9d9',
                        }}
                      />
                      <Button
                        type="text"
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={() => removeImage(idx)}
                        style={{
                          position: 'absolute',
                          top: -6,
                          right: -6,
                          background: '#fff',
                          borderRadius: '50%',
                          width: 20,
                          height: 20,
                          padding: 0,
                          fontSize: 10,
                          boxShadow: '0 1px 4px rgba(0,0,0,0.15)',
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Input area */}
              <div
                style={{
                    padding: '12px 24px 16px',
                    borderTop: '1px solid #f0f0f0',
                    background: '#fafafa',
                }}
              >
                <Space.Compact style={{ width: '100%', marginTop: imageUrls.length > 0 ? 12 : 0 }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    style={{ display: 'none' }}
                    onChange={handleImageUpload}
                  />
                  <Tooltip title="上传图片">
                    <Button
                      icon={<PictureOutlined />}
                      onClick={() => fileInputRef.current?.click()}
                      style={{ height: 'auto' }}
                    />
                  </Tooltip>
                  <TextArea
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="输入你的问题... (Shift+Enter 换行)"
                    autoSize={{ minRows: 1, maxRows: 4 }}
                    style={{ resize: 'none' }}
                    disabled={sending}
                  />
                  <Button
                    type="primary"
                    icon={<SendOutlined />}
                    onClick={handleSend}
                    loading={sending}
                    disabled={!inputText.trim() && imageUrls.length === 0}
                    style={{ height: 'auto' }}
                  >
                    发送
                  </Button>
                </Space.Compact>
                <Text
                  type="secondary"
                  style={{ fontSize: 11, marginTop: 4, display: 'block' }}
                >
                  AI 助手会引导你思考，不会直接给出答案
                  {selectedModel && availableModels.length > 0 && (
                    <span style={{ marginLeft: 8 }}>
                      · {availableProviders.find((p) => p.id === selectedProvider)?.name}
                      {' / '}
                      {availableModels.find((m) => m.id === selectedModel)?.name || selectedModel}
                    </span>
                  )}
                </Text>
            </div>
          </>
        )}
      </Content>

      {/* Export to error book modal */}
      <Modal
        open={exportModalOpen}
        title={
          <Space>
            <ExportOutlined />
            导入错题本
          </Space>
        }
        width={560}
        onCancel={() => setExportModalOpen(false)}
        footer={[
          <Button key="cancel" onClick={() => setExportModalOpen(false)}>
            取消
          </Button>,
          <Button
            key="save"
            type="primary"
            icon={<SaveOutlined />}
            loading={exportSaving}
            onClick={handleSaveToErrorBook}
          >
            保存到错题本
          </Button>,
        ]}
      >
        {exportSummarizing ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <Spin tip="AI 正在分析对话内容..." />
          </div>
        ) : (
          <>
            {exportSummary?.suggested_knowledge_points && exportSummary.suggested_knowledge_points.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  AI 建议关联知识点:
                </Text>
                <Space wrap style={{ marginTop: 4 }}>
                  {exportSummary.suggested_knowledge_points.map((kp, i) => (
                    <Tag key={i} color="blue">{kp}</Tag>
                  ))}
                </Space>
                <Divider style={{ margin: '12px 0' }} />
              </div>
            )}
            <Form form={exportForm} layout="vertical">
              <Form.Item
                name="subject"
                label="学科"
              >
                <Select
                  allowClear
                  placeholder="选择学科"
                  options={Object.entries(SUBJECTS).map(([k, v]) => ({ value: k, label: v }))}
                />
              </Form.Item>
              <Form.Item
                name="problem_content"
                label="题目内容"
                rules={[{ required: true, message: '请填写题目内容' }]}
              >
                <TextArea
                  rows={4}
                  placeholder="描述题目或问题内容..."
                />
              </Form.Item>
              <Form.Item
                name="stuck_points"
                label="卡点分析"
              >
                <TextArea
                  rows={3}
                  placeholder="描述哪里不理解或卡住了..."
                />
              </Form.Item>
            </Form>
          </>
        )}
      </Modal>
    </Layout>
  );
}
