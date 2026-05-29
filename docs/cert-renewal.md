# Let's Encrypt 证书更新指南

本文档介绍 Let's Encrypt SSL 证书的手动更新流程，适用于 DNS 验证方式获取的证书。

## 证书信息

- **域名**: zxsu.cn
- **证书路径**: `/etc/letsencrypt/live/zxsu.cn/fullchain.pem`
- **私钥路径**: `/etc/letsencrypt/live/zxsu.cn/privkey.pem`
- **到期日期**: 2026-08-27
- **建议更新日期**: 2026-08-01（提前 26 天）

---

## 手动更新步骤

### 第一步：检查证书状态

```bash
# 查看证书信息
sudo certbot certificates

# 输出示例：
# Found the following certs:
#   Certificate Name: zxsu.cn
#     Domains: zxsu.cn
#     Expiry Date: 2026-08-27 12:00:00+00:00 (VALID: 89 days)
#     Certificate Path: /etc/letsencrypt/live/zxsu.cn/fullchain.pem
#     Private Key Path: /etc/letsencrypt/live/zxsu.cn/privkey.pem
```

---

### 第二步：开始更新证书

```bash
# 执行证书更新命令
sudo certbot certonly --manual --preferred-challenges dns -d zxsu.cn
```

---

### 第三步：添加 DNS TXT 记录

执行命令后会显示如下信息：

```
Please deploy a DNS TXT record under the name:

_acme-challenge.zxsu.cn.

with the following value:

xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

Before continuing, verify the TXT record has been deployed.
```

**在百度云 DNS 控制台操作：**

1. 登录百度云控制台：https://console.bce.baidu.com/
2. 进入「域名服务」→「域名管理」
3. 找到 zxsu.cn，点击「解析」
4. 添加记录：
   - **记录类型**: TXT
   - **主机记录**: `_acme-challenge`
   - **记录值**: （复制 Certbot 显示的 value）
   - **TTL**: 默认（600秒）

---

### 第四步：验证 DNS 生效

```bash
# 方法1：dig 查询
dig TXT _acme-challenge.zxsu.cn +short

# 应该返回："xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"

# 方法2：nslookup
nslookup -type=TXT _acme-challenge.zxsu.cn

# 方法3：在线工具
# 访问 https://toolbox.googleapps.com/apps/dig/#TXT/_acme-challenge.zxsu.cn
```

**注意**：DNS 生效需要 1-5 分钟，请耐心等待。

---

### 第五步：完成证书更新

确认 DNS 生效后，在服务器按 **Enter** 继续。

```
Press Enter to Continue

Successfully received certificate.
Certificate is saved at: /etc/letsencrypt/live/zxsu.cn/fullchain.pem
Key is saved at:         /etc/letsencrypt/live/zxsu.cn/privkey.pem
This certificate expires on 2026-XX-XX.
```

---

### 第六步：重启 Nginx

```bash
# 测试 Nginx 配置
sudo nginx -t

# 重载 Nginx（使用新证书）
sudo systemctl reload nginx

# 或重启
sudo systemctl restart nginx
```

---

### 第七步：验证更新成功

```bash
# 检查证书信息
openssl x509 -in /etc/letsencrypt/live/zxsu.cn/fullchain.pem -noout -dates

# 输出：
# notBefore=...（开始时间）
# notAfter=...（新的到期时间）
```

浏览器访问 https://zxsu.cn，查看证书有效期。

---

## 常见问题

### Q1: 证书更新后 Nginx 报错

```bash
# 错误：cannot load certificate ... no such file
# 解决：检查证书路径是否正确
sudo ls -la /etc/letsencrypt/live/zxsu.cn/

# 如果软链断了，重新创建
sudo certbot certificates
```

### Q2: DNS 验证失败

```bash
# 清除旧的 TXT 记录，重新添加
# 确保只保留一条 _acme-challenge 记录
```

### Q3: 证书更新后浏览器仍显示旧证书

```bash
# 强制重启 Nginx
sudo systemctl restart nginx

# 清除浏览器缓存
# 或使用无痕模式测试
```

---

## 自动提醒设置

### 方法一：设置日历提醒

在日历中添加事件：
- **日期**: 2026-08-01
- **重复**: 每 3 个月
- **提醒**: 提前 7 天
- **内容**: 更新 zxsu.cn SSL 证书

### 方法二：服务器邮件提醒

```bash
# 安装邮件工具
sudo apt install -y mailutils

# 创建检查脚本
sudo tee /usr/local/bin/check-cert.sh << 'EOF'
#!/bin/bash
DAYS=$(certbot certificates | grep -A1 "zxsu.cn" | grep "Expiry Date" | awk '{print $6}' | tr -d ')')
if [ "$DAYS" -lt 30 ]; then
    echo "SSL证书将在 $DAYS 天后过期，请及时更新" | mail -s "证书即将过期" your-email@example.com
fi
EOF

sudo chmod +x /usr/local/bin/check-cert.sh

# 添加到定时任务（每月1号检查）
sudo crontab -e
# 添加：0 1 1 * * /usr/local/bin/check-cert.sh
```

---

## 附录：完整更新脚本

```bash
#!/bin/bash
# /usr/local/bin/renew-cert.sh
# 一键更新证书脚本

echo "=== Let's Encrypt 证书更新 ==="
echo "域名: zxsu.cn"
echo ""

# 检查证书状态
echo "当前证书信息："
sudo certbot certificates | grep -A5 "zxsu.cn"
echo ""

# 执行更新
echo "开始更新证书..."
echo "请按提示添加 DNS TXT 记录"
sudo certbot certonly --manual --preferred-challenges dns -d zxsu.cn

# 检查更新结果
if [ $? -eq 0 ]; then
    echo "证书更新成功！"
    echo "重启 Nginx..."
    sudo nginx -t && sudo systemctl reload nginx
    echo "完成！"
else
    echo "证书更新失败，请检查错误信息"
    exit 1
fi
```

保存后执行：
```bash
chmod +x /usr/local/bin/renew-cert.sh
/usr/local/bin/renew-cert.sh
```

---

## 联系信息

如有问题，请联系：
- Let's Encrypt 社区：https://community.letsencrypt.org
- Certbot 文档：https://certbot.eff.org/docs

---

**文档版本**: 1.0  
**最后更新**: 2025-05-29  
**适用域名**: zxsu.cn
