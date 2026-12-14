# 拾光 · 网站服务版

这是一个**真正的网站程序**：账号、评论、记录都保存在服务器上，同一个网址下的所有人共用一份数据。
管理员（thh）能看到所有注册人；其他注册用户只能浏览和评论。

## 一、在本机/局域网运行

需要 Node.js 18 或更高版本（这台电脑已装 v24）。

1. 双击 `start.bat`，或者在本文件夹执行 `node server.js`。
2. 控制台会打印访问地址，例如：
   - 本机：http://localhost:3000
   - 局域网：http://172.30.207.164:3000
3. 同一个 WiFi 下的其他电脑、手机，用浏览器打开那个「局域网」地址，就能注册、登录、评论。
4. 管理员账号：`thh` / `123456`（第一次运行自动创建，并带两条示例记录）。
5. 第一次启动会在 `data/db.json` 里保存数据；备份或迁移站点就是复制这个文件。

第一次在别的电脑打开时，Windows 可能弹防火墙提示，选「允许访问」，否则局域网连不上。

## 二、发布到公网（别人在任何地方输入网址就能进）

本机只适合局域网自用；要让公网访问，必须有对方能访问的服务器。推荐做法：

**云服务器（阿里云 / 腾讯云的轻量应用服务器，2 核 2G 足够）**
1. 装 Ubuntu 22.04，安装 Node.js 20。
2. 把本文件夹整个上传到服务器（scp / 压缩包都行）。
3. 启动（务必先用环境变量设置强密码）：
   ```
   ADMIN_PASSWORD=你的强密码 PORT=3000 node server.js
   ```
4. 用 systemd 让它常驻（示例 `/etc/systemd/system/shiguang.service`）：
   ```
   [Unit]
   Description=ShiGuang site
   After=network.target

   [Service]
   WorkingDirectory=/srv/zine-server
   ExecStart=/usr/bin/node server.js
   Environment=PORT=3000
   Environment=ADMIN_PASSWORD=你的强密码
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```
   然后 `systemctl enable --now shiguang`。
5. 用 Nginx 把 80/443 反向代理到 3000，再用 certbot 配 HTTPS 证书；云服务器安全组放行 80、443。
6. 域名解析到服务器 IP，别人访问 `https://你的域名` 即可。

**免费托管平台（Render、Railway 等）**：也支持 Node，但需要你自己注册账号、把代码放进 Git 仓库再部署；免费实例会休眠，第一次打开要等十几秒。

不建议用临时「内网穿透」把这个电脑直接暴露到公网：地址会变、关机就断，安全性也差。

### 上线前务必做
- 用 `ADMIN_PASSWORD` 换掉 `123456`（要在 `data/db.json` 还不存在时设置；已经生成过就先删掉它，会清空现有账号和数据）。
- 配 HTTPS，否则密码会明文传输。
- 定期备份 `data/db.json`。

## 三、目录说明

```
server.js          服务端（只用 Node 自带模块，不需要 npm install）
public/index.html  页面
public/css/        样式
public/js/         前端脚本（data.js 是文章和照片的示例内容）
data/db.json       账号、评论、记录（运行后生成，备份它）
start.bat          Windows 下双击启动
```

## 四、已知限制

- 登录状态保存在服务器内存里，重启服务后大家需要重新登录。
- 管理员固定是 `thh`；不能删除自己，也不能删除其他管理员。
- 普通用户只能浏览和评论，看不到「用户管理」，也不能发布/删除记录。
- 照片目前是页面生成的示例色块，换真图要改 `public/js/data.js` 并放入图片。
- 端口默认 3000，可用环境变量 `PORT` 修改。