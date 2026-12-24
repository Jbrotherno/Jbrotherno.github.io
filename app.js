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
    fovOffset: 0,
    targetFovOffset: 0,
    focusZ: 0,
    targetFocusZ: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    floatEnabled: true
  };

  let activeTab = "featured";
  let activePostId = null;
  let activeCategory = "全部";
  let toastTimer = null;
  let tocHeadings = [];
  let tocLinkEls = [];
  let tocPctEl = null;
  let tocFillEl = null;
  let tocRafPending = false;
  let tocClickLockUntil = 0;
  let isReadingMode = false;
  let savedHomeFovOffset = 0;
  let notifyCanvasStateChange = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2000);
  }

  // ==================== 1. 初始化静态 HUD 信息 ====================
  function computeDynamicQuickStats() {
    const activity = cfg.calendarActivity || {};
    const entries = Object.entries(activity).filter(([, w]) => w > 0);
    const totalWords = entries.reduce((sum, [, w]) => sum + w, 0);
    const months = new Set(entries.map(([d]) => d.slice(0, 7)));
    const categories = new Set((cfg.posts || []).map((p) => p.category).filter(Boolean));
    const createdStr = (cfg.profile && cfg.profile.siteCreatedAt) || "2026-12-01";
    const createdDate = new Date(`${createdStr}T00:00:00`);
    const now = new Date();
    const uptimeDays = Math.max(1, Math.floor((now - createdDate) / 86400000) + 1);

    return [
      { id: "posts", label: "QUESTS", zh: "文章", value: (cfg.posts || []).length, targetTab: "posts" },
      { id: "memos", label: "MESSAGES", zh: "碎碎念", value: (cfg.memos || []).length, targetTab: "memos" },
      { id: "words", label: "WORDS", zh: "总字数", value: `${(totalWords / 1000).toFixed(1)}K`, targetTab: "status" },
      { id: "topics", label: "TOPICS", zh: "分类", value: categories.size, targetTab: "posts" },
      { id: "days", label: "UPTIME", zh: "驻留天数", value: uptimeDays, targetTab: "status" },
      { id: "streak", label: "STREAK", zh: "活跃月", value: months.size, targetTab: "status" }
    ];
  }

  function initHUD() {
    const p = cfg.profile;
    const hudName = document.getElementById("hud-name");
    if (hudName) hudName.textContent = p.name;
    const hudHpText = document.getElementById("hud-hp-text");
    if (hudHpText) hudHpText.textContent = `${p.hpCurrent} / ${p.hpMax}`;
    const hudHpFill = document.getElementById("hud-hp-fill");
    if (hudHpFill) {
      const pct = Math.min(100, Math.max(8, ((p.hpCurrent - 2000) / Math.max(1, p.hpMax - 2000)) * 100));
      hudHpFill.style.width = `${pct.toFixed(1)}%`;
    }
    document.getElementById("profile-name").textContent = p.name;
    const handleEl = document.getElementById("profile-handle");
    if (handleEl && p.handle) handleEl.textContent = p.handle;
    const taglineEl = document.getElementById("profile-tagline");
    if (taglineEl && p.tagline) taglineEl.textContent = p.tagline;
    const socialsEl = document.getElementById("profile-socials");
    if (socialsEl && Array.isArray(p.links)) {
      socialsEl.innerHTML = p.links
        .map(
          (l) =>
            `<a class="social-chip" href="${l.url}" target="_blank" rel="noopener noreferrer" title="${l.label}">${l.label}</a>`
        )
        .join("");
    }

    // 渲染右翼常驻模块（热力图、近期文章、最新碎碎念）
    renderSideHeatmap();
    renderSideRecent();
    renderSideMemo();

    // System Info
    if (cfg.systemInfo) {
      const descEl = document.getElementById("system-desc");
      const statusEl = document.getElementById("system-status");
      const tagsEl = document.getElementById("system-tags");
      if (descEl && cfg.systemInfo.description) descEl.textContent = cfg.systemInfo.description;
      if (statusEl && cfg.systemInfo.status) statusEl.textContent = cfg.systemInfo.status;
      if (tagsEl && Array.isArray(cfg.systemInfo.tags)) {
        tagsEl.innerHTML = cfg.systemInfo.tags.map((t) => `<span>${t}</span>`).join("");
      }
    }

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

    // Quick Stats 网格（全动态真实统计）
    const quickEl = document.getElementById("quick-grid");
    const stats = computeDynamicQuickStats();
    quickEl.innerHTML = stats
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

  function formatLocalISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function buildHeatmapCells(year, activity) {
    const firstDay = new Date(year, 0, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // 周一=0 ... 周日=6
    const days = [];
    for (let p = 0; p < startOffset; p++) {
      days.push(null);
    }
    for (let i = 0; i < 365; i++) {
      const d = new Date(year, 0, 1 + i);
      days.push(formatLocalISO(d));
    }
    while (days.length % 7 !== 0) {
      days.push(null);
    }

    // 按周分组后倒序（镜像）：最新一周在最左侧，方便一眼看到最近更新
    const weeks = [];
    for (let i = 0; i < days.length; i += 7) {
      weeks.push(days.slice(i, i + 7));
    }
    weeks.reverse();

    const cells = [];
    weeks.forEach((week) => {
      week.forEach((iso) => {
        if (!iso) {
          cells.push(`<div class="hm-cell hm-pad" aria-hidden="true"></div>`);
          return;
        }
        const words = activity[iso] || 0;
        let level = 0;
        if (words >= 2500) level = 4;
        else if (words >= 1700) level = 3;
        else if (words >= 1000) level = 2;
        else if (words > 0) level = 1;
        cells.push(`<div class="hm-cell" data-level="${level}" title="${iso} · ${words} 字"></div>`);
      });
    });
    return cells.join("");
  }

  function renderSideHeatmap() {
    const gridEl = document.getElementById("side-heatmap-grid");
    const metaEl = document.getElementById("side-heatmap-meta");
    if (!gridEl) return;
    const activity = cfg.calendarActivity || {};
    const entries = Object.entries(activity).filter(([, w]) => w > 0);
    const totalWords = entries.reduce((sum, [, w]) => sum + w, 0);
    gridEl.innerHTML = buildHeatmapCells(2026, activity);
    if (metaEl) {
      metaEl.textContent = `${entries.length}天 · ${(totalWords / 1000).toFixed(1)}K字`;
    }
  }

  function renderSideRecent() {
    const listEl = document.getElementById("side-recent-list");
    if (!listEl) return;
    const latest = (cfg.posts || []).slice(0, 3);
    listEl.innerHTML = latest
      .map(
        (post) => `
        <button type="button" class="side-recent-item ${post.cover ? "has-thumb" : ""}" data-open-post="${post.id}">
          ${
            post.cover
              ? `<img class="side-recent-thumb" src="${escapeHtml(post.cover)}" alt="${escapeHtml(post.title)}" loading="lazy" />`
              : ""
          }
          <span class="side-recent-info">
            <span class="side-recent-meta">${escapeHtml(post.category)} · ${escapeHtml(post.date.slice(5))}</span>
            <span class="side-recent-title">${escapeHtml(post.title)}</span>
          </span>
        </button>`
      )
      .join("");

    listEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-open-post]");
      if (!btn) return;
      openPost(btn.dataset.openPost);
    });
  }

  function renderSideMemo() {
    const bodyEl = document.getElementById("side-memo-body");
    if (!bodyEl) return;
    const latest = (cfg.memos || [])[0];
    if (!latest) {
      bodyEl.innerHTML = `<p class="side-memo-text">暂无碎碎念</p>`;
      return;
    }
    bodyEl.innerHTML = `
      <div class="side-memo-meta">
        <span class="memo-tag"># ${latest.tag}</span>
        <span>${latest.date}</span>
      </div>
      <p class="side-memo-text">${latest.text}</p>
      <button type="button" class="side-memo-more" id="side-memo-more-btn">查看全部碎碎念 →</button>
    `;
    const moreBtn = document.getElementById("side-memo-more-btn");
    if (moreBtn) {
      moreBtn.addEventListener("click", () => switchTab("memos"));
    }
  }

  // ==================== 2. 主面板渲染 ====================
  function renderFeaturedTab() {
    const posts = cfg.posts || [];
    const featuredPost =
      posts.find((p) => p.id === cfg.featuredPostId) || posts[0] || null;
    const recentOthers = posts
      .filter((p) => !featuredPost || p.id !== featuredPost.id)
      .slice(0, 4);
    const categories = (cfg.postCategories || ["全部", "生活随笔", "技术思考"]).filter((c) => c !== "全部");

    mainScrollEl.innerHTML = `
      <div class="panel-heading">
        <h1 class="panel-title">Featured Reading</h1>
        <span class="panel-jp">おすすめ記事</span>
      </div>
      <p class="panel-sub">推荐阅读与近期更新 / 从这里开始逛逛</p>

      ${
        featuredPost
          ? `
      <div class="sub-card featured-card">
        <div class="sub-card-head featured-head">
          <div>
            <div class="sub-card-title">Editor's Pick · 精选推荐</div>
            <div class="sub-card-desc">站长置顶主推与最近更新文章</div>
          </div>
          <button type="button" class="featured-all-btn" id="featured-all-btn">全部文章 →</button>
        </div>
        <div class="featured-grid">
          <article class="featured-hero" data-open-post="${featuredPost.id}">
            ${
              featuredPost.cover
                ? `
            <div class="featured-hero-cover">
              <img src="${escapeHtml(featuredPost.cover)}" alt="${escapeHtml(featuredPost.title)}" loading="lazy" />
              <span class="featured-badge featured-badge-float">★ 置顶推荐</span>
            </div>`
                : ""
            }
            <div class="featured-hero-body">
              <div class="featured-hero-top">
                ${featuredPost.cover ? "" : `<span class="featured-badge">★ 置顶推荐</span>`}
                <span class="featured-hero-meta">${escapeHtml(featuredPost.category)} · ${escapeHtml(featuredPost.date)}</span>
              </div>
              <h2 class="featured-hero-title">${escapeHtml(featuredPost.title)}</h2>
              <p class="featured-hero-summary">${escapeHtml(featuredPost.summary)}</p>
              <div class="featured-hero-foot">
                <span>约 ${featuredPost.words} 字 · ${featuredPost.readMinutes} 分钟阅读</span>
                <span class="featured-read-cta">开始阅读 →</span>
              </div>
            </div>
          </article>
          <div class="featured-side-list">
            <div class="featured-side-label">最近更新 · RECENT</div>
            ${
              recentOthers.length
                ? recentOthers
                    .map(
                      (p) => `
              <button type="button" class="featured-mini-item ${p.cover ? "has-thumb" : ""}" data-open-post="${p.id}">
                ${
                  p.cover
                    ? `<img class="featured-mini-thumb" src="${escapeHtml(p.cover)}" alt="${escapeHtml(p.title)}" loading="lazy" />`
                    : ""
                }
                <div class="featured-mini-body">
                  <div class="featured-mini-meta">
                    <span class="post-cat">${escapeHtml(p.category)}</span>
                    <span>${escapeHtml(p.date)}</span>
                  </div>
                  <div class="featured-mini-title">${escapeHtml(p.title)}</div>
                </div>
              </button>`
                    )
                    .join("")
                : `<p class="comment-empty">更多文章正在路上～</p>`
            }
          </div>
        </div>
      </div>`
          : ""
      }

      <div class="sub-card">
        <div class="sub-card-head">
          <div class="sub-card-title">Browse by Topic · 按专栏探索</div>
          <div class="sub-card-desc">快速进入不同主题的文章存档</div>
        </div>
        <div class="featured-topic-row">
          ${categories
            .map((cat) => {
              const count = posts.filter((p) => p.category === cat).length;
              return `
            <button type="button" class="featured-topic-card" data-jump-cat="${escapeHtml(cat)}">
              <span class="featured-topic-name">${escapeHtml(cat)}</span>
              <span class="featured-topic-count">${count} 篇文章 →</span>
            </button>`;
            })
            .join("")}
        </div>
      </div>
    `;

    mainScrollEl.querySelectorAll("[data-open-post]").forEach((el) => {
      el.addEventListener("click", () => openPost(el.dataset.openPost));
    });
    const allBtn = document.getElementById("featured-all-btn");
    if (allBtn) {
      allBtn.addEventListener("click", () => {
        activeCategory = "全部";
        switchTab("posts");
      });
    }
    mainScrollEl.querySelectorAll("[data-jump-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCategory = btn.dataset.jumpCat;
        switchTab("posts");
      });
    });
  }

  function renderStatusTab() {
    const activity = cfg.calendarActivity || {};
    const entries = Object.entries(activity)
      .filter(([, w]) => w > 0)
      .sort(([a], [b]) => a.localeCompare(b));
    const totalWords = entries.reduce((sum, [, w]) => sum + w, 0);
    const peakEntry = entries.reduce(
      (best, cur) => (cur[1] > best[1] ? cur : best),
      ["2026-12-23", 0]
    );
    const totalItems = cfg.posts.length + cfg.memos.length;

    const cellsHtml = buildHeatmapCells(2026, activity);

    // 月度统计与连续更新月数
    const monthly = new Array(12).fill(0);
    entries.forEach(([dateStr, words]) => {
      const m = parseInt(dateStr.slice(5, 7), 10) - 1;
      if (m >= 0 && m < 12) monthly[m] += words;
    });
    const activeMonths = monthly.filter((v) => v > 0).length;
    let longestStreak = 0;
    let run = 0;
    monthly.forEach((v) => {
      if (v > 0) {
        run += 1;
        if (run > longestStreak) longestStreak = run;
      } else {
        run = 0;
      }
    });
    let currentStreak = 0;
    for (let i = 11; i >= 0; i--) {
      if (monthly[i] > 0) currentStreak += 1;
      else if (currentStreak > 0) break;
    }

    const rangeStart = entries.length ? entries[0][0] : "2026-12-01";
    const rangeEnd = entries.length ? entries[entries.length - 1][0] : "2026-12-23";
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
      <p class="panel-sub">写作足迹与日常记录 / Jason 的个人面板</p>

      <div class="sub-card">
        <div class="sub-card-head">
          <div class="sub-card-title">Status</div>
          <div class="sub-card-desc">点滴存档 · 把生活与脑洞都收进记录点</div>
        </div>
        <div class="kpi-label">累计字数 WORDS</div>
        <div class="kpi-big">${(totalWords / 1000).toFixed(1)}K</div>
        <div class="kpi-meta">${totalWords.toLocaleString()} 字 · ${rangeStart} → ${rangeEnd} · ${activeMonths} 个活跃月份</div>
        <div class="kpi-row">
          <div class="kpi-item">
            <div class="kpi-item-head"><span class="diamond"></span>条目</div>
            <div class="kpi-item-val">${totalItems}</div>
            <div class="kpi-item-sub">${cfg.posts.length} 篇文章 · ${cfg.memos.length} 条随笔</div>
          </div>
          <div class="kpi-item">
            <div class="kpi-item-head"><span class="diamond"></span>连续更新</div>
            <div class="kpi-item-val">${currentStreak} <small>/ ${longestStreak} 个月</small></div>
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
          <div class="sub-card-desc">最新记录在最左侧，向右回溯全年（悬停查看详情）</div>
        </div>
        <div class="heatmap-year-row">
          <span class="heatmap-year">2026</span>
          <span class="heatmap-summary">${entries.length} 个活跃日 · ${(totalWords / 1000).toFixed(1)}K 字</span>
        </div>
        <div class="heatmap-grid">${cellsHtml}</div>
      </div>

      <div class="sub-card">
        <div class="sub-card-head">
          <div class="sub-card-title">Publish Pulse</div>
          <div class="sub-card-desc">月度更新节奏与灵感波动</div>
        </div>
        <div class="pulse-chart">${pulseBars}</div>
      </div>
    `;
  }

  function getAutoReadingFovOffset() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Windows 16:9 宽屏（>=1680px）保持 280；MacBook 等较窄逻辑宽度（1280~1512px）自适应收敛，确保左侧目录栏完整不裁切
    const byWidth = Math.round(((w - 1180) / 500) * 280);
    const byHeight = Math.round(((h - 680) / 260) * 280);
    return Math.max(40, Math.min(280, Math.min(byWidth, byHeight)));
  }

  function setReadingFocus(isReading) {
    htmlEl.setAttribute("data-reading", isReading ? "true" : "false");
    if (isReading) {
      if (!isReadingMode) {
        savedHomeFovOffset = cam.targetFovOffset;
      }
      isReadingMode = true;
      // 阅读模式按屏幕尺寸自适应放大 FOV 并对准中央阅读页（保证左侧目录栏完整可见）
      cam.targetFovOffset = getAutoReadingFovOffset();
      cam.targetFocusZ = 0;
      cam.targetX = 0;
      cam.targetY = 0;
    } else if (isReadingMode) {
      isReadingMode = false;
      cam.targetFovOffset = savedHomeFovOffset;
      cam.targetFocusZ = 0;
    }
  }

  function renderArticleBlocks(content) {
    tocHeadings = [];
    return content
      .map((item) => {
        if (item && typeof item === "object" && item.type === "image") {
          const src = escapeHtml(item.src || "");
          const cap = escapeHtml(item.caption || item.alt || "");
          return `
            <figure class="article-figure">
              <img class="article-img" src="${src}" alt="${cap}" loading="lazy" data-lightbox-src="${src}" data-lightbox-cap="${cap}" />
              ${cap ? `<figcaption class="article-figcaption">${cap}</figcaption>` : ""}
            </figure>`;
        }
        const text = String(item || "");
        const mdImg = text.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
        if (mdImg) {
          const cap = escapeHtml(mdImg[1].trim());
          const src = escapeHtml(mdImg[2].trim());
          return `
            <figure class="article-figure">
              <img class="article-img" src="${src}" alt="${cap}" loading="lazy" data-lightbox-src="${src}" data-lightbox-cap="${cap}" />
              ${cap ? `<figcaption class="article-figcaption">${cap}</figcaption>` : ""}
            </figure>`;
        }
        if (text.startsWith("### ")) {
          const id = `sec-${tocHeadings.length}`;
          const title = text.slice(4).trim();
          tocHeadings.push({ id, title, level: 3 });
          return `<h3 id="${id}">${escapeHtml(title)}</h3>`;
        }
        if (text.startsWith("## ")) {
          const id = `sec-${tocHeadings.length}`;
          const title = text.slice(3).trim();
          tocHeadings.push({ id, title, level: 2 });
          return `<h2 id="${id}">${escapeHtml(title)}</h2>`;
        }
        if (text.startsWith("> ")) {
          return `<blockquote class="article-quote">${escapeHtml(text.slice(2).trim()).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}</blockquote>`;
        }
        return `<p>${escapeHtml(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}</p>`;
      })
      .join("");
  }

  function isInnerScrollMode() {
    return htmlEl.getAttribute("data-mode") === "3d" && mainScrollEl.scrollHeight > mainScrollEl.clientHeight + 4;
  }

  function getOffsetTopWithin(el, container) {
    let top = 0;
    let node = el;
    while (node && node !== container) {
      top += node.offsetTop || 0;
      node = node.offsetParent;
    }
    return top;
  }

  function getPageScrollTop() {
    return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
  }

  function updateTocActiveAndProgress() {
    if (!activePostId) return;
    const innerScroll = isInnerScrollMode();

    // 1. 更新阅读进度条
    let pct = 0;
    if (innerScroll) {
      const maxScroll = Math.max(1, mainScrollEl.scrollHeight - mainScrollEl.clientHeight);
      pct = Math.min(100, Math.max(0, Math.round((mainScrollEl.scrollTop / maxScroll) * 100)));
    } else {
      const docEl = document.documentElement;
      const maxScroll = Math.max(1, Math.max(docEl.scrollHeight, document.body.scrollHeight) - window.innerHeight);
      pct = Math.min(100, Math.max(0, Math.round((getPageScrollTop() / maxScroll) * 100)));
    }
    if (tocPctEl) tocPctEl.textContent = `${pct}%`;
    if (tocFillEl) tocFillEl.style.width = `${pct}%`;

    // 2. 联动高亮当前阅读章节（点击跳转后的短暂平滑滚动期间跳过覆盖）
    if (!tocHeadings.length || Date.now() < tocClickLockUntil) return;

    let currentId = tocHeadings[0].id;
    if (innerScroll) {
      const threshold = mainScrollEl.scrollTop + 64;
      for (const h of tocHeadings) {
        const el = document.getElementById(h.id);
        if (el && getOffsetTopWithin(el, mainScrollEl) <= threshold) {
          currentId = h.id;
        }
      }
    } else {
      const threshold = 115;
      for (const h of tocHeadings) {
        const el = document.getElementById(h.id);
        if (el && el.getBoundingClientRect().top <= threshold) {
          currentId = h.id;
        }
      }
    }

    tocLinkEls.forEach((btn) => {
      const isActive = btn.dataset.targetId === currentId;
      const wasActive = btn.classList.contains("active");
      btn.classList.toggle("active", isActive);
      if (isActive && !wasActive) {
        btn.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    });
  }

  function scheduleTocUpdate() {
    if (!activePostId || tocRafPending) return;
    tocRafPending = true;
    requestAnimationFrame(() => {
      tocRafPending = false;
      updateTocActiveAndProgress();
    });
  }

  function renderReadingToc(post) {
    const tocListEl = document.getElementById("toc-list");
    const tocFooterEl = document.getElementById("toc-footer");
    if (!tocListEl || !tocFooterEl) return;

    if (tocHeadings.length) {
      tocListEl.innerHTML = tocHeadings
        .map(
          (h, idx) => `
          <button type="button" class="toc-link ${h.level === 3 ? "toc-sub" : ""} ${idx === 0 ? "active" : ""}" data-target-id="${h.id}">
            ${escapeHtml(h.title)}
          </button>`
        )
        .join("");
    } else {
      tocListEl.innerHTML = `<p class="toc-empty">本文无二级章节，直接畅读即可～</p>`;
    }

    tocPctEl = document.getElementById("toc-progress-pct");
    tocFillEl = document.getElementById("toc-progress-fill");
    tocLinkEls = Array.from(tocListEl.querySelectorAll("[data-target-id]"));

    tocLinkEls.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.targetId);
        if (!target) return;
        tocClickLockUntil = Date.now() + 500;
        tocLinkEls.forEach((el) => el.classList.toggle("active", el === btn));
        if (isInnerScrollMode()) {
          const top = Math.max(0, getOffsetTopWithin(target, mainScrollEl) - 18);
          mainScrollEl.scrollTo({ top, behavior: "smooth" });
        } else {
          const top = Math.max(0, getPageScrollTop() + target.getBoundingClientRect().top - 84);
          window.scrollTo({ top, behavior: "smooth" });
        }
      });
    });

    const posts = cfg.posts || [];
    const curIdx = posts.findIndex((p) => p.id === post.id);
    const prevPost = curIdx > 0 ? posts[curIdx - 1] : null;
    const nextPost = curIdx >= 0 && curIdx < posts.length - 1 ? posts[curIdx + 1] : null;

    tocFooterEl.innerHTML = `
      <div class="toc-nav-row">
        <button type="button" class="toc-switch-btn" id="toc-prev-btn" ${prevPost ? "" : "disabled"} title="${prevPost ? escapeHtml(prevPost.title) : "已是最新一篇"}">← 上一篇</button>
        <button type="button" class="toc-switch-btn" id="toc-next-btn" ${nextPost ? "" : "disabled"} title="${nextPost ? escapeHtml(nextPost.title) : "已是最后一篇"}">下一篇 →</button>
      </div>
      <button type="button" class="toc-list-back-btn" id="toc-list-back-btn">返回文章列表</button>
    `;

    const prevBtn = document.getElementById("toc-prev-btn");
    const nextBtn = document.getElementById("toc-next-btn");
    const backListBtn = document.getElementById("toc-list-back-btn");

    if (prevBtn && prevPost) {
      prevBtn.addEventListener("click", () => openPost(prevPost.id));
    }
    if (nextBtn && nextPost) {
      nextBtn.addEventListener("click", () => openPost(nextPost.id));
    }
    if (backListBtn) {
      backListBtn.addEventListener("click", () => {
        activePostId = null;
        setReadingFocus(false);
        renderPostsTab();
      });
    }

    requestAnimationFrame(updateTocActiveAndProgress);
  }

  function openPost(postId) {
    activeTab = "posts";
    activePostId = postId;
    document.querySelectorAll(".circle-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === "posts");
    });
    renderPostsTab();
    mainScrollEl.scrollTop = 0;
    if (!isInnerScrollMode()) window.scrollTo({ top: 0 });
  }

  function renderPostsTab() {
    if (activePostId) {
      const post = cfg.posts.find((p) => p.id === activePostId);
      if (post) {
        setReadingFocus(true);
        const bodyHtml = renderArticleBlocks(post.content || []);
        mainScrollEl.innerHTML = `
          <button type="button" class="article-back" id="article-back-btn">← 返回文章列表</button>
          <div class="sub-card">
            ${
              post.cover
                ? `
            <div class="article-cover-wrap">
              <img class="article-cover-img" src="${escapeHtml(post.cover)}" alt="${escapeHtml(post.title)}" data-lightbox-src="${escapeHtml(post.cover)}" data-lightbox-cap="${escapeHtml(post.title)}" />
            </div>`
                : ""
            }
            <div class="post-meta">
              <span class="post-cat">${escapeHtml(post.category)}</span>
              <span>${escapeHtml(post.date)}</span>
              <span>约 ${post.words} 字 · ${post.readMinutes} 分钟阅读</span>
            </div>
            <h1 style="font-size:22px;margin:8px 0 16px;line-height:1.35;">${escapeHtml(post.title)}</h1>
            <div class="article-body">
              ${bodyHtml}
            </div>
            <div class="article-actions">
              <button type="button" class="like-btn" id="post-like-btn" data-post-id="${post.id}">
                <svg class="like-heart" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M12 21s-6.7-4.35-9.33-8.15C.6 9.85 2.02 5.5 5.9 4.5c2.12-.55 4.35.3 6.1 2.15 1.75-1.85 3.98-2.7 6.1-2.15 3.88 1 5.3 5.35 3.23 8.35C18.7 16.65 12 21 12 21Z"></path>
                </svg>
                <span class="like-text" id="post-like-text">赞一下</span>
                <span class="like-count" id="post-like-count">--</span>
              </button>
              <span class="article-actions-tip">喜欢这篇的话，顺手点个赞或留条评论吧～</span>
            </div>
          </div>

          <div class="sub-card comments-card">
            <div class="sub-card-head">
              <div class="sub-card-title">Comments · 评论区</div>
              <div class="sub-card-desc" id="comments-desc">欢迎留下你的想法</div>
            </div>
            <div id="comments-mount"></div>
          </div>
        `;
        document.getElementById("article-back-btn").addEventListener("click", () => {
          activePostId = null;
          setReadingFocus(false);
          renderPostsTab();
        });
        renderReadingToc(post);
        bindArticleImageLightbox();
        initPostLike(post.id);
        initPostComments(post);
        return;
      }
    }

    setReadingFocus(false);
    const categories = cfg.postCategories || ["全部", "生活随笔", "技术思考"];
    const filteredPosts =
      activeCategory === "全部"
        ? cfg.posts
        : cfg.posts.filter((p) => p.category === activeCategory);

    mainScrollEl.innerHTML = `
      <div class="panel-heading">
        <h1 class="panel-title">Quest Log</h1>
        <span class="panel-jp">ブログ記事</span>
      </div>
      <p class="panel-sub">长文存档点 · 点击任意卡片展开阅读</p>
      <div class="cat-filter-bar" role="tablist" aria-label="文章分类筛选">
        ${categories
          .map((cat) => {
            const count =
              cat === "全部"
                ? cfg.posts.length
                : cfg.posts.filter((p) => p.category === cat).length;
            return `<button type="button" class="cat-pill ${activeCategory === cat ? "active" : ""}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)} <small>${count}</small></button>`;
          })
          .join("")}
      </div>
      <div class="post-list">
        ${
          filteredPosts.length
            ? filteredPosts
                .map(
                  (post) => `
          <article class="post-card ${post.cover ? "has-cover" : ""}" data-post-id="${post.id}">
            ${
              post.cover
                ? `
            <div class="post-thumb-wrap">
              <img class="post-thumb" src="${escapeHtml(post.cover)}" alt="${escapeHtml(post.title)}" loading="lazy" />
            </div>`
                : ""
            }
            <div class="post-card-body">
              <div class="post-meta">
                <span class="post-cat">${escapeHtml(post.category)}</span>
                <span>${escapeHtml(post.date)}</span>
                <span>${post.words} 字</span>
              </div>
              <h2 class="post-title">${escapeHtml(post.title)}</h2>
              <p class="post-summary">${escapeHtml(post.summary)}</p>
            </div>
          </article>`
                )
                .join("")
            : `<p class="comment-empty">该分类下还没有文章，敬请期待～</p>`
        }
      </div>
    `;

    mainScrollEl.querySelectorAll("[data-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCategory = btn.dataset.cat;
        renderPostsTab();
      });
    });

    mainScrollEl.querySelectorAll("[data-post-id]").forEach((card) => {
      card.addEventListener("click", () => {
        openPost(card.dataset.postId);
      });
    });
  }

  function renderMemosTab() {
    mainScrollEl.innerHTML = `
      <div class="panel-heading">
        <h1 class="panel-title">Messages</h1>
        <span class="panel-jp">つぶやき</span>
      </div>
      <p class="panel-sub">深夜碎碎念与日常切片</p>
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
        <p class="about-bio-text">${p.bio}</p>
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
          <div class="sub-card-title">关于本站 · About This Blog</div>
        </div>
        <p class="about-site-text">
          这是 Jason 的个人博客，采用 3D HUD 环幕与 2D 阅读双模式，用来记录大学日常、看番打游戏的随想和写下的长文。按住背景可以自由拖拽旋转视角，点击右上角可随时切回简洁的 2D 阅读模式。
        </p>
      </div>
    `;
  }

  function switchTab(tab) {
    activeTab = tab;
    activePostId = null;
    setReadingFocus(false);
    document.querySelectorAll(".circle-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    document.querySelectorAll("[data-toc-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tocTab === tab);
    });
    if (tab === "featured") renderFeaturedTab();
    else if (tab === "status") renderStatusTab();
    else if (tab === "posts") renderPostsTab();
    else if (tab === "memos") renderMemosTab();
    else if (tab === "about") renderAboutTab();
    mainScrollEl.scrollTop = 0;
  }

  function bindArticleImageLightbox() {
    const lightbox = document.getElementById("img-lightbox");
    const lbImg = document.getElementById("lightbox-img");
    const lbCap = document.getElementById("lightbox-caption");
    if (!lightbox || !lbImg) return;

    mainScrollEl.querySelectorAll("[data-lightbox-src]").forEach((img) => {
      img.addEventListener("click", () => {
        lbImg.src = img.dataset.lightboxSrc;
        lbImg.alt = img.dataset.lightboxCap || "";
        if (lbCap) {
          lbCap.textContent = img.dataset.lightboxCap || "";
          lbCap.hidden = !img.dataset.lightboxCap;
        }
        lightbox.hidden = false;
      });
    });
  }

  function getFovPercent() {
    return Math.round(100 + (cam.targetFovOffset / 400) * 100);
  }

  function showFovToast() {
    showToast(`FOV ${getFovPercent()}%`);
  }

  // ==================== 3. 3D 视角拖拽 & 2D/3D 切换 & 深色模式 ====================
  const mobileMedia = window.matchMedia("(max-width: 768px)");

  function getGiscusTheme() {
    return htmlEl.getAttribute("data-theme") === "dark" ? "dark_dimmed" : "light";
  }

  function syncGiscusTheme() {
    const iframe = document.querySelector("iframe.giscus-frame");
    if (!iframe || !iframe.contentWindow) return;
    iframe.contentWindow.postMessage(
      { giscus: { setConfig: { theme: getGiscusTheme() } } },
      "https://giscus.app"
    );
  }

  function setTheme(theme, silent = false) {
    const next = theme === "dark" ? "dark" : "light";
    htmlEl.setAttribute("data-theme", next);
    const btn = document.getElementById("theme-toggle-btn");
    if (btn) {
      btn.title = next === "dark" ? "切换浅色模式（默认同步系统）" : "切换深色模式（默认同步系统）";
      btn.setAttribute("aria-pressed", next === "dark" ? "true" : "false");
    }
    syncGiscusTheme();
    if (notifyCanvasStateChange) notifyCanvasStateChange();
    if (!silent) {
      showToast(next === "dark" ? "已切换至深色模式" : "已切换至浅色模式");
    }
  }

  function initTheme() {
    // 清除旧版本缓存，始终优先同步系统深浅色设置
    localStorage.removeItem("blog_theme");
    const themeMedia = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");
    if (!themeMedia) {
      setTheme("light", true);
      return;
    }

    setTheme(themeMedia.matches ? "dark" : "light", true);

    const onSystemThemeChange = (e) => {
      setTheme(e.matches ? "dark" : "light", true);
    };
    if (typeof themeMedia.addEventListener === "function") {
      themeMedia.addEventListener("change", onSystemThemeChange);
    } else if (typeof themeMedia.addListener === "function") {
      themeMedia.addListener(onSystemThemeChange);
    }
  }

  function setMode(mode, silent = false) {
    const finalMode = mobileMedia.matches ? "2d" : mode;
    htmlEl.setAttribute("data-mode", finalMode);
    document.querySelectorAll("[data-mode-btn]").forEach((b) => {
      b.classList.toggle("active", b.dataset.modeBtn === finalMode);
    });
    viewDockEl.hidden = true;
    if (notifyCanvasStateChange) notifyCanvasStateChange();
    if (!silent) {
      showToast(finalMode === "3d" ? "已切换至 3D 环幕视角" : "已切换至 2D 阅读视图");
    }
  }

  function initMobileModeGuard() {
    if (mobileMedia.matches) {
      setMode("2d", true);
    }
    const onChange = (e) => {
      if (e.matches) {
        setMode("2d", true);
      }
    };
    if (typeof mobileMedia.addEventListener === "function") {
      mobileMedia.addEventListener("change", onChange);
    } else if (typeof mobileMedia.addListener === "function") {
      mobileMedia.addListener(onChange);
    }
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

    document.querySelectorAll("[data-toc-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tocTab));
    });

    // 底部一键回到主页按钮（回到推荐阅读首页）
    const homeBtn = document.getElementById("home-btn");
    if (homeBtn) {
      homeBtn.addEventListener("click", () => {
        switchTab("featured");
        recenterCamera();
      });
    }

    // 鼠标滚轮缩放 3D FOV（在可滚动正文/目录区域内优先正常滚动，避免冲突）
    stageEl.addEventListener(
      "wheel",
      (e) => {
        if (htmlEl.getAttribute("data-mode") !== "3d") return;
        const scrollable = e.target.closest(".main-scroll, .toc-list, .side-heatmap-wrap");
        if (scrollable && !e.ctrlKey && !e.altKey) {
          const canScrollY = scrollable.scrollHeight > scrollable.clientHeight + 2;
          if (canScrollY) return;
        }
        e.preventDefault();
        const step = -Math.sign(e.deltaY) * 26;
        // 仅限制缩小下限（50%），放大上限放宽至 500%（+1000）
        cam.targetFovOffset = Math.max(-200, Math.min(600, cam.targetFovOffset + step));
        showFovToast();
      },
      { passive: false }
    );

    const resetFovDockBtn = document.getElementById("reset-fov-dock-btn");
    if (resetFovDockBtn) {
      resetFovDockBtn.addEventListener("click", () => {
        cam.targetFovOffset = 0;
        viewDockEl.hidden = true;
        showToast("FOV 已重置为 100%");
      });
    }

    // 文章阅读滚动时用 rAF 单帧节流高亮目录项并同步阅读进度（兼容 3D 内部滚动与 2D 页面滚动）
    mainScrollEl.addEventListener("scroll", scheduleTocUpdate, { passive: true });
    window.addEventListener("scroll", scheduleTocUpdate, { passive: true });

    // 图片灯箱关闭逻辑
    const lightbox = document.getElementById("img-lightbox");
    const lbClose = document.getElementById("lightbox-close");
    if (lightbox) {
      lightbox.addEventListener("click", (e) => {
        if (e.target === lightbox || e.target === lbClose) {
          lightbox.hidden = true;
        }
      });
    }
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && lightbox && !lightbox.hidden) {
        lightbox.hidden = true;
      }
    });

    const themeBtn = document.getElementById("theme-toggle-btn");
    if (themeBtn) {
      themeBtn.addEventListener("click", () => {
        const next = htmlEl.getAttribute("data-theme") === "dark" ? "light" : "dark";
        setTheme(next);
      });
    }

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
        setReadingFocus(false);
        renderPostsTab();
      } else if (activeTab !== "featured") {
        switchTab("featured");
      } else {
        recenterCamera();
      }
    });

    // 鼠标 / 触控拖拽旋转 3D 环幕
    stageEl.addEventListener("pointerdown", (e) => {
      if (htmlEl.getAttribute("data-mode") !== "3d") return;
      // 点击交互控件或主内容滚动区时不触发拖拽
      if (e.target.closest("button, a, input, .main-scroll, .quick-cell, .side-heatmap-wrap, .toc-card")) return;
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
      cam.targetY = Math.max(-24, Math.min(24, cam.targetY - dx * 0.09));
      cam.targetX = Math.max(-11, Math.min(11, cam.targetX + dy * 0.07));
    });

    window.addEventListener("pointerup", () => {
      cam.dragging = false;
      stageEl.classList.remove("dragging");
    });
  }

  // ==================== 4. Canvas 日/夜全景图背景（按需懒加载 + 2D/后台自动休眠） ====================
  function initCanvas() {
    const canvas = document.getElementById("bg-canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
    let w = window.innerWidth;
    let h = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let vignetteLight = null;
    let vignetteDark = null;
    let rafId = null;
    let lastRingTransform = "";

    function rebuildVignettes() {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const r0 = Math.min(w, h) * 0.35;
      const r1 = Math.max(w, h) * 0.78;

      vignetteLight = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
      vignetteLight.addColorStop(0, "rgba(10, 15, 28, 0)");
      vignetteLight.addColorStop(1, "rgba(15, 23, 42, 0.24)");

      vignetteDark = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
      vignetteDark.addColorStop(0, "rgba(10, 15, 28, 0)");
      vignetteDark.addColorStop(1, "rgba(6, 10, 22, 0.38)");
    }

    function resizeCanvas() {
      w = window.innerWidth;
      h = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      rebuildVignettes();
      renderOnceOrResume();
    }

    // 按需懒加载日/夜背景图（手机端使用 1280px 轻量版，首次仅加载当前主题，显存减半）
    const isSmallScreen = () => window.innerWidth <= 768;
    const bgCfg = cfg.background || {};
    const panoState = {
      day: { img: null, ready: false, loading: false },
      night: { img: null, ready: false, loading: false }
    };

    function ensurePanoLoaded(kind) {
      const slot = panoState[kind];
      if (slot.ready || slot.loading) return;
      slot.loading = true;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        slot.img = img;
        slot.ready = true;
        slot.loading = false;
        renderOnceOrResume();
      };
      img.onerror = () => {
        slot.loading = false;
      };
      if (kind === "dark" || kind === "night") {
        img.src = (isSmallScreen() && bgCfg.panoramaDarkMobileUrl) || bgCfg.panoramaDarkUrl || "image/bg-night.webp";
      } else {
        img.src = (isSmallScreen() && bgCfg.panoramaMobileUrl) || bgCfg.panoramaUrl || "image/bg-day.webp";
      }
    }

    const motes = Array.from({ length: 30 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 2.0 + 0.7,
      vy: -(Math.random() * 0.00018 + 0.00006),
      vx: (Math.random() - 0.5) * 0.0001,
      a: Math.random() * 0.45 + 0.18
    }));

    function drawPanorama(img, is3D, isDark, zoomScale) {
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      if (!iw || !ih) return { yawShift: 0, pitchShift: 0 };

      const usableTop = ih * 0.05;
      const usableH = ih * 0.85;

      const effectiveRadius = 920;
      const maxYawPx = Math.tan((24 * Math.PI) / 180) * effectiveRadius;
      const maxPitchPx = Math.tan((11 * Math.PI) / 180) * effectiveRadius;

      const fovScale = is3D ? Math.max(0.96, Math.min(1.55, 1.0 + (zoomScale - 1) * 0.35)) : 1.0;
      const minScaleX = is3D ? (w + maxYawPx * 2 + 24) / iw : (w * 1.04) / iw;
      const minScaleY = is3D ? (h + maxPitchPx * 2 + 24) / usableH : (h * 1.04) / usableH;
      const coverScale = Math.max(minScaleX, minScaleY, Math.max(w / iw, h / usableH) * fovScale);

      const drawW = iw * coverScale;
      const drawH = usableH * coverScale;

      const rotYRad = (cam.rotY * Math.PI) / 180;
      const rotXRad = (cam.rotX * Math.PI) / 180;
      const yawShift = is3D ? -Math.tan(rotYRad) * effectiveRadius : 0;
      const pitchShift = is3D ? Math.tan(rotXRad) * effectiveRadius : 0;

      const maxOffsetX = Math.max(0, (drawW - w) * 0.5);
      const maxOffsetY = Math.max(0, (drawH - h) * 0.5);
      const drawX = (w - drawW) * 0.5 + Math.max(-maxOffsetX, Math.min(maxOffsetX, yawShift));
      const drawY = (h - drawH) * 0.5 + Math.max(-maxOffsetY, Math.min(maxOffsetY, pitchShift));

      ctx.drawImage(img, 0, usableTop, iw, usableH, drawX, drawY, drawW, drawH);

      ctx.fillStyle = isDark ? vignetteDark : vignetteLight;
      ctx.fillRect(0, 0, w, h);

      return { yawShift, pitchShift };
    }

    function drawFrame(now) {
      const t = now * 0.001;
      const is3D = htmlEl.getAttribute("data-mode") === "3d";
      const isDark = htmlEl.getAttribute("data-theme") === "dark";

      // 仅按需加载当前主题对应的背景图
      ensurePanoLoaded(isDark ? "night" : "day");

      let zoomScale = 1;
      if (is3D) {
        const isReading = htmlEl.getAttribute("data-reading") === "true";
        const floatAmp = isReading ? 0.14 : 1;
        const floatX = cam.floatEnabled ? Math.sin(t * 0.55) * 0.45 * floatAmp : 0;
        const floatY = cam.floatEnabled ? Math.cos(t * 0.42) * 0.65 * floatAmp : 0;
        cam.rotX += (cam.targetX + floatX - cam.rotX) * 0.08;
        cam.rotY += (cam.targetY + floatY - cam.rotY) * 0.08;
        cam.fovOffset += (cam.targetFovOffset - cam.fovOffset) * 0.12;
        cam.focusZ += (cam.targetFocusZ - cam.focusZ) * 0.1;

        const baseZ = Math.min(620, Math.max(360, Math.min(w * 0.44, h * 0.78)));
        const totalOffset = cam.fovOffset + cam.focusZ;
        const safeZ = Math.min(720, Math.max(240, baseZ + Math.min(totalOffset, 160) * 0.65));
        zoomScale = Math.max(0.68, Math.min(2.15, 1 + (totalOffset / 400) * 0.58));

        const pivotZ = 680;
        const depthOffset = safeZ - pivotZ;
        const nextTransform = `translateZ(${pivotZ}px) rotateX(${cam.rotX.toFixed(2)}deg) rotateY(${cam.rotY.toFixed(2)}deg) translateZ(${depthOffset.toFixed(1)}px) scale(${zoomScale.toFixed(4)})`;
        if (nextTransform !== lastRingTransform) {
          ringEl.style.transform = nextTransform;
          lastRingTransform = nextTransform;
        }
      }

      const activePano = isDark
        ? (panoState.night.ready ? panoState.night.img : (panoState.day.ready ? panoState.day.img : null))
        : (panoState.day.ready ? panoState.day.img : (panoState.night.ready ? panoState.night.img : null));

      let shift = { yawShift: 0, pitchShift: 0 };
      if (activePano) {
        shift = drawPanorama(activePano, is3D, isDark, zoomScale);
      } else {
        const fallback = ctx.createLinearGradient(0, 0, 0, h);
        fallback.addColorStop(0, isDark ? "#0b1224" : "#3a557c");
        fallback.addColorStop(1, isDark ? "#1a263f" : "#9db2c8");
        ctx.fillStyle = fallback;
        ctx.fillRect(0, 0, w, h);
      }

      // 仅在 3D 模式下渲染飘动微光粒子（2D/手机端保持纯静止背景零持续重绘）
      if (is3D) {
        const rgb = isDark ? "219, 234, 254" : "255, 244, 214";
        const alphaScale = isDark ? 0.72 : 0.65;
        motes.forEach((m) => {
          m.y += m.vy;
          m.x += m.vx;
          if (m.y < -0.05) m.y = 1.05;
          if (m.x < -0.05) m.x = 1.05;
          if (m.x > 1.05) m.x = -0.05;
          ctx.fillStyle = `rgba(${rgb}, ${(m.a * alphaScale).toFixed(2)})`;
          ctx.beginPath();
          const mx = ((m.x * w + shift.yawShift * 0.85) % w + w) % w;
          const my = ((m.y * h + shift.pitchShift * 0.85) % h + h) % h;
          ctx.arc(mx, my, m.r, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }

    function stopLoop() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function loop(now) {
      rafId = null;
      if (document.hidden) return;
      drawFrame(now);
      if (htmlEl.getAttribute("data-mode") === "3d") {
        rafId = requestAnimationFrame(loop);
      }
    }

    function renderOnceOrResume() {
      stopLoop();
      if (document.hidden) return;
      if (htmlEl.getAttribute("data-mode") === "3d") {
        rafId = requestAnimationFrame(loop);
      } else {
        // 2D / 手机端只绘制当前静态帧后立即休眠，CPU/GPU 占用归零
        drawFrame(performance.now());
      }
    }

    notifyCanvasStateChange = renderOnceOrResume;
    window.addEventListener("resize", resizeCanvas);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stopLoop();
      else renderOnceOrResume();
    });

    resizeCanvas();
  }

  // ==================== 5. 访客互动：浏览量 / 点赞 / 评论 ====================
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  async function initViewsCounter() {
    const pvEl = document.getElementById("site-views-count");
    if (!pvEl) return;

    const storageKey = "blog_local_site_pv";
    const namespace = (cfg.interactions && cfg.interactions.likeNamespace) || "jbrotherno-blog";
    const baseOffset = (cfg.interactions && Number(cfg.interactions.viewsBaseOffset)) || 0;
    const hitUrl = `https://abacus.jasoncameron.dev/hit/${encodeURIComponent(namespace)}/site-views`;

    const cached = parseInt(localStorage.getItem(storageKey) || "0", 10) || 0;
    if (cached > 0) {
      pvEl.textContent = Math.max(cached, baseOffset).toLocaleString();
    }

    try {
      const res = await fetch(hitUrl, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.value === "number") {
          const total = data.value + baseOffset;
          pvEl.textContent = total.toLocaleString();
          localStorage.setItem(storageKey, String(total));
          return;
        }
      }
    } catch {
      // 离线或接口受限时回退本地计数
    }

    const fallback = Math.max(cached, baseOffset) + 1;
    localStorage.setItem(storageKey, String(fallback));
    pvEl.textContent = fallback.toLocaleString();
  }

  async function initPostLike(postId) {
    const btn = document.getElementById("post-like-btn");
    const countEl = document.getElementById("post-like-count");
    const textEl = document.getElementById("post-like-text");
    if (!btn || !countEl || !textEl) return;

    const likedKey = `blog_liked_${postId}`;
    const localCountKey = `blog_like_count_${postId}`;
    const namespace = (cfg.interactions && cfg.interactions.likeNamespace) || "jbrotherno-blog";
    const safeKey = `post-${postId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const encodedNs = encodeURIComponent(namespace);
    const encodedKey = encodeURIComponent(safeKey);
    const getUrl = `https://abacus.jasoncameron.dev/get/${encodedNs}/${encodedKey}`;
    const hitUrl = `https://abacus.jasoncameron.dev/hit/${encodedNs}/${encodedKey}`;

    let isLiked = localStorage.getItem(likedKey) === "1";
    let currentCount = parseInt(localStorage.getItem(localCountKey) || "0", 10) || 0;

    function syncUI() {
      btn.classList.toggle("liked", isLiked);
      textEl.textContent = isLiked ? "已点赞" : "赞一下";
      countEl.textContent = String(currentCount);
    }

    syncUI();

    // 从 Abacus 云端拉取真实点赞数（支持 HTTPS + CORS，免认证）
    try {
      const res = await fetch(getUrl, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.value === "number") {
          currentCount = data.value;
          localStorage.setItem(localCountKey, String(currentCount));
          syncUI();
        }
      } else if (res.status === 404) {
        currentCount = 0;
        localStorage.setItem(localCountKey, "0");
        syncUI();
      }
    } catch {
      // 离线或接口受限时保留本地数值
    }

    btn.addEventListener("click", async () => {
      if (isLiked) {
        showToast("你已经为这篇文章点过赞啦");
        return;
      }

      isLiked = true;
      currentCount += 1;
      localStorage.setItem(likedKey, "1");
      localStorage.setItem(localCountKey, String(currentCount));
      btn.classList.add("pop");
      setTimeout(() => btn.classList.remove("pop"), 420);
      syncUI();
      showToast("感谢点赞！");

      try {
        const res = await fetch(hitUrl, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.value === "number") {
            currentCount = data.value;
            localStorage.setItem(localCountKey, String(currentCount));
            syncUI();
          }
        }
      } catch {
        // 离线时已更新本地状态
      }
    });
  }

  function initPostComments(post) {
    const mountEl = document.getElementById("comments-mount");
    const descEl = document.getElementById("comments-desc");
    if (!mountEl) return;

    const giscusCfg = cfg.interactions && cfg.interactions.giscus;
    const isGiscusReady = Boolean(giscusCfg && giscusCfg.repo && giscusCfg.repoId && giscusCfg.categoryId);

    if (isGiscusReady) {
      if (descEl) descEl.textContent = "由 GitHub Discussions 驱动 · 使用 GitHub 账号即可发表评论";
      mountEl.innerHTML = "";
      const script = document.createElement("script");
      script.src = "https://giscus.app/client.js";
      script.async = true;
      script.crossOrigin = "anonymous";
      script.setAttribute("data-repo", giscusCfg.repo);
      script.setAttribute("data-repo-id", giscusCfg.repoId);
      script.setAttribute("data-category", giscusCfg.category || "Announcements");
      script.setAttribute("data-category-id", giscusCfg.categoryId);
      script.setAttribute("data-mapping", "specific");
      script.setAttribute("data-term", post.id);
      script.setAttribute("data-strict", "0");
      script.setAttribute("data-reactions-enabled", "1");
      script.setAttribute("data-emit-metadata", "0");
      script.setAttribute("data-input-position", "top");
      script.setAttribute("data-theme", getGiscusTheme());
      script.setAttribute("data-lang", giscusCfg.lang || "zh-CN");
      mountEl.appendChild(script);
      return;
    }

    // 未配置 Giscus 时提供本地留言预览模式 + 清晰的配置指引
    if (descEl) descEl.textContent = "本地预览模式 · 填入 data.js 中的 Giscus 参数即可启用 GitHub 全网评论";
    const storageKey = `blog_local_comments_${post.id}`;

    function loadComments() {
      try {
        return JSON.parse(localStorage.getItem(storageKey) || "[]");
      } catch {
        return [];
      }
    }

    function renderLocalComments() {
      const list = loadComments();
      mountEl.innerHTML = `
        <div class="giscus-hint">
          部署到 GitHub.io 后，前往 <a href="https://giscus.app/zh-CN" target="_blank" rel="noopener noreferrer">giscus.app</a> 开启仓库 Discussions 并将参数填入 <code>data.js</code> 的 <code>interactions.giscus</code>，即可让所有访客跨设备评论。当前可先在本地试写留言：
        </div>
        <form class="local-comment-form" id="local-comment-form">
          <input type="text" id="comment-author" class="comment-input" placeholder="你的昵称（选填，默认 访客）" maxlength="24" />
          <textarea id="comment-body" class="comment-textarea" rows="3" placeholder="写下你的想法..." required maxlength="500"></textarea>
          <div class="comment-form-foot">
            <span class="comment-count-label">共 ${list.length} 条留言</span>
            <button type="submit" class="comment-submit-btn">发送留言</button>
          </div>
        </form>
        <div class="comment-list">
          ${
            list.length
              ? list
                  .map(
                    (c) => `
              <div class="comment-item">
                <div class="comment-meta">
                  <span class="comment-author">${escapeHtml(c.author)}</span>
                  <span class="comment-time">${escapeHtml(c.time)}</span>
                </div>
                <p class="comment-text">${escapeHtml(c.text)}</p>
              </div>`
                  )
                  .join("")
              : `<p class="comment-empty">还没有留言，来做第一个发言的人吧。</p>`
          }
        </div>
      `;

      const form = document.getElementById("local-comment-form");
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const authorInput = document.getElementById("comment-author");
        const bodyInput = document.getElementById("comment-body");
        const text = bodyInput.value.trim();
        if (!text) return;
        const author = authorInput.value.trim() || "访客";
        const now = new Date();
        const timeStr = `${formatLocalISO(now)} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        const updated = [{ author, text, time: timeStr }, ...loadComments()];
        localStorage.setItem(storageKey, JSON.stringify(updated));
        showToast("留言已发表（本地预览）");
        renderLocalComments();
      });
    }

    renderLocalComments();
  }

  // ==================== 6. 会话计时器 ====================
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

  initTheme();
  initMobileModeGuard();
  initHUD();
  initViewsCounter();
  bindEvents();
  switchTab("featured");
  initCanvas();
  initSessionTimer();
})();
