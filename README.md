# My 3D HUD Personal Blog

一个纯静态、免构建、3D 环幕 HUD 风格的个人博客起步模板（支持 2D/3D 切换、拖拽旋转视角、写作热力图、文章阅读与随笔模块）。

## 快速定制

直接编辑 `data.js`：
- `profile`：修改你的昵称、等级、简介和社交链接
- `posts`：添加或修改博客文章
- `memos`：添加日常随笔
- `calendarActivity`：更新每日写作字数热力图

## 免费上线部署方式

### 方式一：GitHub Pages（最经典）
1. 在 GitHub 新建一个公开仓库，命名为 `<你的用户名>.github.io`
2. 将本文件夹内的 `index.html`、`style.css`、`app.js`、`data.js` 上传到仓库根目录
3. 打开仓库的 **Settings → Pages**，确认 Source 为 `Deploy from a branch` (`main` / `/root`)
4. 等待约 1 分钟，即可通过 `https://<你的用户名>.github.io` 访问

### 方式二：Cloudflare Pages（国内访问通常更快、支持直接拖拽）
1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages → Create → Pages**
2. 选择 **Upload assets**（直接上传本文件夹），或连接你的 GitHub 仓库自动部署
3. 免费获得 `*.pages.dev` 域名，后续也支持免费绑定自定义域名
