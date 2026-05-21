import { useEffect, useState } from 'react';
import {  Row,  Col,  Card,  Statistic,  Progress,  List,  Tag,  Empty,  Typography,  Space,} from 'antd';
import {
  BookOutlined,
  TrophyOutlined,
  ApartmentOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { useChildStore } from '../../stores';
import { knowledgeService } from '../../services';
import { SUBJECTS, GRADE_LABELS } from '../../types';
import type { MasteryWithKnowledge } from '../../types';

const { Title, Text } = Typography;

export default function DashboardPage() {
  const { activeChild } = useChildStore();
  const [masteryList, setMasteryList] = useState<MasteryWithKnowledge[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (activeChild) {
      loadMastery();
    }
  }, [activeChild]);

  const loadMastery = async () => {
    if (!activeChild) return;
    setLoading(true);
    try {
      const data = await knowledgeService.getMasteryList(activeChild.id);
      setMasteryList(data);
    } catch {
      // API may not be ready yet
    } finally {
      setLoading(false);
    }
  };

  if (!activeChild) {
    return (
      <div style={{ textAlign: 'center', paddingTop: 100 }}>
        <Empty description="请先在“孩子档案”中添加孩子信息" />
      </div>
    );
  }

  const avgMastery =
    masteryList.length > 0
      ? Math.round(
          masteryList.reduce((sum, m) => sum + m.mastery_level, 0) / masteryList.length
        )
      : 0;

  const masteredCount = masteryList.filter((m) => m.mastery_level >= 80).length;

  const subjectMastery = activeChild.subjects?.map((subject) => {
    const items = masteryList.filter(
      (m) => m.knowledge_point.subject === subject
    );
    const avg =
      items.length > 0
        ? Math.round(items.reduce((sum, m) => sum + m.mastery_level, 0) / items.length)
        : 0;
    return { subject, avg, count: items.length };
  }) || [];

  return (
    <div>
      <Title level={3}>
        {activeChild.name} 的学习概览
        <Text type="secondary" style={{ fontSize: 14, marginLeft: 12 }}>
          {GRADE_LABELS[activeChild.grade]}年级
        </Text>
      </Title>

      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="学习知识点"
              value={masteryList.length}
              prefix={<BookOutlined />}
              suffix="个"
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="已掌握"
              value={masteredCount}
              prefix={<TrophyOutlined />}
              suffix="个"
              valueStyle={{ color: '#52c41a' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="平均掌握度"
              value={avgMastery}
              prefix={<StarOutlined />}
              suffix="%"
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="学习科目"
              value={activeChild.subjects?.length || 0}
              prefix={<ApartmentOutlined />}
              suffix="科"
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          <Card title="各科掌握度" loading={loading}>
            {subjectMastery.length > 0 ? (
              <Space direction="vertical" style={{ width: '100%' }} size="middle">
                {subjectMastery.map(({ subject, avg, count }) => (
                  <div key={subject}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginBottom: 4,
                      }}
                    >
                      <Text>{SUBJECTS[subject] || subject}</Text>
                      <Text type="secondary">{count}个知识点</Text>
                    </div>
                    <Progress
                      percent={avg}
                      strokeColor={avg >= 80 ? '#52c41a' : avg >= 50 ? '#faad14' : '#ff4d4f'}
                    />
                  </div>
                ))}
              </Space>
            ) : (
              <Empty description="暂无学习记录" />
            )}
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card title="最近学习的知识点" loading={loading}>
            {masteryList.length > 0 ? (
              <List
                size="small"
                dataSource={masteryList.slice(0, 10)}
                renderItem={(item) => (
                  <List.Item
                    extra = {
                      <Progress
                        type="circle"
                        size={40}
                        percent={item.mastery_level}
                        strokeColor={
                          item.mastery_level >= 80
                            ? '#52c41a'
                            : item.mastery_level >= 50
                            ? '#faad14'
                            : '#ff4d4f'
                        }
                      />
                    }
                  >
                    <List.Item.Meta
                      title={item.knowledge_point.title}
                      description={
                        <Space>
                          <Tag color="blue">
                            {SUBJECTS[item.knowledge_point.subject] ||
                              item.knowledge_point.subject}
                          </Tag>
                          <Tag>{GRADE_LABELS[item.knowledge_point.grade]}</Tag>
                        </Space>
                      }
                    />
                  </List.Item>
                )}
              />
            ) : (
              <Empty description="暂无学习记录" />
            )}
          </Card>
        </Col>
      </Row>
    </div>
  );
}
