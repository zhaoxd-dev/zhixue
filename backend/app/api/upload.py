from fastapi import APIRouter, UploadFile, File, HTTPException, Depends, status
from pydantic import BaseModel
from typing import Optional
from app.core.config import get_settings
from app.core.security import get_current_user_id, require_writable
import os
import uuid
import aiofiles
from datetime import datetime
from PIL import Image, ImageOps

router = APIRouter()

ALLOWED_IMAGE_EXTENSIONS = {"jpg", "jpeg", "png", "gif", "webp"}
ALLOWED_VIDEO_EXTENSIONS = {"mp4", "mov", "avi", "webm"}

MAX_IMAGE_SIZE = 20 * 1024 * 1024  # 20MB
MAX_VIDEO_SIZE = 100 * 1024 * 1024  # 100MB


def _get_file_extension(filename: str) -> str:
    """Extract lowercase file extension from filename."""
    if "." not in filename:
        return ""
    return filename.rsplit(".", 1)[1].lower()


async def _save_upload_file(
    file: UploadFile,
    sub_dir: str,
    allowed_extensions: set[str],
    max_size: int,
) -> dict:
    """
    Save an uploaded file to disk asynchronously.

    Returns dict with url and original filename.
    """
    settings = get_settings()

    # Validate filename exists
    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="文件名不能为空",
        )

    # Validate extension
    ext = _get_file_extension(file.filename)
    if ext not in allowed_extensions:
        allowed = ", ".join(sorted(allowed_extensions))
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"不支持的文件格式 `{ext}`，允许的格式: {allowed}",
        )

    # Read file content and validate size
    content = await file.read()
    if len(content) > max_size:
        max_mb = max_size // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"文件大小超过限制，最大允许 {max_mb}MB",
        )

    # Build save path: {UPLOAD_DIR}/{sub_dir}/{YYYY-MM}/{uuid}.{ext}
    date_folder = datetime.now().strftime("%Y-%m")
    unique_name = f"{uuid.uuid4().hex}.{ext}"
    relative_dir = os.path.join(sub_dir, date_folder)
    save_dir = os.path.join(settings.UPLOAD_DIR, relative_dir)

    os.makedirs(save_dir, exist_ok=True)

    save_path = os.path.join(save_dir, unique_name)

    # Write file asynchronously
    async with aiofiles.open(save_path, "wb") as f:
        await f.write(content)

    # Build URL path
    url = f"/uploads/{relative_dir}/{unique_name}".replace("\\", "/")

    return {"url": url, "filename": file.filename}


@router.post("/image")
async def upload_image(
    file: UploadFile = File(...),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """上传图片文件（支持 jpg, jpeg, png, gif, webp，最大 20MB）"""
    result = await _save_upload_file(
        file=file,
        sub_dir="images",
        allowed_extensions=ALLOWED_IMAGE_EXTENSIONS,
        max_size=MAX_IMAGE_SIZE,
    )
    return result


@router.post("/video")
async def upload_video(
    file: UploadFile = File(...),
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """上传视频文件（支持 mp4, mov, avi, webm，最大 100MB）"""
    result = await _save_upload_file(
        file=file,
        sub_dir="videos",
        allowed_extensions=ALLOWED_VIDEO_EXTENSIONS,
        max_size=MAX_VIDEO_SIZE,
    )
    return result


# ============ Image Crop ============

class BBox(BaseModel):
    x: float
    y: float
    width: float
    height: float


class CropImageRequest(BaseModel):
    image_url: str
    bbox: BBox


class CropImageResponse(BaseModel):
    url: str
    original_url: str


def _resolve_local_path(image_url: str) -> str:
    """将 /uploads/ URL 转为本地文件路径，校验存在性。"""
    settings = get_settings()
    if image_url.startswith("/uploads/"):
        rel = image_url[len("/uploads/"):]
        file_path = os.path.normpath(os.path.join(settings.UPLOAD_DIR, rel))
        if not os.path.isfile(file_path):
            raise HTTPException(status_code=404, detail="图片文件不存在")
        return file_path
    raise HTTPException(status_code=400, detail="仅支持本地已上传的图片")


def _clamp_bbox(bbox: BBox) -> BBox:
    """确保 bbox 坐标在 0-100 范围内。"""
    x = max(0, min(100, bbox.x))
    y = max(0, min(100, bbox.y))
    w = max(1, min(100 - x, bbox.width))
    h = max(1, min(100 - y, bbox.height))
    return BBox(x=x, y=y, width=w, height=h)


@router.post("/crop-image", response_model=CropImageResponse)
async def crop_image(
    req: CropImageRequest,
    user_id: int = Depends(get_current_user_id),
    _user=Depends(require_writable),
):
    """裁剪图片指定区域，返回裁剪后的图片 URL。"""
    import logging
    logger = logging.getLogger("upload.crop")
    logger.info(f"[crop-image] image_url={req.image_url}, bbox={req.bbox}")

    settings = get_settings()
    file_path = _resolve_local_path(req.image_url)

    try:
        img = Image.open(file_path)
        img = ImageOps.exif_transpose(img)  # Apply EXIF rotation so pixel data matches visual orientation
        img.load()  # Force load pixel data, releases file handle on Windows
    except Exception as e:
        logger.error(f"[crop-image] Failed to open image: {e}")
        raise HTTPException(status_code=500, detail=f"无法打开图片文件: {e}")

    bbox = _clamp_bbox(req.bbox)

    # Small margin to avoid cutting off content at edges
    margin = 3

    px_x = max(0, int(bbox.x / 100 * img.width) - margin)
    px_y = max(0, int(bbox.y / 100 * img.height) - margin)
    px_x2 = min(img.width, int((bbox.x + bbox.width) / 100 * img.width) + margin)
    px_y2 = min(img.height, int((bbox.y + bbox.height) / 100 * img.height) + margin)

    logger.info(f"[crop-image] img_size={img.size}, crop=({px_x},{px_y})->({px_x2},{px_y2})")

    if px_x2 - px_x < 50 or px_y2 - px_y < 50:
        raise HTTPException(status_code=400, detail="裁剪区域太小，至少需要 50x50 像素")

    cropped = img.crop((px_x, px_y, px_x2, px_y2))

    # 保存裁剪结果
    date_folder = datetime.now().strftime("%Y-%m")
    unique_name = f"{uuid.uuid4().hex}.jpg"
    relative_dir = os.path.join("images", date_folder)
    save_dir = os.path.join(settings.UPLOAD_DIR, relative_dir)
    os.makedirs(save_dir, exist_ok=True)
    save_path = os.path.join(save_dir, unique_name)
    cropped.save(save_path, format="JPEG", quality=90)

    url = f"/uploads/{relative_dir}/{unique_name}".replace("\\", "/")
    logger.info(f"[crop-image] Success: {url}")
    return CropImageResponse(url=url, original_url=req.image_url)
