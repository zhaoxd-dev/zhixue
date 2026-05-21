/**
 * RelationModal - Create or edit a knowledge relation (航路)
 */
import { useState, useEffect } from 'react';
import { Modal, Form, Select, Input, Button, Space, message, Divider } from 'antd';
import { PlusOutlined, DeleteOutlined, LinkOutlined } from '@ant-design/icons';
import { knowledgeService, errorBookService } from '../../services';
import { useChildStore } from '../../stores';
import type { KnowledgeRelation, ErrorBookItem } from '../../types';

const { TextArea } = Input;

const RELATION_TYPES = [
  { value: 'prerequisite', label: '前置知识（必须先学）', color: '#ff6b6b' },
  { value: 'extension', label: '扩展知识（深入学习）', color: '#4ecdc4' },
  { value: 'parallel', label: '平行知识（相关联）', color: '#45b7d1' },
];

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  fromPointId?: number;
  fromPointName?: string;
  toPointId?: number;
  toPointName?: string;
  existingRelation?: KnowledgeRelation;
  allPoints: Array<{ id: number; title: string }>;
}

export default function RelationModal({
  open,
  onClose,
  onSuccess,
  fromPointId,
  fromPointName,
  toPointId,
  toPointName,
  existingRelation,
  allPoints,
}: Props) {
  const { activeChild } = useChildStore();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [errorBooks, setErrorBooks] = useState<ErrorBookItem[]>([]);
  const [externalLinks, setExternalLinks] = useState<Array<{ url: string; title: string }>>([]);

  const isEdit = !!existingRelation;

  useEffect(() => {
    if (open) {
      if (existingRelation) {
        form.setFieldsValue({
          relation_type: existingRelation.relation_type,
          description: existingRelation.description || '',
          linked_error_book_ids: existingRelation.linked_error_book_ids || [],
        });
        setExternalLinks(existingRelation.external_links || []);
      } else {
        form.resetFields();
        if (fromPointId) form.setFieldValue('from_point_id', fromPointId);
        if (toPointId) form.setFieldValue('to_point_id', toPointId);
        form.setFieldValue('relation_type', 'prerequisite');
        setExternalLinks([]);
      }
      // Load error books for linking
      if (activeChild) {
        errorBookService
          .list({ child_id: activeChild.id, limit: 100 })
          .then(setErrorBooks)
          .catch(() => {});
      }
    }
  }, [open, existingRelation, fromPointId, toPointId, activeChild, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);

      if (isEdit && existingRelation) {
        await knowledgeService.updateRelation(existingRelation.id, {
          relation_type: values.relation_type,
          description: values.description || undefined,
          linked_error_book_ids: values.linked_error_book_ids?.length 
            ? values.linked_error_book_ids 
            : undefined,
          external_links: externalLinks.length ? externalLinks : undefined,
        });
        message.success('航路已更新');
      } else {
        await knowledgeService.createRelation({
          from_point_id: values.from_point_id,
          to_point_id: values.to_point_id,
          relation_type: values.relation_type,
          description: values.description || undefined,
          linked_error_book_ids: values.linked_error_book_ids?.length
            ? values.linked_error_book_ids
            : undefined,
          external_links: externalLinks.length ? externalLinks : undefined,
        });
        message.success('航路已创建');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      if (err?.response?.data?.detail) {
        message.error(err.response.data.detail);
      }
    } finally {
      setLoading(false);
    }
  };

  const addExternalLink = () => {
    setExternalLinks([...externalLinks, { url: '', title: '' }]);
  };

  const updateExternalLink = (index: number, field: 'url' | 'title', value: string) => {
    const updated = [...externalLinks];
    updated[index] = { ...updated[index], [field]: value };
    setExternalLinks(updated);
  };

  const removeExternalLink = (index: number) => {
    setExternalLinks(externalLinks.filter((_, i) => i !== index));
  };

  return (
    <Modal
      title={isEdit ? '编辑航路' : '建立航路'}
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      confirmLoading={loading}
      width={560}
      okText={isEdit ? '更新' : '创建'}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
        {!isEdit && (
          <>
            <Form.Item
              label="起点星球"
              name="from_point_id"
              rules={[{ required: true, message: '请选择起点' }]}
            >
              <Select
                showSearch
                placeholder="选择起点知识点"
                optionFilterProp="label"
                disabled={!!fromPointId}
                options={allPoints.map((p) => ({
                  value: p.id,
                  label: p.title,
                }))}
              />
            </Form.Item>
            <Form.Item
              label="终点星球"
              name="to_point_id"
              rules={[{ required: true, message: '请选择终点' }]}
            >
              <Select
                showSearch
                placeholder="选择终点知识点"
                optionFilterProp="label"
                disabled={!!toPointId}
                options={allPoints.map((p) => ({
                  value: p.id,
                  label: p.title,
                }))}
              />
            </Form.Item>
          </>
        )}

        {isEdit && (
          <div style={{ marginBottom: 16, color: '#999' }}>
            {fromPointName} → {toPointName}
          </div>
        )}

        <Form.Item
          label="航路类型"
          name="relation_type"
          rules={[{ required: true }]}
        >
          <Select options={RELATION_TYPES} />
        </Form.Item>

        <Form.Item label="描述" name="description">
          <TextArea
            placeholder="描述这两个知识点之间的关联..."
            rows={3}
            maxLength={500}
            showCount
          />
        </Form.Item>

        <Form.Item label="关联错题" name="linked_error_book_ids">
          <Select
            mode="multiple"
            placeholder="选择关联的错题"
            allowClear
            optionFilterProp="label"
            options={errorBooks.map((eb) => ({
              value: eb.id,
              label: `#${eb.id} ${(eb.problem_content || '').slice(0, 40)}`,
            }))}
          />
        </Form.Item>

        <Divider plain>外部链接</Divider>

        {externalLinks.map((link, idx) => (
          <Space key={idx} style={{ display: 'flex', marginBottom: 8 }} align="start">
            <Input
              placeholder="链接标题"
              value={link.title}
              onChange={(e) => updateExternalLink(idx, 'title', e.target.value)}
              style={{ width: 150 }}
            />
            <Input
              placeholder="URL"
              value={link.url}
              onChange={(e) => updateExternalLink(idx, 'url', e.target.value)}
              style={{ width: 250 }}
              prefix={<LinkOutlined />}
            />
            <Button
              type="text"
              danger
              icon={<DeleteOutlined />}
              onClick={() => removeExternalLink(idx)}
            />
          </Space>
        ))}

        <Button
          type="dashed"
          style={{ width: '100%' }}
          icon={<PlusOutlined />}
          size="small"
          onClick={addExternalLink}
        >
          + 添加外部链接
        </Button>
      </Form>
    </Modal>
  );
}
