// 博客配置文件：修改这里的内容即可快速定制你的个人博客
window.BLOG_CONFIG = {
  profile: {
    name: "MyBlog",
    subtitle: "个人数字空间 · Personal HUD",
    level: 1,
    hpCurrent: 2026,
    hpMax: 2400,
    location: "EARTH → ORBIT-01",
    bio: "你好！这是我的第一个 3D HUD 风格个人博客。在这里记录技术笔记、阅读思考与生活片段。",
    nodes: [
      { label: "MIND", value: "Curiosity" },
      { label: "FOCUS", value: "Coding & Writing" },
      { label: "STACK", value: "Web / AI" },
      { label: "STATUS", value: "Online" }
    ],
    links: [
      { label: "GitHub", url: "https://github.com/" },
      { label: "Email", url: "mailto:hello@example.com" }
    ]
  },
  quickStats: [
    { id: "posts", label: "QUESTS", zh: "文章", value: 3, targetTab: "posts" },
    { id: "memos", label: "MESSAGES", zh: "随笔", value: 4, targetTab: "memos" },
    { id: "projects", label: "SKILLS", zh: "项目", value: 2, targetTab: "about" },
    { id: "tags", label: "ITEMS", zh: "标签", value: 6, targetTab: "posts" },
    { id: "days", label: "UPTIME", zh: "建站天数", value: 1, targetTab: "status" },
    { id: "streak", label: "STREAK", zh: "连续月", value: 1, targetTab: "status" }
  ],
  posts: [
    {
      id: "hello-3d-world",
      title: "你好，这是我的第一个 3D 风格个人博客",
      date: "2026-12-23",
      category: "建站记录",
      words: 1280,
      readMinutes: 4,
      summary: "从零开始搭建一个带 3D 环形 HUD 视角的个人博客，支持 2D/3D 切换、自由拖拽视角与写作热力图。",
      content: [
        "欢迎来到我的个人空间！这是我搭建的第一个个人博客页面。",
        "这个页面借鉴了经典的游戏 HUD 与 3D 环幕交互理念：在 3D 模式下，所有内容面板以弧形环绕在视角周围，你可以按住背景自由拖拽观察角度，也可以随时点击右上角切回简洁的 2D 阅读模式。",
        "接下来我计划把这个站点部署到 GitHub Pages 或 Cloudflare Pages（完全免费），并持续在这里记录学习笔记、项目复盘和日常灵感。",
        "你可以打开项目中的 data.js 文件，修改昵称、简介，或者直接添加新的文章条目，刷新页面即可看到最新内容。"
      ]
    },
    {
      id: "free-blog-hosting-notes",
      title: "免费搭建个人博客的三个主流方案对比",
      date: "2026-12-18",
      category: "技术笔记",
      words: 1850,
      readMinutes: 6,
      summary: "对比 GitHub Pages、Cloudflare Pages 与 Vercel 在免费额度、部署难度和访问速度上的表现。",
      content: [
        "对于个人博客而言，纯静态网站托管是目前性价比最高、维护成本最低的方案。",
        "1. GitHub Pages：最经典的大众选择，拥有 GitHub 账号即可获得 username.github.io 免费域名，适合直接托管静态网页。",
        "2. Cloudflare Pages：免费不限流量，全球 CDN 节点丰富，在国内访问表现通常非常稳定，也支持直接拖拽文件夹上传部署。",
        "3. Vercel：对现代前端框架（Astro / Next.js / SvelteKit）支持极佳，绑定 Git 仓库后每次推送代码都会自动构建上线。"
      ]
    },
    {
      id: "writing-system-setup",
      title: "如何建立可持续的个人写作与知识管理习惯",
      date: "2026-12-05",
      category: "随想",
      words: 1420,
      readMinutes: 5,
      summary: "用数据看板和发布日历记录每一次输出，把“写博客”变成像打游戏升级一样有正反馈的过程。",
      content: [
        "很多人建好博客后容易半途而废，其中一个原因就是缺乏即时的正反馈。",
        "引入写作热力图（Publish Calendar）和月度输出脉冲图（Publish Pulse）后，哪怕只是写下几百字的随笔，也能在日历上点亮一个温暖的琥珀色方块。",
        "先完成，再完美。从今天的第一篇文章开始，慢慢积累属于自己的知识图谱。"
      ]
    }
  ],
  memos: [
    {
      date: "2026-12-23 22:50",
      tag: "建站",
      text: "第一个 3D HUD 风格个人主页跑起来了！按住背景拖动旋转的感觉很酷。"
    },
    {
      date: "2026-12-20 19:15",
      tag: "灵感",
      text: "把个人博客做成游戏面板的思路很有意思，写文章就像完成 Quest。"
    },
    {
      date: "2026-12-14 14:30",
      tag: "阅读",
      text: "好的工具应该让人更愿意记录，而不是把时间都耗在折腾配置上。"
    },
    {
      date: "2026-12-01 09:00",
      tag: "计划",
      text: "新目标：每月至少输出 2 篇高质量长文，坚持点亮写作日历。"
    }
  ],
  // 模拟一年的写作日历数据（格式 YYYY-MM-DD: words）
  calendarActivity: {
    "2026-01-12": 900,
    "2026-02-08": 1500,
    "2026-02-24": 600,
    "2026-03-15": 2100,
    "2026-04-03": 1100,
    "2026-04-19": 2800,
    "2026-05-11": 800,
    "2026-06-06": 1900,
    "2026-06-22": 1300,
    "2026-07-14": 2400,
    "2026-08-09": 950,
    "2026-09-02": 3200,
    "2026-09-18": 1400,
    "2026-10-10": 1750,
    "2026-11-04": 2200,
    "2026-11-21": 1100,
    "2026-12-05": 1420,
    "2026-12-18": 1850,
    "2026-12-23": 1280
  }
};
