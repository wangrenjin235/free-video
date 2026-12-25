# 星影院 · Cloudflare Pages 云端视频解析播放器

基于 **原生模块化 ES6 + HLS.js + Cloudflare Pages Functions** 打造的零构建个人云端影院，无需复杂打包即可直接部署到 Cloudflare Pages，并自动获得全球边缘 API 能力。

## 核心能力

- **站内高清影视库与秒搜**：通过 Cloudflare Pages Functions（`functions/api/*`）在边缘端代理影视检索、频道瀑布流、海报详情与选集，自动过滤不良分类并带边缘缓存。
- **双引擎播放器**：
  - **原生 HLS 引擎**：支持倍速（0.75x ~ 2x）、秒级断点续播、播完自动连播下一集、画中画（PiP）、键盘快捷键（空格 / 方向键 / F / N）。
  - **外链解析引擎**：支持爱奇艺、腾讯视频、优酷、哔哩哔哩、芒果TV、搜狐、AcFun、1905 等主流平台，内置 7 条线路一键秒切、短链自动还原与真实片名抓取，并可一键「搜无广告源」。
- **移动端与 PWA 支持**：适配全面屏安全区、横屏高度控制、防 iOS 输入缩放，支持 iOS / Android 添加到主屏幕全屏使用。

## 部署到 Cloudflare Pages（零构建）

### 方式一：关联 Git 仓库（推荐）
1. 将仓库推送到 GitHub / GitLab。
2. 登录 Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
3. 构建配置保持极简：
   - **Framework preset**：`None`
   - **Build command**：留空
   - **Build output directory**：`/`
4. 点击 **Save and Deploy**，Cloudflare 会自动识别并启用 `functions/api/*.js` 边缘接口。

### 方式二：Wrangler CLI 一键部署
```bash
npx wrangler pages deploy . --project-name free-video
```

## 本地开发与预览（Node 14+ 零依赖）

```bash
node dev-server.js
```
启动后访问 `http://localhost:8788` 即可完整体验站内搜片、海报墙、选集连播与外链解析。
