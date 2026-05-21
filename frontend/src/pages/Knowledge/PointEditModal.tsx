/**
 * PointEditModal - Create or edit a knowledge point (star/planet)
 */
import { useState, useEffect } from 'react';
import { Modal, Form, Input, Select, InputNumber, message } from 'antd';
import { knowledgeService } from '../../services';
import { SUBJECTS, GRADE_LABELS } from '../../types';
import type { KnowledgePoint } from '../../types';

const { TextArea } = Input;

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editingPoint?: KnowledgePoint | null;
  parentPoints: Array<{ id: number; title: string }>;
  defaultSubject?: string;
  defaultGrade?: number;
  allPoints: KnowledgePoint[]; // For building hierarchy path
}

export default function PointEditModal({
  open,
  onClose,
  onSuccess,
  editingPoint,
  parentPoints,
  defaultSubject,
  defaultGrade,
  allPoints = [],
}: Props) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  // If editingPoint has an id, it's edit mode; if it only has parent_id, it's create-child mode
  const isEdit = !!editingPoint && editingPoint.id;
  const isCreateChild = !!editingPoint && editingPoint.parent_id && editingPoint.id;

  // Build hierarchy path for a knowledge point (e.g., "数学 > 代数 > 一元方程")
  const buildHierarchyPath = (pointId: number): string => {
    const path: string[] = [];
    let currentId: number | null | undefined = pointId;
    const visited = new Set<number>();

    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const point = allPoints.find(p => p.id === currentId);
      if (!point) break;
      path.unshift(point.title);
      currentId = point.parent_id;
    }

    return path.join(' > ');
  };

  useEffect(() => {
    if (open) {
      if (isEdit && editingPoint) {
        // Edit existing point
        form.setFieldsValue({
          title: editingPoint.title,
          subject: editingPoint.subject,
          grade: editingPoint.grade,
          chapter: editingPoint.chapter || '',
          content: editingPoint.content || '',
          difficulty: editingPoint.difficulty,
          tags: editingPoint.tags?.join(', ') || '',
          parent_id: editingPoint.parent_id || undefined,
        });
      } else if (isCreateChild && editingPoint) {
        // Create child point with preset parent
        form.resetFields();
        form.setFieldValue('parent_id', editingPoint.parent_id);
        if (defaultSubject) form.setFieldValue('subject', defaultSubject);
        if (defaultGrade) form.setFieldValue('grade', defaultGrade);
        form.setFieldValue('difficulty', 1);
      } else {
        // Create new point
        form.resetFields();
        if (defaultSubject) form.setFieldValue('subject', defaultSubject);
        if (defaultGrade) form.setFieldValue('grade', defaultGrade);
        form.setFieldValue('difficulty', 1);
      }
    }
  }, [open, editingPoint, isEdit, isCreateChild, defaultSubject, defaultGrade, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);

      const data = {
        ...values,
        tags: values.tags
          ? values.tags.split(',').map((t: string) => t.trim()).filter(Boolean)
          : [],
        parent_id: values.parent_id || undefined,
        content: values.content || undefined,
        chapter: values.chapter || undefined,
        source: 'custom',
      };

      if (isEdit && editingPoint) {
        await knowledgeService.updatePoint(editingPoint.id, data);
        message.success('知识点已更新');
      } else {
        await knowledgeService.createPoint(data);
        message.success('新星球已创建');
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

  const getModalTitle = () => {
    if (isEdit) return '编辑星球';
    if (isCreateChild && editingPoint) {
      const parent = allPoints.find(p => p.id === editingPoint.parent_id);
      return `创建子星球 (父: ${parent?.title || '未知'})`;
    }
    return '创建新星球';
  };

  return (
    <Modal
      title={getModalTitle()}
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      confirmLoading={loading}
      width={520}
      okText={isEdit ? '更新' : '创建'}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
        <Form.Item
          label="名称"
          name="title"
          rules={[{ required: true, message: '请输入知识点名称' }]}
        >
          <Input placeholder="知识点名称" maxLength={200} />
        </Form.Item>

        <Form.Item
          label="科目"
          name="subject"
          rules={[{ required: true, message: '请选择科目' }]}
        >
          <Select
            placeholder="选择科目"
            options={Object.entries(SUBJECTS).map(([v, l]) => ({
              value: v,
              label: l,
            }))}
          />
        </Form.Item>

        <Form.Item
          label="年级"
          name="grade"
          rules={[{ required: true, message: '请选择年级' }]}
        >
          <Select
            placeholder="选择年级"
            options={Object.entries(GRADE_LABELS).map(([v, l]) => ({
              value: Number(v),
              label: l,
            }))}
          />
        </Form.Item>

        <Form.Item label="章节" name="chapter">
          <Input placeholder="所属章节（可选）" />
        </Form.Item>

        <Form.Item label="内容描述" name="content">
          <TextArea
            placeholder="知识点内容描述（可选）"
            rows={3}
          />
        </Form.Item>

        <Form.Item label="难度 (1-5)" name="difficulty">
          <InputNumber min={1} max={5} />
        </Form.Item>

        <Form.Item label="标签" name="tags">
          <Input placeholder="用逗号分隔，如：代数，方程，基础" />
        </Form.Item>

        <Form.Item label="父知识点（所属星球）" name="parent_id">
          <Select
            allowClear
            showSearch
            placeholder="选择父知识点（可选，支持多层级）"
            optionFilterProp="label"
            options={parentPoints.map(p => ({
              value: p.id,
              label: allPoints.length > 0 ? buildHierarchyPath(p.id) : p.title,
            }))}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
