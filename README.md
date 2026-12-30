# 星影院 · 私人云端放映厅

基于 **原生模块化 ES6 + HLS.js + Cloudflare Pages Functions** 打造的零构建个人云端影院，无需复杂打包即可直接部署到 Cloudflare Pages，自动启用全球边缘 API 能力。

## 核心能力

- **放映厅焦点与频道画廊**：通过 Cloudflare Pages Functions（`functions/api/*`）在边缘端代理影视检索、频道瀑布流与详情选集，支持今日焦点推荐与 15 个精选频道，内置边缘缓存与内容过滤。
- **双引擎播放器**：
  - **直连播放引擎**：支持 0.75x ~ 2x 倍速、秒级断点续播、自动连播下一集、画中画（PiP）、键盘快捷键（空格 / 方向键 / F / N / Esc）以及一键切换备用播放器。
  - **外部链接播放**：支持爱奇艺、腾讯视频、优酷、哔哩哔哩、芒果TV、搜狐、AcFun、1905 等主流平台，内置 7 条线路一键切换、短链自动还原与片名识别，支持一键站内查找片源。
- **桌面与移动端体验**：暗场胶片放映室视觉体系，移动端提供原生质感底部导航栏、全宽贴边大银幕、30 集区间分组选集、全面屏安全区与 PWA 主屏安装支持。

## 部署到 Cloudflare Pages（零构建）

### 方式一：关联 Git 仓库（推荐）
1. 将仓库推送到 GitHub / GitLab。
2. 在 Cloudflare Dashboard 进入 **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
3. 构建配置保持极简：
   - **Framework preset**：`None`
   - **Build command**：留空（或 `exit 0`）
   - **Build output directory**：`.`
4. 保存并部署，Cloudflare 会自动编译发布 `functions/api/*.js` 边缘接口。

### 方式二：Wrangler CLI 部署与本地调试
```bash
# 本地预览（含 Pages Functions）
npx wrangler pages dev .

# 直接部署
npx wrangler pages deploy . --project-name free-video
```
