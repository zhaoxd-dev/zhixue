# ErrorBook PDF 导出功能修复说明

## 问题描述
用户点击"导出 PDF"按钮后超时失败，浏览器控制台显示：
```
PDF export error: AxiosError: timeout of 30000ms exceeded
```

## 根本原因
1. **Axios 默认超时太短**：全局 axios 实例的 timeout 设置为 30 秒
2. **Vite 代理超时**：Vite 开发服务器的代理没有设置超时时间
3. **PDF 生成可能耗时**：特别是包含多张图片时，需要下载和处理图片

**实际测试结果**：
- 后端 PDF 生成速度：**2 秒**（3 道错题，无图片）
- 问题出在前端请求超时配置

## 修复内容

### 1. 后端修复 (`backend/app/api/errorbook.py`)
- ✅ 修复 PDF 输出方式：`pdf_bytes = pdf.output()` 而不是 `pdf.output(buffer)`
- ✅ 支持选择性导出：添加 `entry_ids` 参数
- ✅ 图片下载超时：10 秒（已足够）

### 2. 前端服务层 (`frontend/src/services/index.ts`)
- ✅ **增加 PDF 导出超时**：从默认 30 秒增加到 **120 秒**（2 分钟）
  ```typescript
  const res = await api.post('/errorbook/export/pdf', params, {
    responseType: 'blob',
    timeout: 120000,  // PDF 生成可能需要较长时间，设置 2 分钟超时
  });
  ```

### 3. Vite 代理配置 (`frontend/vite.config.ts`)
- ✅ **增加代理超时**：设置为 **120 秒**（2 分钟）
  ```typescript
  proxy: {
    '/api': {
      target: 'http://localhost:8000',
      changeOrigin: true,
      timeout: 120000,  // 2 分钟超时，用于 PDF 导出等耗时操作
    },
  }
  ```

### 4. 前端页面 (`frontend/src/pages/ErrorBook/index.tsx`)
- ✅ 使用安全的 ASCII 文件名（时间戳格式）
- ✅ 延迟 DOM 清理（100ms）
- ✅ 添加详细的控制台日志
- ✅ 添加 Blob 大小验证

### 5. 文档更新
- ✅ 更新 `AGENTS.md` - ErrorBook PDF Export 章节
- ✅ 更新 `PDF_EXPORT_FIX.md` - 本文档

## 测试验证

### 后端测试（已通过）
```bash
# Python 脚本测试
PYTHONIOENCODING=utf-8 python test_pdf_export.py
# 结果：✓ PDF 导出成功（33KB，2 秒）

# curl 测试
curl -X POST http://localhost:8000/api/errorbook/export/pdf \
  -H "Authorization: Bearer <token>" \
  -d '{"child_id":2,"entry_ids":[4,5,6],"include_analysis":true}' \
  --output test.pdf
# 结果：✓ 200 OK，2.03 秒
```

### 前端测试步骤
**重要：需要重启前端开发服务器以应用新的 Vite 配置！**

1. **停止前端服务器**（如果正在运行）：Ctrl+C
2. **重启前端**：
   ```bash
   cd frontend
   npm run dev
   ```
3. 打开浏览器访问 http://localhost:3000
4. 登录系统
5. 进入错题本页面
6. **勾选要导出的错题**（至少 1 道）
7. 点击"导出 PDF (N)"按钮
8. 等待下载（应该在 2-10 秒内完成）
9. 检查浏览器下载目录

### 调试方法
如果仍然超时，请：
1. 打开浏览器开发者工具（F12）→ Console
2. 查看日志：
   - `Exporting PDF with params:` - 请求参数
   - `Received blob: ... size: XXX bytes` - 响应数据
   - `Triggering download: errorbook_...pdf` - 文件名
3. 检查 Network 标签：
   - 找到 `/api/errorbook/export/pdf` 请求
   - 查看请求耗时和响应状态
   - 如果超过 120 秒，可能需要进一步增加超时时间

## 性能优化建议

如果 PDF 导出仍然很慢，可以考虑：

1. **减少图片数量**：只导出必要的图片
2. **图片预处理**：在上传时就压缩图片
3. **异步生成**：改为后台任务，生成完成后通知用户下载
4. **分页导出**：一次导出少量错题，避免单个 PDF 过大

## 文件清单
- ✅ `backend/app/api/errorbook.py` - 后端 PDF 导出
- ✅ `frontend/src/services/index.ts` - **增加超时配置**
- ✅ `frontend/vite.config.ts` - **增加代理超时**
- ✅ `frontend/src/pages/ErrorBook/index.tsx` - 前端下载逻辑
- ✅ `AGENTS.md` - 文档更新
- ✅ `PDF_EXPORT_FIX.md` - 本文档

## 构建验证
- ✅ TypeScript 类型检查通过
- ✅ 生产构建成功

## 重要提醒
⚠️ **必须重启前端开发服务器**才能应用 `vite.config.ts` 的更改！

配置文件更改不会热重载，必须手动重启：
```bash
# 停止当前服务器（Ctrl+C）
cd frontend
npm run dev  # 重新启动
```
