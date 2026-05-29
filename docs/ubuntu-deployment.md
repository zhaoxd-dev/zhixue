# 知学系统 Ubuntu 部署指南

本文档详细介绍如何在 Ubuntu 服务器上部署知学（ZhiXue）K-12 智能教学系统。

## 目录

1. [系统要求](#系统要求)
2. [环境准备](#环境准备)
3. [后端部署](#后端部署)
4. [前端部署](#前端部署)
5. [Admin 管理后台部署](#admin-管理后台部署可选)
6. [Nginx 配置](#nginx-配置)
7. [SSL/HTTPS](#sslhttps)
8. [进程管理](#进程管理)
9. [故障排查](#故障排查)
10. [维护更新](#维护更新)

---

## 系统要求

### 最低配置
- **OS**: Ubuntu 22.04 LTS 或更高版本
- **CPU**: 2 核
- **内存**: 4 GB RAM
- **磁盘**: 20 GB SSD
- **网络**: 公网 IP，开放 80/443 端口

### 推荐配置
- **CPU**: 4 核+
- **内存**: 8 GB RAM+
- **磁盘**: 50 GB SSD+

---

## 环境准备

### 1. 系统更新

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl wget build-essential git
```

### 2. 安装 Python 3.14

```bash
# 添加 deadsnakes PPA（提供最新 Python 版本）
sudo apt install -y software-properties-common
sudo add-apt-repository ppa:deadsnakes/ppa -y
sudo apt update

# 安装 Python 3.14
sudo apt install -y python3.14 python3.14-venv python3.14-dev python3.14-distutils

# 验证安装
python3.14 --version  # 应显示 Python 3.14.x

# 设置 python3.14 为默认（可选）
sudo update-alternatives --install /usr/bin/python3 python3 /usr/bin/python3.14 1
```

**可能错误：**
- `add-apt-repository: command not found` → 安装 `software-properties-common`
- `Could not find a distribution template for Ubuntu/jammy` → 使用 `sudo apt install python3.12` 替代

### 3. 安装 Node.js 20.x

```bash
# 使用 NodeSource 官方安装脚本
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# 验证安装
node --version   # v20.x.x
npm --version    # 10.x.x
```

**可能错误：**
- `curl: (6) Could not resolve host` → 检查 DNS 设置 `/etc/resolv.conf`

### 4. 安装 Nginx

```bash
sudo apt install -y nginx
sudo systemctl enable nginx
sudo systemctl start nginx

# 验证
sudo systemctl status nginx
```

### 5. 安装 PM2（进程管理）

```bash
sudo npm install -g pm2
pm2 --version
```

---

## 后端部署

### 1. 克隆代码

```bash
# 创建部署目录
sudo mkdir -p /var/www
cd /var/www

# 克隆代码（替换为你的仓库地址）
sudo git clone https://github.com/your-username/zhixue.git
# 或使用本地路径
# sudo cp -r /path/to/zhixue .

# 设置权限
sudo chown -R $USER:$USER /var/www/zhixue
```

### 2. 创建 Python 虚拟环境

```bash
cd /var/www/zhixue/backend

# 创建虚拟环境
python3.14 -m venv venv

# 激活虚拟环境
source venv/bin/activate

# 验证
which python  # 应显示 /var/www/zhixue/backend/venv/bin/python
```

**可能错误：**
- `The virtual environment was not created successfully` → 安装 `python3.14-venv` 包

### 3. 安装 Python 依赖

```bash
# 确保在虚拟环境中
source venv/bin/activate

# 安装依赖（Ubuntu 不需要 --only-binary）
pip install -r requirements.txt -i https://pypi.org/simple <<< 国内的源可能没有sync好

# 额外安装（如需要）
pip install aiosqlite bcrypt
```

**可能错误：**

| 错误 | 解决方法 |
|------|---------|
| `No module named 'pip'` | `sudo apt install python3-pip` |
| `Failed building wheel for xxx` | `sudo apt install python3-dev build-essential` |
| `pg_config not found` | `sudo apt install libpq-dev`（PostgreSQL 开发库）|
| `libffi not found` | `sudo apt install libffi-dev` |

### 4. 配置环境变量

```bash
cd /var/www/zhixue/backend

# 创建 .env 文件
cat > .env << 'EOF'
# 数据库配置（SQLite - 简单部署）
DATABASE_URL=sqlite+aiosqlite:///./zhixue_prod.db

# 数据库配置（PostgreSQL - 生产推荐）
# DATABASE_URL=postgresql+asyncpg://zhixue:your_password@localhost:5432/zhixue

# JWT 密钥（必须修改！）
SECRET_KEY=your-super-secret-key-change-this-in-production-$(date +%s)

# Redis（可选，用于缓存）
# REDIS_URL=redis://localhost:6379/0

# 邮件配置（可选，用于密码找回）
# SMTP_HOST=smtp.example.com
# SMTP_PORT=587
# SMTP_USER=noreply@example.com
# SMTP_PASSWORD=your_smtp_password

# LLM API Keys（可选，用于 AI 功能）
# DEEPSEEK_API_KEY=your_key
# OPENAI_API_KEY=your_key
EOF

# 设置权限（保护密钥）
chmod 600 .env
```

**⚠️ 重要：** 务必修改 `SECRET_KEY` 为随机字符串！

### 5. 初始化数据库

```bash
cd /var/www/zhixue/backend
source venv/bin/activate

# 方法1：直接运行一次，表会自动创建
python -c "
import asyncio
from app.core.database import engine, Base

async def init():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    print('Database initialized!')

asyncio.run(init())
"

# 方法2：使用 Alembic 迁移（如配置了 Alembic）
# alembic upgrade head
```

**可能错误：**
- `ModuleNotFoundError: No module named 'app'` → 确保在 `/var/www/zhixue/backend` 目录运行
- `sqlite3.OperationalError: unable to open database file` → 检查目录权限

### 6. 导入种子数据

```bash
cd /var/www/zhixue
source backend/venv/bin/activate

# 导入 K-12 知识点数据
python tools/seed_knowledge.py

# 或导入特定科目
python tools/seed_knowledge.py math
```

### 7. 创建管理员账号

```bash
cd /var/www/zhixue
source backend/venv/bin/activate

# 创建管理员（默认：admin / admin123456）
python tools/create_admin.py admin your_secure_password
```

---

## 进程管理

### 使用 Systemd 管理后端服务

```bash
# 创建服务文件
sudo tee /etc/systemd/system/zhixue-backend.service << 'EOF'
[Unit]
Description=ZhiXue Backend Service
After=network.target

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/var/www/zhixue/backend
Environment=PYTHONUNBUFFERED=1
Environment=PATH=/var/www/zhixue/backend/venv/bin
EnvironmentFile=/var/www/zhixue/backend/.env

# 使用 4 个工作进程
ExecStart=/var/www/zhixue/backend/venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4

Restart=always
RestartSec=5
StartLimitInterval=60s
StartLimitBurst=3

[Install]
WantedBy=multi-user.target
EOF

# 创建 www-data 用户（如不存在）
sudo id -u www-data &>/dev/null || sudo useradd -r -s /bin/false www-data

# 设置目录权限
sudo chown -R www-data:www-data /var/www/zhixue/backend
sudo chmod 750 /var/www/zhixue/backend
sudo chmod 640 /var/www/zhixue/backend/.env

# 上传目录需要写权限
sudo mkdir -p /var/www/zhixue/backend/uploads
sudo chown -R www-data:www-data /var/www/zhixue/backend/uploads
sudo chmod 755 /var/www/zhixue/backend/uploads

# 启动服务
sudo systemctl daemon-reload
sudo systemctl enable zhixue-backend
sudo systemctl start zhixue-backend

# 检查状态
sudo systemctl status zhixue-backend
```

**常用命令：**
```bash
# 查看日志
sudo journalctl -u zhixue-backend -f

# 重启服务
sudo systemctl restart zhixue-backend

# 停止服务
sudo systemctl stop zhixue-backend
```

---

## 前端部署

### 1. 构建前端（如存在 frontend 目录）

```bash
cd /var/www/zhixue/frontend

# 安装依赖
npm install

# 配置 API 地址（如需要）
# 编辑 .env.production
# VITE_API_BASE_URL=https://your-domain.com/api

# 构建
npm run build

# 构建产物在 dist/ 目录
ls -la dist/
```

**可能错误：**
- `npm ERR! code EACCES` → 不要以 root 运行 npm，使用 `sudo chown -R $(whoami) ~/.npm`
- `Cannot find module` → 删除 `node_modules` 重新安装 `rm -rf node_modules && npm install`

### 2. 配置 Nginx 服务前端

```bash
# 确保 dist 目录存在
ls /var/www/zhixue/frontend/dist
```

---

## Admin 管理后台部署（可选）

知学系统包含独立的管理后台，可选择以下方式部署：

### 方案1：独立子域名部署（推荐）

使用 `admin.zxsu.cn` 独立访问管理后台。

#### 1. 构建 Admin

```bash
cd /var/www/zhixue/admin

# 安装依赖
npm install

# 配置 API 地址
cat > .env.production << 'EOF'
VITE_API_BASE_URL=https://zxsu.cn/api
EOF

# 构建
npm run build

# 检查构建产物
ls -la dist/
```

#### 2. 配置 DNS（百度云）

**步骤：**

1. **登录百度云控制台**
   - 访问 https://console.bce.baidu.com/
   - 使用百度账号登录

2. **进入域名服务**
   - 顶部菜单：产品 → 域名与网站 → 域名服务
   - 或访问：https://console.bce.baidu.com/domain/

3. **找到域名**
   - 在域名列表中找到 `zxsu.cn`
   - 点击「解析」按钮

4. **添加解析记录**

   点击「添加记录」，填写以下信息：

   | 字段 | 值 |
   |------|-----|
   | 记录类型 | A |
   | 主机记录 | `admin` |
   | 解析线路 | 默认 |
   | 记录值 | 你的服务器公网 IP（如 `1.2.3.4`） |
   | TTL | 600（10分钟）|

5. **确认添加**
   - 点击「确认」保存

**验证 DNS 生效：**

```bash
# 等待 1-5 分钟后验证
dig admin.zxsu.cn +short
# 应返回你的服务器 IP
```

#### 3. 配置 Nginx

```bash
sudo tee /etc/nginx/sites-available/zhixue-admin << 'EOF'
# HTTP - 重定向到 HTTPS
server {
    listen 80;
    listen [::]:80;
    server_name admin.zxsu.cn;
    return 301 https://$server_name$request_uri;
}

# HTTPS
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name admin.zxsu.cn;

    ssl_certificate /etc/letsencrypt/live/zxsu.cn/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/zxsu.cn/privkey.pem;

    # 日志
    access_log /var/log/nginx/zhixue-admin-access.log;
    error_log /var/log/nginx/zhixue-admin-error.log;

    # 静态文件
    location / {
        root /var/www/zhixue/admin/dist;
        index index.html;
        try_files $uri $uri/ /index.html;
    }

    # API 转发到主站
    location /api/ {
        proxy_pass https://zxsu.cn/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF

sudo ln -sf /etc/nginx/sites-available/zhixue-admin /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

#### 4. 访问

浏览器访问：https://admin.zxsu.cn

---

### 方案2：路径方式部署（/admin/）

如果不想用子域名，可通过路径访问。

```bash
# 构建 admin
cd /var/www/zhixue/admin
npm install
npm run build

# 复制到 frontend/dist/admin/
mkdir -p /var/www/zhixue/frontend/dist/admin
cp -r dist/* /var/www/zhixue/frontend/dist/admin/
```

**Nginx 配置（添加到主站点配置）：**

```nginx
location /admin/ {
    alias /var/www/zhixue/admin/dist/;
    try_files $uri $uri/ /admin/index.html;
}
```

访问：https://zxsu.cn/admin/

---

### 方案3：暂不部署 Admin

如果 Admin 功能暂不需要，可只部署 frontend 和 backend。

---

## Nginx 配置

### 1. 创建站点配置

```bash
sudo tee /etc/nginx/sites-available/zhixue << 'EOF'
server {
    listen 80;
    server_name your-domain.com;  # 替换为你的域名
    client_max_body_size 50M;     # 允许上传大文件

    # 日志
    access_log /var/log/nginx/zhixue-access.log;
    error_log /var/log/nginx/zhixue-error.log;

    # 前端静态文件（如果部署前端到同一服务器）
    location / {
        root /var/www/zhixue/frontend/dist;
        index index.html;
        try_files $uri $uri/ /index.html;
    }

    # 后端 API
    location /api/ {
        proxy_pass http://localhost:8000/api/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        
        # 超时设置（AI 响应可能较慢）
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 300s;
    }

    # 上传文件
    location /uploads/ {
        alias /var/www/zhixue/backend/uploads/;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    # 健康检查
    location /health {
        proxy_pass http://localhost:8000/api/health;
        access_log off;
    }
}

# WebSocket 支持映射
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}
EOF
```

### 2. 启用站点

```bash
# 创建符号链接
sudo ln -sf /etc/nginx/sites-available/zhixue /etc/nginx/sites-enabled/

# 删除默认站点（可选）
sudo rm -f /etc/nginx/sites-enabled/default

# 测试配置
sudo nginx -t

# 重载 Nginx
sudo systemctl reload nginx
```

**可能错误：**
- `nginx: [emerg] duplicate upstream` → 检查是否有重复配置
- `nginx: [emerg] bind() to 0.0.0.0:80 failed` → 检查 80 端口是否被占用 `sudo ss -tlnp | grep :80`

---

## SSL/HTTPS

### 使用 Let's Encrypt 免费证书

```bash
# 安装 Certbot
sudo apt install -y certbot python3-certbot-nginx

# 申请证书（替换为你的域名）
sudo certbot --nginx -d your-domain.com

# 自动续期测试
sudo certbot renew --dry-run
```

**可能错误：**
- `Certbot failed to authenticate` → 确保域名解析正确，防火墙开放 80 端口
- `Too many failed authorizations` → 等待 1 小时后重试

---

## 故障排查

### 后端无法启动

```bash
# 1. 检查日志
sudo journalctl -u zhixue-backend -n 100 --no-pager

# 2. 手动测试启动
cd /var/www/zhixue/backend
source venv/bin/activate
uvicorn app.main:app --host 0.0.0.0 --port 8000

# 3. 检查端口占用
sudo ss -tlnp | grep :8000

# 4. 检查环境变量
cat /var/www/zhixue/backend/.env

# 5. 检查文件权限
ls -la /var/www/zhixue/backend/
```

### API 返回 502 Bad Gateway

```bash
# 检查后端是否运行
sudo systemctl status zhixue-backend

# 检查端口监听
curl http://localhost:8000/api/health

# 检查 Nginx 错误日志
sudo tail -f /var/log/nginx/zhixue-error.log
```

### 数据库连接错误

```bash
# SQLite 权限问题
sudo chown www-data:www-data /var/www/zhixue/backend/*.db
sudo chmod 664 /var/www/zhixue/backend/*.db

# PostgreSQL 连接问题
sudo -u postgres psql -c "\l"  # 检查数据库是否存在
sudo -u postgres psql -c "\du" # 检查用户权限
```

### 前端白屏/404

```bash
# 检查构建产物
ls -la /var/www/zhixue/frontend/dist/

# 检查 Nginx 配置路径
sudo nginx -t

# 检查错误日志
sudo tail -f /var/log/nginx/zhixue-error.log
```

---

## 维护更新

### 更新代码

```bash
cd /var/www/zhixue

# 拉取最新代码
git pull origin main

# 更新后端依赖
cd backend
source venv/bin/activate
pip install -r requirements.txt

# 重启服务
sudo systemctl restart zhixue-backend

# 更新前端（如需要）
cd ../frontend
npm install
npm run build
```

### 备份数据库

```bash
# SQLite 备份
cp /var/www/zhixue/backend/zhixue_prod.db /backup/zhixue_$(date +%Y%m%d_%H%M%S).db

# PostgreSQL 备份
pg_dump -h localhost -U zhixue zhixue > /backup/zhixue_$(date +%Y%m%d_%H%M%S).sql
```

### 监控资源使用

```bash
# 查看内存和 CPU
htop

# 查看磁盘空间
df -h

# 查看后端进程
ps aux | grep uvicorn

# 查看网络连接
ss -tlnp
```

---

## 安全建议

1. **修改默认密钥**：务必修改 `.env` 中的 `SECRET_KEY`
2. **防火墙设置**：只开放 22(SSH)、80(HTTP)、443(HTTPS)
3. **定期更新**：`sudo apt update && sudo apt upgrade`
4. **日志轮转**：配置 logrotate 防止日志占满磁盘
5. **数据库备份**：设置定时任务自动备份

```bash
# 设置每日自动备份（crontab）
crontab -e
# 添加：0 2 * * * cp /var/www/zhixue/backend/zhixue_prod.db /backup/zhixue_$(date +\%Y\%m\%d).db
```

---

## 完成部署

访问你的域名：`https://your-domain.com`

- 后端 API: `https://your-domain.com/api/`
- 管理后台: 使用 create_admin.py 创建的管理员账号登录

如有问题，检查各服务的日志定位错误。
