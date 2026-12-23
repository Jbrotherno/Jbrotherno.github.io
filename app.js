(() => {
  const cfg = window.BLOG_CONFIG;
  const htmlEl = document.documentElement;
  const stageEl = document.getElementById("vr-stage");
  const ringEl = document.getElementById("vr-ring");
  const mainScrollEl = document.getElementById("main-scroll");
  const viewDockEl = document.getElementById("view-dock");
  const toastEl = document.getElementById("toast");

  // 3D 视角状态
  const cam = {
    rotX: 0,
    rotY: 0,
    targetX: 0,
    targetY: 0,
    z: 690,
    dragging: false,
    lastX: 0,
    lastY: 0,
    floatEnabled: true
  };

  let activeTab = "status";
  let activePostId = null;
  let toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2000);
  }

  // ==================== 1. 初始化静态 HUD 信息 ====================
  function initHUD() {
    const p = cfg.profile;
    document.getElementById("hud-name").textContent = p.name;
    document.getElementById("hud-lv").textContent = `LV: ${p.level}`;
    document.getElementById("hud-hp-text").textContent = `${p.hpCurrent} / ${p.hpMax}`;
    document.getElementById("hud-hp-fill").style.width = `${Math.min(100, (p.hpCurrent / p.hpMax) * 100)}%`;
    document.getElementById("hud-uplink").textContent = `« ${p.location} »`;
    document.getElementById("profile-name").textContent = p.name;

    // 左侧节点标签
    const nodesEl = document.getElementById("avatar-nodes");
    nodesEl.innerHTML = p.nodes
      .map(
        (n) => `
        <div class="node-chip">
          <span class="node-chip-label">${n.label}</span>
          <span class="node-chip-val">${n.value}</span>
        </div>`
      )
      .join("");

    // Quick Stats 网格
    const quickEl = document.getElementById("quick-grid");
    quickEl.innerHTML = cfg.quickStats
      .map(
        (item) => `
        <button type="button" class="quick-cell" data-jump-tab="${item.targetTab}">
          <span class="quick-num">${item.value}</span>
          <span class="quick-en">${item.label}</span>
          <span class="quick-zh">${item.zh}</span>
        </button>`
      )
      .join("");

    quickEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-jump-tab]");
      if (!btn) return;
      switchTab(btn.dataset.jumpTab);
    });
  }

  // ==================== 2. 主面板渲染 ====================
  function renderStatusTab() {
    const activity = cfg.calendarActivity || {};
    const entries = Object.entries(activity);
    const totalWords = entries.reduce((sum, [, w]) => sum + w, 0);
    const peakEntry = entries.reduce(
      (best, cur) => (cur[1] > best[1] ? cur : best),
      ["2026-12-23", 0]
    );
    const totalItems = cfg.posts.length + cfg.memos.length;

    // 构造 2026 全年 52 周热力图
    const startDate = new Date("2026-01-01T00:00:00");
    const cells = [];
    for (let i = 0; i < 364; i++) {
      const d = new Date(startDate.getTime() + i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      const words = activity[iso] || 0;
      let level = 0;
      if (words >= 2500) level = 4;
      else if (words >= 1700) level = 3;
      else if (words >= 1000) level = 2;
      else if (words > 0) level = 1;
      cells.push(`<div class="hm-cell" data-level="${level}" title="${iso} · ${words} 字"></div>`);
    }

    // 月度统计
    const monthly = new Array(12).fill(0);
    entries.forEach(([dateStr, words]) => {
      const m = parseInt(dateStr.slice(5, 7), 10) - 1;
      if (m >= 0 && m < 12) monthly[m] += words;
    });
    const maxMonth = Math.max(...monthly, 1);

    const pulseBars = monthly
      .map((val, idx) => {
        const pct = val > 0 ? Math.max(10, Math.round((val / maxMonth) * 86)) : 4;
        return `
          <div class="pulse-col" title="2026年${idx + 1}月：${val} 字">
            <div class="pulse-bar ${val === 0 ? "empty" : ""}" style="height:${pct}%"></div>
            <span class="pulse-label">${idx + 1}月</span>
          </div>`;
      })
      .join("");

    mainScrollEl.innerHTML = `
      <div class="panel-heading">
        <h1 class="panel-title">Player Status</h1>
        <span class="panel-jp">ステータス</span>
      </div>
      <p class="panel-sub">写作产出记录 / 个人博客数字面板</p>

      <div class="sub-card">
        <div class="sub-card-head">
          <div class="sub-card-title">Status</div>
          <div class="sub-card-desc">累计创作统计 · 修改 data.js 即可实时更新</div>
        </div>
        <div class="kpi-label">累计字数 WORDS</div>
        <div class="kpi-big">${(totalWords / 1000).toFixed(1)}K</div>
        <div class="kpi-meta">${totalWords.toLocaleString()} 字 · 2026-01-01 → 2026-12-23 · 12 个活跃月份</div>
        <div class="kpi-row">
          <div class="kpi-item">
            <div class="kpi-item-head"><span class="diamond"></span>条目</div>
            <div class="kpi-item-val">${totalItems}</div>
            <div class="kpi-item-sub">${cfg.posts.length} 篇文章 · ${cfg.memos.length} 条随笔</div>
          </div>
          <div class="kpi-item">
            <div class="kpi-item-head"><span class="diamond"></span>连续更新</div>
            <div class="kpi-item-val">12 <small>/ 12 个月</small></div>
            <div class="kpi-item-sub">当前 / 最长</div>
          </div>
          <div class="kpi-item">
            <div class="kpi-item-head"><span class="diamond"></span>单日峰值</div>
            <div class="kpi-item-val">${(peakEntry[1] / 1000).toFixed(1)}K <small>字</small></div>
            <div class="kpi-item-sub">${peakEntry[0]}</div>
          </div>
        </div>
      </div>

      <div class="sub-card">
        <div class="sub-card-head">
          <div class="sub-card-title">Publish Calendar</div>
          <div class="sub-card-desc">每一天写了多少字（悬停查看详情）</div>
        </div>
        <div class="heatmap-year-row">
          <span class="heatmap-year">2026</span>
          <span class="heatmap-summary">${entries.length} 个活跃日 · ${(totalWords / 1000).toFixed(1)}K 字</span>
        </div>
        <div class="heatmap-grid">${cells.join("")}</div>
      </div>

      <div class="sub-card">
        <div class="sub-card-head">
          <div class="sub-card-title">Publish Pulse</div>
          <div class="sub-card-desc">月度写作输出节奏</div>
        </div>
        <div class="pulse-chart">${pulseBars}</div>
      </div>
    `;
  }

  function renderPostsTab() {
    if (activePostId) {
      const post = cfg.posts.find((p) => p.id === activePostId);
      if (post) {
        mainScrollEl.innerHTML = `
          <button type="button" class="article-back" id="article-back-btn">← 返回文章列表</button>
          <div class="sub-card">
            <div class="post-meta">
              <span class="post-cat">${post.category}</span>
              <span>${post.date}</span>
              <span>约 ${post.words} 字 · ${post.readMinutes} 分钟阅读</span>
            </div>
            <h1 style="font-size:22px;margin:8px 0 16px;line-height:1.35;">${post.title}</h1>
            <div class="article-body">
              ${post.content
                .map((p) => (p.startsWith("## ") ? `<h2>${p.slice(3)}</h2>` : `<p>${p}</p>`))
                .join("")}
            </div>
          </div>
        `;
        document.getElementById("article-back-btn").addEventListener("click", () => {
          activePostId = null;
          renderPostsTab();
        });
        return;
      }
    }

    mainScrollEl.innerHTML = `
      <div class="panel-heading">
        <h1 class="panel-title">Quest Log</h1>
        <span class="panel-jp">ブログ記事</span>
      </div>
      <p class="panel-sub">最新文章列表 · 点击任意卡片即可阅读</p>
      <div class="post-list">
        ${cfg.posts
          .map(
            (post) => `
          <article class="post-card" data-post-id="${post.id}">
            <div class="post-meta">
              <span class="post-cat">${post.category}</span>
              <span>${post.date}</span>
              <span>${post.words} 字</span>
            </div>
            <h2 class="post-title">${post.title}</h2>
            <p class="post-summary">${post.summary}</p>
          </article>`
          )
          .join("")}
      </div>
    `;

    mainScrollEl.querySelectorAll("[data-post-id]").forEach((card) => {
      card.addEventListener("click", () => {
        activePostId = card.dataset.postId;
        renderPostsTab();
        mainScrollEl.scrollTop = 0;
      });
    });
  }

  function renderMemosTab() {
    mainScrollEl.innerHTML = `
      <div class="panel-heading">
        <h1 class="panel-title">Messages</h1>
        <span class="panel-jp">つぶやき</span>
      </div>
      <p class="panel-sub">碎片想法与日常记录</p>
      ${cfg.memos
        .map(
          (m) => `
        <div class="memo-card">
          <div class="memo-head">
            <span class="memo-tag"># ${m.tag}</span>
            <span>${m.date}</span>
          </div>
          <p class="memo-text">${m.text}</p>
        </div>`
        )
        .join("")}
    `;
  }

  function renderAboutTab() {
    const p = cfg.profile;
    mainScrollEl.innerHTML = `
      <div class="panel-heading">
        <h1 class="panel-title">About Player</h1>
        <span class="panel-jp">プロフィール</span>
      </div>
      <p class="panel-sub">${p.subtitle}</p>
      <div class="sub-card">
        <div class="sub-card-head">
          <div class="sub-card-title">个人简介</div>
        </div>
        <p style="font-size:14px;line-height:1.8;color:#334155;">${p.bio}</p>
        <div class="about-links">
          ${p.links
            .map(
              (l) =>
                `<a class="about-link" href="${l.url}" target="_blank" rel="noopener noreferrer">${l.label} ↗</a>`
            )
            .join("")}
        </div>
      </div>
      <div class="sub-card">
        <div class="sub-card-head">
          <div class="sub-card-title">如何免费发布上线？</div>
        </div>
        <p style="font-size:13.5px;line-height:1.8;color:#475569;">
          这个博客是纯静态网页，无需后端服务器。你可以将本文件夹直接上传到
          <strong>GitHub Pages</strong>、<strong>Cloudflare Pages</strong> 或 <strong>Vercel</strong>，几分钟即可拥有全球可访问的免费个人网站。
        </p>
      </div>
    `;
  }

  function switchTab(tab) {
    activeTab = tab;
    activePostId = null;
    document.querySelectorAll(".circle-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    if (tab === "status") renderStatusTab();
    else if (tab === "posts") renderPostsTab();
    else if (tab === "memos") renderMemosTab();
    else if (tab === "about") renderAboutTab();
    mainScrollEl.scrollTop = 0;
  }

  // ==================== 3. 3D 视角拖拽 & 2D/3D 切换 ====================
  function setMode(mode) {
    htmlEl.setAttribute("data-mode", mode);
    document.querySelectorAll("[data-mode-btn]").forEach((b) => {
      b.classList.toggle("active", b.dataset.modeBtn === mode);
    });
    viewDockEl.hidden = true;
    showToast(mode === "3d" ? "已切换至 3D 环幕视角" : "已切换至 2D 阅读视图");
  }

  function recenterCamera() {
    cam.targetX = 0;
    cam.targetY = 0;
    showToast("视角已回正");
  }

  function bindEvents() {
    document.querySelectorAll(".circle-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll("[data-mode-btn]").forEach((btn) => {
      btn.addEventListener("click", () => setMode(btn.dataset.modeBtn));
    });

    document.getElementById("view-options-btn").addEventListener("click", () => {
      viewDockEl.hidden = !viewDockEl.hidden;
    });

    document.getElementById("recenter-btn").addEventListener("click", () => {
      recenterCamera();
      viewDockEl.hidden = true;
    });

    document.getElementById("toggle-float-btn").addEventListener("click", (e) => {
      cam.floatEnabled = !cam.floatEnabled;
      e.target.textContent = cam.floatEnabled ? "暂停漂浮" : "恢复漂浮";
      showToast(cam.floatEnabled ? "已恢复微幅漂浮" : "已暂停漂浮动画");
    });

    document.getElementById("switch-mode-dock-btn").addEventListener("click", () => {
      const next = htmlEl.getAttribute("data-mode") === "3d" ? "2d" : "3d";
      setMode(next);
    });

    document.getElementById("back-btn").addEventListener("click", () => {
      if (activePostId) {
        activePostId = null;
        renderPostsTab();
      } else if (activeTab !== "status") {
        switchTab("status");
      } else {
        recenterCamera();
      }
    });

    // 鼠标 / 触控拖拽旋转 3D 环幕
    stageEl.addEventListener("pointerdown", (e) => {
      if (htmlEl.getAttribute("data-mode") !== "3d") return;
      // 点击交互控件或主内容滚动区时不触发拖拽
      if (e.target.closest("button, a, .main-scroll, .quick-cell")) return;
      cam.dragging = true;
      cam.lastX = e.clientX;
      cam.lastY = e.clientY;
      stageEl.classList.add("dragging");
      viewDockEl.hidden = true;
    });

    window.addEventListener("pointermove", (e) => {
      if (!cam.dragging) return;
      const dx = e.clientX - cam.lastX;
      const dy = e.clientY - cam.lastY;
      cam.lastX = e.clientX;
      cam.lastY = e.clientY;
      cam.targetY = Math.max(-32, Math.min(32, cam.targetY - dx * 0.14));
      cam.targetX = Math.max(-14, Math.min(14, cam.targetX + dy * 0.1));
    });

    window.addEventListener("pointerup", () => {
      cam.dragging = false;
      stageEl.classList.remove("dragging");
    });
  }

  // ==================== 4. Canvas 星空浮空城背景 ====================
  function initCanvas() {
    const canvas = document.getElementById("bg-canvas");
    const ctx = canvas.getContext("2d");
    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);

    const stars = Array.from({ length: 130 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.85,
      r: Math.random() * 1.4 + 0.3,
      a: Math.random() * 0.7 + 0.2,
      twinkle: Math.random() * Math.PI * 2
    }));

    const motes = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 2.2 + 0.8,
      vy: -(Math.random() * 0.00018 + 0.00006),
      vx: (Math.random() - 0.5) * 0.0001,
      a: Math.random() * 0.5 + 0.2
    }));

    window.addEventListener("resize", () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    });

    function drawCitadel(cx, cy, scale) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      // 浮空城背光光晕
      const glow = ctx.createRadialGradient(0, -40, 20, 0, -40, 290);
      glow.addColorStop(0, "rgba(245, 166, 35, 0.22)");
      glow.addColorStop(0.45, "rgba(74, 120, 180, 0.16)");
      glow.addColorStop(1, "rgba(14, 22, 38, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -40, 290, 0, Math.PI * 2);
      ctx.fill();

      // 底部倒锥岩石
      ctx.fillStyle = "#161d29";
      ctx.beginPath();
      ctx.moveTo(-145, 70);
      ctx.lineTo(145, 70);
      ctx.lineTo(42, 235);
      ctx.lineTo(0, 265);
      ctx.lineTo(-48, 220);
      ctx.closePath();
      ctx.fill();

      // 分层同心塔楼（仿浮空城剪影）
      const tiers = [
        { y: 70, w: 150, h: 36 },
        { y: 34, w: 132, h: 34 },
        { y: 0, w: 112, h: 34 },
        { y: -34, w: 94, h: 32 },
        { y: -66, w: 76, h: 30 },
        { y: -96, w: 58, h: 28 },
        { y: -124, w: 42, h: 26 },
        { y: -150, w: 28, h: 24 },
        { y: -174, w: 16, h: 22 }
      ];

      tiers.forEach((t, idx) => {
        const grad = ctx.createLinearGradient(-t.w, t.y - t.h, t.w, t.y);
        grad.addColorStop(0, "#1c2432");
        grad.addColorStop(0.5, "#2b3444");
        grad.addColorStop(1, "#141b26");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(-t.w, t.y - t.h, t.w * 2, t.h, 6);
        ctx.fill();

        // 层间高光边缘
        ctx.strokeStyle = "rgba(180, 205, 235, 0.16)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-t.w + 4, t.y - t.h + 1);
        ctx.lineTo(t.w - 4, t.y - t.h + 1);
        ctx.stroke();

        // 温暖琥珀色灯窗点缀
        if (idx < 7) {
          ctx.fillStyle = "rgba(255, 198, 102, 0.85)";
          const count = Math.max(4, Math.floor(t.w / 14));
          for (let i = -count; i <= count; i++) {
            if ((i + idx * 3) % 2 === 0) {
              ctx.fillRect(i * 11 - 2, t.y - t.h * 0.52, 4, 2.5);
            }
          }
        }
      });

      // 顶部尖塔
      ctx.fillStyle = "#263144";
      ctx.beginPath();
      ctx.moveTo(-8, -196);
      ctx.lineTo(8, -196);
      ctx.lineTo(0, -238);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    function animate(now) {
      const t = now * 0.001;

      // 平滑相机插值
      const floatX = cam.floatEnabled ? Math.sin(t * 0.55) * 0.7 : 0;
      const floatY = cam.floatEnabled ? Math.cos(t * 0.42) * 1.1 : 0;
      cam.rotX += (cam.targetX + floatX - cam.rotX) * 0.08;
      cam.rotY += (cam.targetY + floatY - cam.rotY) * 0.08;

      if (htmlEl.getAttribute("data-mode") === "3d") {
        // 根据视口尺寸微调 3D 视距，避免窄屏左右裁切
        const responsiveZ = Math.min(640, Math.max(430, Math.min(w * 0.54, h * 0.78)));
        ringEl.style.transform = `translateZ(${responsiveZ.toFixed(0)}px) rotateX(${cam.rotX.toFixed(2)}deg) rotateY(${cam.rotY.toFixed(2)}deg)`;

        // 天空渐变
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, "#101b2e");
        sky.addColorStop(0.52, "#243752");
        sky.addColorStop(0.82, "#465c72");
        sky.addColorStop(1, "#2f3d47");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);

        // 视差偏移
        const px = -cam.rotY * 4.2;
        const py = cam.rotX * 3.5;

        // 星空
        stars.forEach((s) => {
          const alpha = s.a * (0.65 + 0.35 * Math.sin(t * 1.5 + s.twinkle));
          ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc((s.x * w + px * 0.35 + w) % w, s.y * h + py * 0.35, s.r, 0, Math.PI * 2);
          ctx.fill();
        });

        // 浮空城剪影
        const scale = Math.min(w, h) / 760;
        drawCitadel(w * 0.49 + px, h * 0.52 + py, Math.max(0.75, scale));

        // 漂浮微光粒子
        motes.forEach((m) => {
          m.y += m.vy;
          m.x += m.vx;
          if (m.y < -0.05) m.y = 1.05;
          if (m.x < -0.05) m.x = 1.05;
          if (m.x > 1.05) m.x = -0.05;
          ctx.fillStyle = `rgba(255, 248, 232, ${m.a})`;
          ctx.beginPath();
          ctx.arc(m.x * w + px * 0.6, m.y * h + py * 0.6, m.r, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      requestAnimationFrame(animate);
    }

    requestAnimationFrame(animate);
  }

  // ==================== 5. 会话计时器 ====================
  function initSessionTimer() {
    const start = Date.now();
    const el = document.getElementById("session-time");
    setInterval(() => {
      const sec = Math.floor((Date.now() - start) / 1000);
      const hh = String(Math.floor(sec / 3600)).padStart(2, "0");
      const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
      const ss = String(sec % 60).padStart(2, "0");
      el.textContent = `${hh}:${mm}:${ss}`;
    }, 1000);
  }

  initHUD();
  bindEvents();
  switchTab("status");
  initCanvas();
  initSessionTimer();
})();
