# 拾页 Linux 私有部署指南

这套部署会把账号、手帐版本和素材全部保存在你自己的 Linux 服务器中：

- `data/shiyue.sqlite`：账号、登录会话、每位用户的备份版本信息
- `data/objects/`：每位用户的完整手帐备份，包含照片、页面、素材和自定义字体
- `backups/`：定时备份脚本生成的离线压缩包

现有 Sites 版本仍可继续使用；Linux 部署不会覆盖或修改线上数据。

## 1. 准备服务器和域名

建议使用 Ubuntu 24.04 LTS（22.04 也可以），最低 2 核 CPU、2 GB 内存、20 GB SSD。照片会占用主要空间，正式开放后建议从 40 GB 起步。

你需要：

1. 为域名添加 A 记录，指向服务器公网 IPv4；如使用 IPv6，再添加 AAAA 记录。
2. 在云厂商安全组和服务器防火墙放行 TCP 端口 `22`、`80`、`443`。
3. 安装 Docker Engine 和 Docker Compose 插件。请使用 [Docker 官方 Ubuntu 安装文档](https://docs.docker.com/engine/install/ubuntu/)，不要使用来源不明的一键脚本。

在中国大陆服务器上向公网提供服务，通常还需要完成 ICP 备案；香港或境外服务器不走大陆备案流程，但访问速度和合规要求会不同。

## 2. 首次部署

把项目拉到服务器后，在项目目录执行：

```bash
cp .env.self-host.example .env.self-host
nano .env.self-host
mkdir -p data backups
docker compose up -d --build
```

至少修改 `.env.self-host` 中的：

```dotenv
DOMAIN=journal.example.com
PUBLIC_URL=https://journal.example.com
```

Caddy 会在 DNS 已生效、80/443 端口可达后自动申请并续期 HTTPS 证书。部署状态可用以下命令查看：

```bash
docker compose ps
docker compose logs -f app caddy
curl https://journal.example.com/healthz
```

健康接口应返回：

```json
{"ok":true,"storage":"sqlite+filesystem"}
```

## 3. 注册策略和智能功能

`ALLOW_REGISTRATION=true` 时访客可以自行注册。需要先小范围内测时，建议：

1. 保持 `true`，创建所需账号。
2. 将它改成 `false`。
3. 执行 `docker compose up -d` 应用新配置。

密码使用随机盐的 scrypt 哈希保存，登录凭证仅通过 HttpOnly、SameSite Cookie 传递。反向代理会移除外部伪造的用户身份头，再按有效会话重新注入。

智能排版使用 DeepSeek，照片内容理解使用阿里云百炼 Qwen-VL。需要这些能力时，再把对应密钥写入 `.env.self-host`；密钥只在服务端使用，不会进入浏览器。未配置密钥不会影响普通编辑、导入、导出和云端同步。

## 4. 数据备份

手动执行一次在线备份：

```bash
docker compose exec -T app /app/self-host/backup.sh
ls -lh backups
```

脚本会用 SQLite 在线备份机制生成一致性快照，再连同素材目录打成 `tar.gz` 并写入 SHA-256 校验文件。默认保留 14 天，可在 `.env.self-host` 增加 `BACKUP_RETENTION_DAYS=30` 调整。

推荐在服务器的 `crontab -e` 中每天凌晨执行：

```cron
20 3 * * * cd /opt/shiyue-journal && /usr/bin/docker compose exec -T app /app/self-host/backup.sh >> /var/log/shiyue-backup.log 2>&1
```

至少再把 `backups/` 定期复制到另一台机器或对象存储。只留在同一块云硬盘上的备份，无法防止整盘损坏或服务器误删。

## 5. 从当前 Sites 版本迁移

最安全的迁移方式是使用应用自己的完整备份格式，不直接搬运平台数据库：

1. 在当前 Sites 页面登录，打开「本机数据」，点击「备份全部手帐」。
2. 打开新的 Linux 站点并注册账号。
3. 在「本机数据」中点击「恢复备份」，选择刚下载的文件。
4. 点击「立即同步」，数据会上传到自己的 Linux 服务器。

这样照片、自定义素材、字体、页面和手帐目录都会一起迁移，也避免云端平台用户 ID 与本地账号 ID 不一致的问题。迁移完成并核对无误前，不要删除旧站数据。

## 6. 更新和回滚

更新到 Git 最新版本：

```bash
git pull --ff-only
docker compose up -d --build
docker image prune -f
```

更新前先运行备份脚本。若新版本异常，可切回上一个 Git 提交后重新构建；`data/` 与 `backups/` 是宿主机目录，不会因容器重建而丢失。

## 7. 常用排查

```bash
# 容器是否健康
docker compose ps

# 最近 200 行日志
docker compose logs --tail=200 app caddy

# 数据实际占用
du -sh data data/objects backups

# SQLite 完整性检查
docker compose exec -T app sqlite3 /data/shiyue.sqlite 'PRAGMA integrity_check;'
```

如果 HTTPS 证书没有签发，优先检查域名是否已经解析到当前公网 IP、80/443 是否同时放行，以及其他程序是否占用了这两个端口。
