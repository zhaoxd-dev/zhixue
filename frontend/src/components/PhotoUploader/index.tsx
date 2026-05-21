import { useState } from 'react';
import { Upload, message, Image } from 'antd';
import { PlusOutlined, LoadingOutlined } from '@ant-design/icons';
import { uploadService } from '../../services';
import type { UploadFile } from 'antd';

interface PhotoUploaderProps {
  value?: string[];
  onChange?: (urls: string[]) => void;
  maxCount?: number;
  acceptVideo?: boolean;
}

export default function PhotoUploader({
  value = [],
  onChange,
  maxCount = 9,
  acceptVideo = false,
}: PhotoUploaderProps) {
  const [uploading, setUploading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');

  const fileList: UploadFile[] = value.map((url, idx) => ({
    uid: `${idx}`,
    name: url.split('/').pop() || `file-${idx}`,
    status: 'done',
    url,
  }));

  const handleUpload = async (options: any) => {
    const { file, onSuccess, onError } = options;
    setUploading(true);
    try {
      const isVideo = file.type.startsWith('video/');
      const res = isVideo
        ? await uploadService.uploadVideo(file)
        : await uploadService.uploadImage(file);
      const newUrls = [...value, res.url]
      onChange?.(newUrls);
      onSuccess(res);
      message.success('上传成功');
    } catch (err: any) {
      message.error(err.response?.data?.detail || '上传失败');
      onError?.(err);
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = (file: UploadFile) => {
    const newUrls = value.filter((url) => url !== file.url);
    onChange?.(newUrls);
  };

  const handlePreview = (file: UploadFile) => {
    if (file.url) {
      setPreviewUrl(file.url);
      setPreviewOpen(true);
    }
  };

  const accept = acceptVideo
    ? 'image/jpeg,image/png,image/gif,image/webp,video/mp4,video/quicktime,video/webm'
    : 'image/jpeg,image/png,image/gif,image/webp';

  return (
    <>
      <Upload
        listType="picture-card"
        fileList={fileList}
        customRequest={handleUpload}
        onRemove={handleRemove}
        onPreview={handlePreview}
        accept={accept}
        maxCount={maxCount}
        multiple
      >
        {value.length < maxCount && (
          <div>
            {uploading ? <LoadingOutlined /> : <PlusOutlined />}
            <div style={{ marginTop: 8, fontSize: 12 }}>
              {uploading ? '上传中...' : '上传图片'}
            </div>
          </div>
        )}
      </Upload>
      {previewOpen && (
        <Image 
          style={{ display: 'none' }}
          preview={{
            visible: previewOpen,
            onVisibleChange: setPreviewOpen,
            src: previewUrl,
          }}
        />
      )}
    </>
  );
}
