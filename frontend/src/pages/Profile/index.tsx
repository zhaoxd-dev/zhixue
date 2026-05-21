import { useEffect, useState } from 'react';
import {
  Card,
  Button,
  Form,
  Input,
  Select,
  Table,
  Space,
  Modal,
  Popconfirm,
  Tag,
  Typography,
  message,
} from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import { useChildStore } from '../../stores';
import { SUBJECTS, GRADE_LABELS } from '../../types';

const { Title } = Typography;

const subjectOptions = Object.entries(SUBJECTS).map(([value, label]) => ({
  value,
  label,
}));

const gradeOptions = Object.entries(GRADE_LABELS).map(([value, label]) => ({
  value: Number(value),
  label,
}));

export default function ProfilePage() {
  const { children, fetchChildren, createChild, updateChild, deleteChild } = 
    useChildStore();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchChildren();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    form.resetFields();
    form.setFieldsValue({ subjects: ['math', 'chinese', 'english'] });
    setModalOpen(true);
  };

  const openEdit = (record: any) => {
    setEditingId(record.id);
    form.setFieldsValue({
      name: record.name,
      grade: record.grade,
      subjects: record.subjects || [],
    });
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);
      if (editingId) {
        await updateChild(editingId, values);
        message.success('更新成功');
      } else {
        await createChild(values.name, values.grade, values.subjects);
        message.success('添加成功');
      }
      setModalOpen(false);
    } catch (err: any) {
      if (err.response) message.error(err.response?.data?.detail || '操作失败');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteChild(id);
      message.success('删除成功');
    } catch {
      message.error('删除失败');
    }
  };

  const columns = [
    { title: '姓名', dataIndex: 'name', key: 'name' },
    {
      title: '年级',
      dataIndex: 'grade',
      key: 'grade',
      render: (g: number) => GRADE_LABELS[g] || `${g}年级`,
    },
    {
      title: '学习科目',
      dataIndex: 'subjects',
      key: 'subjects',
      render: (subjects: string[]) =>
        subjects?.map((s) => (
          <Tag key={s} color="blue">
            {SUBJECTS[s] || s}
          </Tag>
        )),
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      key: 'created_at',
      render: (t: string) => new Date(t).toLocaleDateString(),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_: any, record: any) => (
        <Space>
          <Button
            type="link"
            icon={<EditOutlined />}
            onClick={() => openEdit(record)}
          >
            编辑
          </Button>
          <Popconfirm
            title="确定删除此孩子的档案吗？"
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
        <Title level={3} style={{ margin: 0 }}>
          孩子档案管理
        </Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          添加孩子
        </Button>
      </div>

      <Card>
        <Table
          dataSource={children}
          columns={columns}
          rowKey="id"
          pagination={false}
          locale={{ emptyText: '暂未添加孩子，请点击上方按钮添加' }}
        />
      </Card>

      <Modal
        title={editingId ? '编辑档案' : '添加孩子'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        confirmLoading={loading}
        okText="保存"
        cancelText="取消"
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item
            name="name"
            label="姓名"
            rules={[{ required: true, message: '请输入孩子姓名' }]}
          >
            <Input placeholder="请输入孩子姓名" />
          </Form.Item>
          <Form.Item
            name="grade"
            label="年级"
            rules={[{ required: true, message: '请选择年级' }]}
          >
            <Select options={gradeOptions} placeholder="请选择年级" />
          </Form.Item>
          <Form.Item
            name="subjects"
            label="学习科目"
            rules={[{ required: true, message: '请选择至少一个科目' }]}
          >
            <Select
              mode="multiple"
              options={subjectOptions}
              placeholder="请选择学习科目"
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
