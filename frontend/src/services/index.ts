import api from './api';
import type {
  LoginRequest,
  RegisterRequest,
  TokenResponse,
  User,
  Child,
  ChildCreate,
  ChildUpdate,
  KnowledgePoint,
  KnowledgePointDetail,
  KnowledgeRelation,
  KnowledgeGraph,
  Mastery,
  MasteryWithKnowledge,
  LearningRecord,
  LearningRecordCreate,
  ExtractResponse,
  UploadResponse,
  ChatSession,
  ChatSessionDetail,
  SessionCreateRequest,
  ChatRequest,
  ChatMessage,
  StreamChunk,
  ModelsResponse,
  HomeworkEntry,
  HomeworkCreate,
  HintResponse,
  ErrorBookStats,
  ErrorBookItem,
  KnowledgeSummaryItem,
  PracticeItem,
  GenerateRequest,
  GradeResult,
  PracticeStats,
  LearningReport,
  MasteryTrendPoint,
  SubjectDetail,
  StudyNote,
  StudyNoteCreate,
  StudyNoteUpdate,
  RecognizeImageResponse,
  KnowledgeRelationCreate,
  KnowledgeRelationUpdate,
  TutorSummary,
  KnowledgeQuickCreate,
} from '../types';

// ============ Auth ============

export const authService = {
  async register(data: RegisterRequest): Promise<User> {
    const res = await api.post('/auth/register', data);
    return res.data;
  },

  async login(data: LoginRequest): Promise<TokenResponse> {
    const formData = new URLSearchParams();
    formData.append('username', data.username);
    formData.append('password', data.password);
    const res = await api.post('/auth/login', formData, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    return res.data;
  },

  async getMe(): Promise<User> {
    const res = await api.get('/auth/me');
    return res.data;
  },
};

// ============ Children ============

export const childrenService = {
  async list(): Promise<Child[]> {
    const res = await api.get('/children/');
    return res.data;
  },

  async get(id: number): Promise<Child> {
    const res = await api.get(`/children/${id}`);
    return res.data;
  },

  async create(data: ChildCreate): Promise<Child> {
    const res = await api.post('/children/', data);
    return res.data;
  },

  async update(id: number, data: ChildUpdate): Promise<Child> {
    const res = await api.put(`/children/${id}`, data);
    return res.data;
  },

  async remove(id: number): Promise<void> {
    await api.delete(`/children/${id}`);
  },
};

// ============ Knowledge ============

export const knowledgeService = {
  async listPoints(params?: {
    subject?: string;
    grade?: number;
    chapter?: string;
  }): Promise<KnowledgePoint[]> {
    const res = await api.get('/knowledge/points', { params });
    return res.data;
  },

  async getPoint(id: number): Promise<KnowledgePointDetail> {
    const res = await api.get(`/knowledge/points/${id}`);
    return res.data;
  },

  async createPoint(data: Partial<KnowledgePoint>): Promise<KnowledgePoint> {
    const res = await api.post('/knowledge/points', data);
    return res.data;
  },

  async updatePoint(
    id: number,
    data: Partial<KnowledgePoint>
  ): Promise<KnowledgePoint> {
    const res = await api.put(`/knowledge/points/${id}`, data);
    return res.data;
  },

  async deletePoint(id: number): Promise<void> {
    await api.delete(`/knowledge/points/${id}`);
  },

  async mergePoints(source: number, target: number): Promise<{ message: string; source_id: number; target_id: number }> {
    const res = await api.post('/knowledge/points/merge', {
      source_id: source,
      target_id: target,
    });
    return res.data;
  },

  async movePoint(pointId: number, newParentId: number | null  ): Promise<{
    message: string; 
    point_id: number; 
    old_parent_id: number | null; 
    new_parent_id: number | null 
  }> {
    const res = await api.post('/knowledge/points/move', {
      point_id: pointId,
      new_parent_id: newParentId,
    });
    return res.data;
  },

  async getGraph(
    childId: number,
    params?: { subject?: string; grade?: number }
  ): Promise<KnowledgeGraph> {
    const res = await api.get(`/knowledge/graph/${childId}`, { params });
    return res.data;
  },

  async listRelations(pointId?: number): Promise<KnowledgeRelation[]> {
    const res = await api.get('/knowledge/relations', {
      params: pointId ? { point_id: pointId } : undefined,
    });
    return res.data;
  },

  async createRelation(data: KnowledgeRelationCreate): Promise<KnowledgeRelation> {
    const res = await api.post('/knowledge/relations', data);
    return res.data;
  },

  async updateRelation(id: number, data: KnowledgeRelationUpdate): Promise<KnowledgeRelation> {
    const res = await api.put(`/knowledge/relations/${id}`, data);
    return res.data;
  },

  async deleteRelation(id: number): Promise<void> {
    await api.delete(`/knowledge/relations/${id}`);
  },

  async recognizeImage(data: {
    image_url: string;
    subject?: string;
    model_id?: string;
  }): Promise<RecognizeImageResponse> {
    const res = await api.post('/knowledge/recognize-image', data);
    return res.data;
  },

  async exportXmind(childId: number, subject?: string, grade?: number): Promise<Blob> {
    const params: { subject?: string; grade?: number } = {};
    if (subject) params.subject = subject;
    if (grade) params.grade = grade;

    const res = await api.get(`/knowledge/export/xmind/${childId}`, {
      params: Object.keys(params).length ? params : undefined,
      responseType: 'blob',
    });
    return res.data;
  },

  async exportPdf(childId: number, subject?: string, grade?: number): Promise<Blob> {
    const params: { subject?: string; grade?: number } = {};
    if (subject) params.subject = subject;
    if (grade) params.grade = grade;

    const res = await api.get(`/knowledge/export/pdf/${childId}`, {
      params: Object.keys(params).length ? params : undefined,
      responseType: 'blob',
      timeout: 120000,
    });
    return res.data;
  },

  async updateMastery(data: {
    child_id: number;
    knowledge_point_id: number;
    mastery_level: number;
  }): Promise<Mastery> {
    const res = await api.put('/knowledge/mastery', data);
    return res.data;
  },

  async getMasteryList(
    childId: number,
    subject?: string
  ): Promise<MasteryWithKnowledge[]> {
    const res = await api.get(`/knowledge/mastery/${childId}`, {
      params: subject ? { subject } : undefined,
    });
    return res.data;
  },

  async quickCreate(data: KnowledgeQuickCreate): Promise<KnowledgePoint> {
    const res = await api.post('/knowledge/points/quick', data);
    return res.data;
  },
};

// ============ Upload ============

export const uploadService = {
  async uploadImage(file: File): Promise<UploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post('/upload/image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  async uploadVideo(file: File): Promise<UploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post('/upload/video', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });
    return res.data;
  },
};

// ============ Learning Records ============

export const learningService = {
  async list(params: {
    child_id: number;
    record_type?: string;
    limit?: number;
    offset?: number;
  }): Promise<LearningRecord[]> {
    const res = await api.get('/learning/', { params });
    return res.data;
  },

  async get(recordId: number): Promise<LearningRecord> {
    const res = await api.get(`/learning/${recordId}`);
    return res.data;
  },

  async create(data: LearningRecordCreate): Promise<LearningRecord> {
    const res = await api.post('/learning/', data);
    return res.data;
  },

  async update(
    recordId: number,
    data: Partial<LearningRecordCreate>
  ): Promise<LearningRecord> {
    const res = await api.put(`/learning/${recordId}`, data);
    return res.data;
  },

  async remove(recordId: number): Promise<void> {
    await api.delete(`/learning/${recordId}`);
  },

  async extractKnowledge(recordId: number): Promise<ExtractResponse> {
    const res = await api.post('/learning/extract-knowledge', {
      record_id: recordId,
    });
    return res.data;
  },
};

// ============ AI Tutor ============

export const tutorService = {
  async createSession(data: SessionCreateRequest): Promise<ChatSession> {
    const res = await api.post('/tutor/sessions', data);
    return res.data;
  },

  async listSessions(childId: number, limit = 20): Promise<ChatSession[]> {
    const res = await api.get('/tutor/sessions', {
      params: { child_id: childId, limit },
    });
    return res.data;
  },

  async getSession(sessionId: number): Promise<ChatSessionDetail> {
    const res = await api.get(`/tutor/sessions/${sessionId}`);
    return res.data;
  },

  async deleteSession(sessionId: number): Promise<void> {
    await api.delete(`/tutor/sessions/${sessionId}`);
  },

  async chat(data: ChatRequest): Promise<ChatMessage> {
    const res = await api.post('/tutor/chat', data);
    return res.data;
  },

  /**
   * Streaming chat via SSE. Returns an EventSource-like reader,
   * Calls onChunk for each streamed piece, onDone when complete.
   */
  async chatStream(
    data: ChatRequest & { model_id?: string },
    onChunk: (chunk: StreamChunk) => void,
    onError?: (err: Error) => void
  ): Promise<void> {
    const token = localStorage.getItem('token');
    const response = await fetch('/api/tutor/chat/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      const errText = await response.text();
      const err = new Error(errText || `HTTP ${response.status}`);
      onError?.(err);
      return;
    }

    const reader = response.body?.getReader();
    if (!reader) return;

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data: ')) continue;
        try {
          const chunk: StreamChunk = JSON.parse(trimmed.slice(6));
          onChunk(chunk);
        } catch {
          // skip malformed chunks
        }
      }
    }
  },

  async summarize(sessionId: number, modelId?: string): Promise<TutorSummary> {
    const res = await api.post(`/tutor/sessions/${sessionId}/summarize`, {
      model_id: modelId,
    });
    return res.data;
  },
};

// ============ Models ============

export const modelsService = {
  async list(): Promise<ModelsResponse> {
    const res = await api.get('/models/');
    return res.data;
  },
};

// ============ Homework ============

export const homeworkService = {
  async create(data: HomeworkCreate): Promise<HomeworkEntry> {
    const res = await api.post('/homework/', data);
    return res.data;
  },

  async list(params: {
    child_id: number;
    status?: string;
    subject?: string;
    limit: number;
    offset: number;
  }): Promise<HomeworkEntry[]> {
    const res = await api.get('/homework/', { params });
    return res.data;
  },

  async get(entryId: number): Promise<HomeworkEntry> {
    const res = await api.get(`/homework/${entryId}`);
    return res.data;
  },

  async remove(entryId: number): Promise<void> {
    await api.delete(`/homework/${entryId}`);
  },

  async analyze(entryId: number, modelId: string): Promise<HomeworkEntry> {
    const res = await api.post(`/homework/${entryId}/analyze`, {
      model_id: modelId,
    });
    return res.data;
  },

  async getHint(entryId: number, modelId: string): Promise<HintResponse> {
    const res = await api.post(`/homework/${entryId}/hint`, {
      model_id: modelId,
    });
    return res.data;
  },

  async submitAttempt(
    entryId: number,
    data: { child_attempt: string; child_attempt_image_url: string; model_id: string }
  ): Promise<HomeworkEntry> {
    const res = await api.post(`/homework/${entryId}/attempt`, data);
    return res.data;
  },

  async updateStatus(entryId: number, status: string): Promise<HomeworkEntry> {
    const res = await api.put(`/homework/${entryId}/status`, { status });
    return res.data;
  },

  async updateKnowledgePoints(entryId: number, kpIds: number[]): Promise<HomeworkEntry> {
    const res = await api.put(`/homework/${entryId}/knowledge-points`, {
      knowledge_point_ids: kpIds,
    });
    return res.data;
  },
};

// ============ Error Book ============

export const errorBookService = {
  async getStats(childId: number): Promise<ErrorBookStats> {
    const res = await api.get('/errorbook/stats', {
      params: { child_id: childId },
    });
    return res.data;
  },

  async list(params: {
    child_id: number;
    status?: string;
    subject?: string;
    limit?: number;
    offset?: number;
  }): Promise<ErrorBookItem[]> {
    const res = await api.get('/errorbook/', { params });
    return res.data;
  },

  async batchUpdateStatus(entryIds: number[], status: string): Promise<{ updated: number }> {
    const res = await api.post('/errorbook/batch-status', {
      entry_ids: entryIds,
      status,
    });
    return res.data;
  },

  async exportPdf(params: {
    child_id: number;
    entry_ids?: number[];
    subject?: string;
    status?: string;
    include_analysis?: boolean;
  }): Promise<Blob> {
    const res = await api.post('/errorbook/export/pdf', params, {
      responseType: 'blob',
      timeout: 120000,
    });
    return res.data;
  },

  async getKnowledgeSummary(childId: number): Promise<KnowledgeSummaryItem[]> {
    const res = await api.get('/errorbook/knowledge-summary', {
      params: { child_id: childId },
    });
    return res.data;
  },
};

// ============ Practice ============

export const practiceService = {
  async generate(data: GenerateRequest): Promise<PracticeItem[]> {
    const res = await api.post('/practice/generate', data);
    return res.data;
  },

  async list(params: {
    child_id: number;
    error_book_id?: number;
    attempted?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<PracticeItem[]> {
    const res = await api.get('/practice/', { params });
    return res.data;
  },

  async get(practiceId: number): Promise<PracticeItem> {
    const res = await api.get(`/practice/${practiceId}`);
    return res.data;
  },

  async submitAnswer(
    practiceId: number,
    data: { child_answer: string; model_id?: string }
  ): Promise<GradeResult> {
    const res = await api.post(`/practice/${practiceId}/answer`, data);
    return res.data;
  },

  async getStats(childId: number): Promise<PracticeStats> {
    const res = await api.get('/practice/stats', {
      params: { child_id: childId },
    });
    return res.data;
  },

  async remove(practiceId: number): Promise<void> {
    await api.delete(`/practice/${practiceId}`);
  },
};

// ============ Report ============

export const reportService = {
  async getReport(params: {
    child_id: number;
    period: string;
    model_id?: string;
  }): Promise<LearningReport> {
    const res = await api.get('/report/', { params });
    return res.data;
  },

  async getTrend(params: {
    child_id: number;
    subject?: string;
    days: number;
  }): Promise<MasteryTrendPoint[]> {
    const res = await api.get('/report/trend', { params });
    return res.data;
  },

  async getSubjectDetail(params: {
    child_id: number;
    subject: string;
    period?: string;
  }): Promise<SubjectDetail> {
    const res = await api.get('/report/subject-detail', { params });
    return res.data;
  },
};

// ============ Study Notes ============

export const notesService = {
  async list(params: {
    child_id: number;
    knowledge_point_id?: number;
    error_book_id?: number;
    limit?: number;
    offset?: number;
  }): Promise<StudyNote[]> {
    const res = await api.get('/notes/', { params });
    return res.data;
  },

  async get(noteId: number): Promise<StudyNote> {
    const res = await api.get(`/notes/${noteId}`);
    return res.data;
  },

  async create(data: StudyNoteCreate): Promise<StudyNote> {
    const res = await api.post('/notes/', data);
    return res.data;
  },

  async update(noteId: number, data: StudyNoteUpdate): Promise<StudyNote> {
    const res = await api.put(`/notes/${noteId}`, data);
    return res.data;
  },

  async remove(noteId: number): Promise<void> {
    await api.delete(`/notes/${noteId}`);
  },
};
