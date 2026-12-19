/* 启航精品托管 · 家长端交互
   内容来自 /api/content（本地服务）或 window.QIHANG_CONTENT_URL（静态部署），
   所有用户输入均经过文本转义后再渲染。 */
(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const state = {
    content: null,
    galleryFilter: '全部',
    galleryItems: [],
    lightboxIndex: 0,
    countdownTimer: null,
    menuOpen: false,
    lastFocus: null,
    toastTimer: null
  };

  const ADV_ICONS = ['heart', 'shield', 'sparkles', 'people'];
  const PILLAR_ICONS = { move: 'bolt', craft: 'palette', study: 'book' };
  const CONTENT_URL = window.QIHANG_CONTENT_URL || '/api/content';

  /* ------------------------------ 工具函数 ------------------------------ */

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[char]));
  }

  function nl2br(value) {
    return esc(value).replace(/\r?\n/g, '<br>');
  }

  function icon(name) {
    return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  }

  function marked(value) {
    return esc(value).replace(/\*\*(.+?)\*\*/g, '<span class="mark">$1</span>');
  }

  function safeImageUrl(value) {
    const url = String(value || '').trim();
    if (!url) return '';
    if (/^(https?:\/\/|\/|\.\/)/i.test(url)) return url;
    return '';
  }

  function phoneHref(phone) {
    const cleaned = String(phone || '').replace(/[^\d+]/g, '');
    return `tel:${cleaned}`;
  }

  function formatDeadline(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Shanghai'
      }).format(date).replace(/\s+/g, ' ');
    } catch (_) {
      return '';
    }
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  /* ------------------------------ Toast ------------------------------ */

  function showToast(message) {
    const toast = $('#toast');
    if (!toast) return;
    toast.textContent = message;

    if (typeof toast.showPopover === 'function') {
      try {
        if (toast.matches(':popover-open')) toast.hidePopover();
        toast.showPopover();
      } catch (_) {
        toast.classList.add('is-visible');
      }
    } else {
      toast.classList.add('is-visible');
    }

    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      if (typeof toast.hidePopover === 'function') {
        try { toast.hidePopover(); } catch (_) { /* ignore */ }
      }
      toast.classList.remove('is-visible');
    }, 2400);
  }

  /* ------------------------------ 复制电话 ------------------------------ */

  function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, area.value.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_) {
      ok = false;
    }
    area.remove();
    return ok;
  }

  async function copyPhone() {
    const phone = state.content?.site?.phone || '13582840655';
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(phone);
        ok = true;
      } else {
        ok = fallbackCopy(phone);
      }
    } catch (_) {
      ok = fallbackCopy(phone);
    }
    showToast(ok ? `电话号码已复制：${phone}` : `复制失败，请手动记录：${phone}`);
  }

  /* ------------------------------ 弹窗 ------------------------------ */

  const dialogs = {};

  function cacheDialogs() {
    dialogs.wechat = $('#wechatDialog');
    dialogs.coming = $('#comingDialog');
    dialogs.gallery = $('#galleryDialog');
  }

  function syncModalClass() {
    const anyOpen = Object.values(dialogs).some((dialog) => dialog && dialog.open);
    document.body.classList.toggle('modal-open', anyOpen);
  }

  function setupDialogBehaviour() {
    Object.values(dialogs).forEach((dialog) => {
      if (!dialog) return;
      dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const inside =
          event.clientX >= rect.left && event.clientX <= rect.right &&
          event.clientY >= rect.top && event.clientY <= rect.bottom;
        if (!inside) dialog.close();
      });
      dialog.addEventListener('close', syncModalClass);
    });
  }

  function openWechatDialog() {
    closeMenu({ restoreFocus: false });
    if (!dialogs.wechat) return;
    Object.values(dialogs).forEach((dialog) => {
      if (dialog && dialog !== dialogs.wechat && dialog.open) dialog.close();
    });
    if (!dialogs.wechat.open) dialogs.wechat.showModal();
    syncModalClass();
  }

  function openComingDialog() {
    closeMenu({ restoreFocus: false });
    if (!dialogs.coming) return;
    Object.values(dialogs).forEach((dialog) => {
      if (dialog && dialog !== dialogs.coming && dialog.open) dialog.close();
    });
    if (!dialogs.coming.open) dialogs.coming.showModal();
    syncModalClass();
  }

  function closeNearestDialog(button) {
    const dialog = button.closest('dialog');
    if (dialog) dialog.close();
  }

  /* ------------------------------ 移动端菜单 ------------------------------ */

  function setMenu(open) {
    const menu = $('#mobileMenu');
    const scrim = $('#menuScrim');
    const toggle = $('.nav-toggle');
    if (!menu || !scrim || !toggle) return;

    state.menuOpen = open;
    menu.classList.toggle('is-open', open);
    menu.setAttribute('aria-hidden', String(!open));
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
    scrim.hidden = !open;
    document.body.classList.toggle('menu-open', open);

    if (open) {
      state.lastFocus = document.activeElement;
      window.setTimeout(() => {
        const close = $('[data-close-menu]', menu);
        if (close) close.focus();
      }, 120);
    }
  }

  function openMenu() {
    setMenu(true);
  }

  function closeMenu({ restoreFocus = true } = {}) {
    if (!state.menuOpen) return;
    setMenu(false);
    if (restoreFocus) {
      const toggle = $('.nav-toggle');
      if (toggle && typeof toggle.focus === 'function') toggle.focus();
    }
  }

  function trapMenuFocus(event) {
    if (!state.menuOpen || event.key !== 'Tab') return;
    const menu = $('#mobileMenu');
    const focusable = $$('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])', menu)
      .filter((node) => node.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------ 内容渲染 ------------------------------ */

  function renderSite(content) {
    const site = content.site;
    const winter = content.modes.holiday.winter;

    document.title = `${site.brand} · ${winter.seasonLabel}`;
    const meta = $('meta[name="description"]');
    if (meta) meta.setAttribute('content', winter.lead);

    $$('#brandName, #footerBrand, #footerBrand2').forEach((node) => {
      node.textContent = site.brand;
    });
    const logoUrl = safeImageUrl(site.logo) || 'assets/logo-mark.png';
    const brandLogo = $('#brandLogo');
    if (brandLogo) brandLogo.src = logoUrl;

    const mobileLogo = $('#mobileMenu .mobile-menu-brand img');
    if (mobileLogo) mobileLogo.src = logoUrl;
    const footerLogo = $('.footer-logo-row img');
    if (footerLogo) footerLogo.src = logoUrl;

    const tagline = $('#footerTagline');
    if (tagline) tagline.textContent = site.tagline || '';
    const footerRegion = $('#footerRegion');
    if (footerRegion) footerRegion.textContent = site.region || '';

    const year = $('#footerYear');
    if (year) year.textContent = String(new Date().getFullYear());

    const phone = site.phone || '13582840655';
    $$('#footerPhone, #contactPhone, #modalPhone, #mobilePhoneLink').forEach((link) => {
      link.href = phoneHref(phone);
    });
    const footerPhone = $('#footerPhone');
    if (footerPhone) footerPhone.innerHTML = `${icon('phone')} ${esc(phone)}`;
    const contactPhone = $('#contactPhone');
    if (contactPhone) contactPhone.textContent = phone;
    const mobilePhoneText = $('#mobilePhoneLink span');
    if (mobilePhoneText) mobilePhoneText.textContent = phone;
    const mobileCallLink = $('#mobileCallLink');
    if (mobileCallLink) mobileCallLink.href = phoneHref(phone);
    const modalPhone = $('#modalPhone');
    if (modalPhone) modalPhone.innerHTML = `${icon('phone')}<span>拨打 ${esc(phone)}</span>`;

    $$('#contactTeacher, #modalTeacher, #qrTeacher').forEach((node) => {
      node.textContent = site.teacher || '老师';
    });
    const contactWechatName = $('#contactWechatName');
    if (contactWechatName) contactWechatName.textContent = site.wechatName || '微信咨询';
    const qrWechatName = $('#qrWechatName');
    if (qrWechatName) qrWechatName.textContent = site.wechatName || '';
    const qrPhone = $('#qrPhone');
    if (qrPhone) qrPhone.textContent = phone;

    const wechatModalTitle = $('#wechatModalTitle');
    if (wechatModalTitle) wechatModalTitle.textContent = `扫码添加${site.teacher || '老师'}`;
    const modalWechatName = $('#modalWechatName');
    if (modalWechatName) modalWechatName.textContent = site.wechatName || '';
  }

  function renderHero(content) {
    const site = content.site;
    const winter = content.modes.holiday.winter;

    const eyebrowText = $('#heroEyebrow span:last-child');
    if (eyebrowText) eyebrowText.textContent = winter.eyebrow;

    const title = $('#heroTitle');
    if (title) {
      title.innerHTML = (winter.headline || []).map((line) => `<span class="line">${marked(line)}</span>`).join('');
    }

    const lead = $('#heroLead');
    if (lead) lead.textContent = winter.lead;

    const promoNote = $('#heroPromoNote');
    if (promoNote) {
      const promo = winter.promo;
      if (promo && promo.enabled) {
        promoNote.hidden = false;
        promoNote.innerHTML = `${icon('gift')}<span>${esc(promo.title)} · ${esc(promo.body)}</span>`;
      } else {
        promoNote.hidden = true;
      }
    }

    const heroFacts = $('#heroFacts');
    if (heroFacts) {
      heroFacts.innerHTML = (winter.quickFacts || []).map((fact) => `
        <div class="fact">
          <strong>${esc(fact.value)}</strong>
          <span>${esc(fact.label)}</span>
        </div>
      `).join('');
    }

    const ticker = $('#tickerTrack');
    if (ticker) {
      const pillars = winter.pillars || [];
      const words = [];
      pillars.forEach((pillar) => {
        words.push(pillar.title);
        (pillar.tags || []).forEach((tag) => words.push(tag));
        (pillar.groups || []).forEach((group) => words.push(group.label));
      });
      words.push('小班化看管', '老师全程陪同');
      const unique = Array.from(new Set(words.filter(Boolean))).slice(0, 12);
      const html = unique.map((word) => `<span class="ticker-item">${icon('sun')} ${esc(word)}</span>`).join('');
      ticker.innerHTML = html + html;
    }
  }

  function renderWhy(content) {
    const winter = content.modes.holiday.winter;
    const contrast = winter.contrast;

    $('#contrastEyebrow').textContent = contrast.eyebrow || '';
    $('#contrastTitle').textContent = contrast.title || '';
    $('#contrastIntro').textContent = contrast.intro || '';
    $('#contrastBeforeLabel').textContent = contrast.beforeLabel || '';
    $('#contrastAfterLabel').textContent = contrast.afterLabel || '';

    const rows = $('#contrastRows');
    if (rows) {
      rows.innerHTML = (contrast.pairs || []).map((pair) => `
        <div class="contrast-row">
          <div class="contrast-before">
            <span class="contrast-x" aria-hidden="true">×</span>
            <span>${esc(pair.before)}</span>
          </div>
          <div class="contrast-arrow" aria-hidden="true">${icon('arrow-right')}</div>
          <div class="contrast-after">
            <span class="contrast-check" aria-hidden="true">${icon('check')}</span>
            <span>${esc(pair.after)}</span>
          </div>
        </div>
      `).join('');
    }
  }

  function renderPillarVisual(pillar) {
    const type = pillar.visual;

    if (type === 'move') {
      const image = safeImageUrl(pillar.image);
      return `
        <div class="visual-move">
          <figure class="photo-frame">
            ${image ? `<img src="${esc(image)}" alt="${esc(pillar.imageCaption || '体能活动瞬间')}" loading="lazy">` : ''}
            <figcaption>${icon('sun')} ${esc(pillar.imageCaption || '走出教室，动起来')}</figcaption>
          </figure>
          <div class="move-sticker" aria-hidden="true">
            <strong>1h</strong>
            <span>每天动起来</span>
          </div>
        </div>
      `;
    }

    if (type === 'crafts') {
      const images = pillar.images || [];
      const labels = ['a', 'b', 'c'];
      return `
        <div class="craft-stack">
          <span class="craft-note" aria-hidden="true">亲手做出来</span>
          ${images.slice(0, 3).map((item, index) => {
            const image = safeImageUrl(item.src);
            const label = item.label || '手工作品';
            return `
              <figure class="craft-card craft-card--${labels[index] || 'a'}">
                ${image ? `<img src="${esc(image)}" alt="${esc(label)}作品" loading="lazy">` : ''}
                <span class="craft-label">${esc(label)}</span>
              </figure>
            `;
          }).join('')}
        </div>
      `;
    }

    if (type === 'study') {
      return `
        <div class="study-board">
          <div class="study-board-head">
            <span>学习计划</span>
            <strong>作业 → 订正 → 预习</strong>
          </div>
          <div class="study-sheets">
            ${(pillar.steps || []).map((step, index) => `
              <div class="study-sheet">
                <span class="study-sheet-no">${index + 1}</span>
                <div>
                  <strong>${esc(step.title)}</strong>
                  <span>${esc(step.text)}</span>
                </div>
                <span class="study-check" aria-hidden="true">${icon('check')}</span>
              </div>
            `).join('')}
          </div>
          <div class="study-stamp" aria-hidden="true">认真<br>练</div>
        </div>
      `;
    }

    return '';
  }

  function renderPillars(content) {
    const winter = content.modes.holiday.winter;
    const list = $('#pillarsList');
    if (!list) return;

    list.innerHTML = (winter.pillars || []).map((pillar) => {
      const iconName = PILLAR_ICONS[pillar.id] || 'sparkles';

      let extras = '';
      if (pillar.tags && pillar.tags.length) {
        extras += `<ul class="chip-list">${pillar.tags.map((tag) => `<li class="chip">${esc(tag)}</li>`).join('')}</ul>`;
      }
      if (pillar.groups && pillar.groups.length) {
        extras += `<div class="pillar-groups">${pillar.groups.map((group) => `
          <div class="pillar-group">
            <span class="pillar-group-label">${esc(group.label)}</span>
            <span class="pillar-group-text">${esc(group.text)}</span>
          </div>
        `).join('')}</div>`;
      }

      return `
        <article class="pillar reveal" id="pillar-${esc(pillar.id)}">
          <div class="pillar-copy">
            <div class="pillar-no" aria-hidden="true">${esc(pillar.no)}</div>
            <span class="pillar-badge">${icon(iconName)} ${esc(pillar.badge)}</span>
            <h3>${esc(pillar.title)}</h3>
            <p class="pillar-lead">${esc(pillar.lead)}</p>
            <p class="pillar-desc">${esc(pillar.desc)}</p>
            ${extras}
            <p class="pillar-note">${icon('sparkles')}<span>${esc(pillar.note)}</span></p>
          </div>
          <div class="pillar-visual">${renderPillarVisual(pillar)}</div>
        </article>
      `;
    }).join('');
  }

  function renderDay(content) {
    const day = content.modes.holiday.winter.day;
    $('#dayEyebrow').textContent = day.eyebrow || '';
    $('#dayTitle').textContent = day.title || '';
    $('#dayIntro').textContent = day.intro || '';
    $('#dayNote').textContent = day.note || '';

    const timeline = $('#dayTimeline');
    if (timeline) {
      timeline.innerHTML = (day.steps || []).map((step) => `
        <div class="day-step">
          <span class="day-time">${esc(step.time)}</span>
          <h3>${esc(step.title)}</h3>
          <p>${esc(step.text)}</p>
        </div>
      `).join('');
    }
  }

  function renderAdvantages(content) {
    const advantages = content.modes.holiday.winter.advantages;
    $('#advantagesEyebrow').textContent = advantages.eyebrow || '';
    $('#advantagesTitle').textContent = advantages.title || '';
    $('#advantagesIntro').textContent = advantages.intro || '';

    const grid = $('#advantageGrid');
    if (grid) {
      grid.innerHTML = (advantages.items || []).map((item, index) => `
        <article class="adv-card reveal">
          <span class="adv-no" aria-hidden="true">0${index + 1}</span>
          <span class="adv-char" aria-hidden="true">${esc(item.char)}</span>
          <span class="adv-icon">${icon(ADV_ICONS[index] || 'sparkles')}</span>
          <h3>${esc(item.title)}</h3>
          <p>${esc(item.desc)}</p>
        </article>
      `).join('');
    }
  }

  /* ------------------------------ 作品展示 ------------------------------ */

  function getWinterGallery() {
    const content = state.content;
    if (!content) return [];
    return (content.gallery || [])
      .filter((item) => {
        const category = item.category || 'winter';
        return category === 'winter' && item.visible !== false && item.src;
      })
      .filter((item) => safeImageUrl(item.src));
  }

  function renderGallery() {
    const content = state.content;
    const winter = content.modes.holiday.winter;

    $('#galleryEyebrow').textContent = winter.gallery.eyebrow || '';
    $('#galleryTitle').textContent = winter.gallery.title || '';
    $('#galleryIntro').textContent = winter.gallery.intro || '';

    state.galleryItems = getWinterGallery();
    const tags = ['全部'];
    state.galleryItems.forEach((item) => {
      if (item.tag && !tags.includes(item.tag)) tags.push(item.tag);
    });
    if (!tags.includes(state.galleryFilter)) state.galleryFilter = '全部';

    const filters = $('#galleryFilters');
    if (filters) {
      filters.innerHTML = tags.map((tag) => `
        <button class="filter-btn${tag === state.galleryFilter ? ' is-active' : ''}" type="button" data-filter="${esc(tag)}" aria-pressed="${tag === state.galleryFilter}">${esc(tag)}</button>
      `).join('');
    }

    renderGalleryGrid();
  }

  function renderGalleryGrid() {
    const grid = $('#galleryGrid');
    const empty = $('#galleryEmpty');
    if (!grid) return;

    const filtered = state.galleryFilter === '全部'
      ? state.galleryItems
      : state.galleryItems.filter((item) => item.tag === state.galleryFilter);

    const filters = $('#galleryFilters');
    if (filters) {
      $$('.filter-btn', filters).forEach((button) => {
        const active = button.dataset.filter === state.galleryFilter;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    }

    if (empty) empty.hidden = filtered.length > 0;
    grid.hidden = filtered.length === 0;

    grid.innerHTML = filtered.map((item, index) => {
      const image = safeImageUrl(item.src);
      const title = item.title || '课堂作品';
      return `
        <figure class="gallery-item">
          <button class="gallery-open" type="button" data-gallery-index="${index}" aria-label="查看作品：${esc(title)}">
            <img src="${esc(image)}" alt="${esc(item.alt || title)}" loading="lazy">
            <span class="gallery-tag">${esc(item.tag || '课堂')}</span>
            <span class="gallery-zoom" aria-hidden="true">${icon('arrow-right')}</span>
          </button>
          <figcaption class="gallery-meta">
            <h3>${esc(title)}</h3>
            <p>${esc(item.caption || '')}</p>
          </figcaption>
        </figure>
      `;
    }).join('');

    state.lightboxItems = filtered;
  }

  function setGalleryFilter(filter) {
    state.galleryFilter = filter;
    renderGalleryGrid();
  }

  function updateLightbox() {
    const items = state.lightboxItems || [];
    if (!items.length) return;
    const index = clamp(state.lightboxIndex, 0, items.length - 1);
    state.lightboxIndex = index;
    const item = items[index];
    const image = $('#lightboxImage');
    const tag = $('#lightboxTag');
    const title = $('#lightboxTitle');
    const caption = $('#lightboxCaption');
    const count = $('#lightboxCount');

    if (image) {
      image.src = safeImageUrl(item.src);
      image.alt = item.alt || item.title || '课堂作品';
    }
    if (tag) tag.textContent = item.tag || '课堂';
    if (title) title.textContent = item.title || '课堂作品';
    if (caption) caption.textContent = item.caption || '';
    if (count) count.textContent = `${String(index + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
  }

  function openLightbox(index) {
    if (!dialogs.gallery) return;
    const items = state.lightboxItems || [];
    if (!items.length) return;
    state.lightboxIndex = clamp(index, 0, items.length - 1);
    updateLightbox();
    if (!dialogs.gallery.open) dialogs.gallery.showModal();
    syncModalClass();
  }

  function navigateLightbox(direction) {
    const items = state.lightboxItems || [];
    if (!items.length) return;
    state.lightboxIndex = (state.lightboxIndex + direction + items.length) % items.length;
    updateLightbox();
  }

  /* ------------------------------ 报名 & 福利 ------------------------------ */

  function renderEnrollFacts(content) {
    const winter = content.modes.holiday.winter;
    const facts = [
      { label: '营期', value: winter.dateRange },
      { label: '每日时间', value: `周一至周五 ${winter.timeRange}` },
      { label: '休息日', value: winter.offDays },
      { label: '地点', value: winter.place, note: winter.placeNote },
      { label: '招生对象', value: winter.audience }
    ];

    const wrap = $('#enrollFacts');
    if (wrap) {
      wrap.innerHTML = facts.map((fact) => `
        <div class="enroll-fact">
          <span>${esc(fact.label)}</span>
          <strong>${esc(fact.value)}</strong>
          ${fact.note ? `<small>${esc(fact.note)}</small>` : ''}
        </div>
      `).join('');
    }
  }

  function renderTicket(promo, expired) {
    const ticket = $('#enrollTicket');
    if (!ticket) return;
    const amount = esc(promo.amount || '280');
    const deadlineText = formatDeadline(promo.deadline);
    const title = esc(promo.title || '');
    const body = esc(promo.body || '');

    if (expired) {
      ticket.innerHTML = `
        <div class="ticket-top">
          <span class="ticket-label">报名咨询</span>
          <span class="ticket-stamp" aria-hidden="true">寒假营</span>
        </div>
        <p class="ticket-title">寒假成长营正在招生</p>
        <p class="ticket-sub">${esc(promo.expiredText || '本期材料包福利已截止，欢迎咨询后续安排。')}</p>
        <div class="ticket-divider"></div>
        <a class="btn btn-primary btn-block" href="#contact">咨询后续名额 ${icon('arrow-right')}</a>
        <p class="ticket-note">名额与年级安排，请联系老师确认</p>
      `;
      return;
    }

    ticket.innerHTML = `
      <div class="ticket-top">
        <span class="ticket-label">${icon('gift')} ${esc(promo.eyebrow || '限时报名福利')}</span>
        <span class="ticket-stamp" aria-hidden="true">寒假营</span>
      </div>
      <div class="ticket-price">
        <span class="yen">¥</span><span class="num">${amount}</span><span class="unit">材料包一份</span>
      </div>
      <p class="ticket-title">${title}</p>
      <p class="ticket-sub">${body}</p>
      <div class="ticket-divider"></div>
      <p class="ticket-count-label">距离福利截止还有</p>
      <div class="countdown" aria-label="优惠截止倒计时">
        <div class="count-box"><strong data-cd="days">00</strong><span>天</span></div>
        <div class="count-box"><strong data-cd="hours">00</strong><span>时</span></div>
        <div class="count-box"><strong data-cd="minutes">00</strong><span>分</span></div>
        <div class="count-box"><strong data-cd="seconds">00</strong><span>秒</span></div>
      </div>
      <a class="btn btn-primary btn-block" href="#contact">预约寒假名额 ${icon('arrow-right')}</a>
      <p class="ticket-note">${deadlineText ? `优惠截止 ${esc(deadlineText)} · ` : ''}以实际报名时间为准</p>
    `;
  }

  function updateCountdown() {
    const content = state.content;
    if (!content) return;
    const promo = content.modes.holiday.winter.promo;
    if (!promo || !promo.enabled) return;
    const end = new Date(promo.deadline).getTime();
    if (!Number.isFinite(end)) return;
    const diff = end - Date.now();

    if (diff <= 0) {
      window.clearInterval(state.countdownTimer);
      state.countdownTimer = null;
      if ($('#enrollTicket .countdown')) renderTicket(promo, true);
      return;
    }

    const days = Math.floor(diff / 86400000);
    const hours = Math.floor(diff / 3600000) % 24;
    const minutes = Math.floor(diff / 60000) % 60;
    const seconds = Math.floor(diff / 1000) % 60;
    const map = { days, hours, minutes, seconds };

    Object.keys(map).forEach((key) => {
      const node = $(`#enrollTicket [data-cd="${key}"]`);
      if (node) node.textContent = String(map[key]).padStart(2, '0');
    });
  }

  function renderEnroll(content) {
    renderEnrollFacts(content);

    const winter = content.modes.holiday.winter;
    const promo = winter.promo;
    const ticket = $('#enrollTicket');
    const grid = $('.enroll-grid');
    const end = promo ? new Date(promo.deadline).getTime() : NaN;
    const expired = !Number.isFinite(end) ? false : end <= Date.now();

    window.clearInterval(state.countdownTimer);
    state.countdownTimer = null;

    if (!promo || !promo.enabled) {
      if (ticket) ticket.hidden = true;
      if (grid) grid.classList.add('enroll-grid--single');
      return;
    }

    if (grid) grid.classList.remove('enroll-grid--single');
    if (ticket) ticket.hidden = false;
    renderTicket(promo, expired);

    if (!expired) {
      updateCountdown();
      state.countdownTimer = window.setInterval(updateCountdown, 1000);
    }
  }

  /* ------------------------------ FAQ ------------------------------ */

  function renderFaq(content) {
    const faq = content.modes.holiday.winter.faq;
    $('#faqEyebrow').textContent = faq.eyebrow || '';
    $('#faqTitle').textContent = faq.title || '';
    $('#faqIntro').textContent = faq.intro || '';

    const list = $('#faqList');
    if (list) {
      list.innerHTML = (faq.items || []).map((item, index) => `
        <details class="faq-item" name="faq"${index === 0 ? ' open' : ''}>
          <summary>${esc(item.q)}<span class="faq-icon" aria-hidden="true"></span></summary>
          <p class="faq-a">${nl2br(item.a)}</p>
        </details>
      `).join('');
    }
  }

  /* ------------------------------ 联系区 ------------------------------ */

  function renderContact(content) {
    const site = content.site;
    const contact = content.contact;
    const winter = content.modes.holiday.winter;

    $('#contactEyebrow').textContent = contact.eyebrow || '';
    $('#contactTitle').textContent = contact.title || '';
    $('#contactBody').textContent = contact.body || '';
    $('#prepTitle').textContent = contact.prepTitle || '';
    $('#contactRegion').textContent = site.region || '';
    $('#contactPlaceNote').textContent = winter.placeNote || '';

    const qr = safeImageUrl(site.wechatQr) || 'assets/wechat-qr.jpg';
    const contactQr = $('#contactQr');
    if (contactQr) contactQr.src = qr;
    const modalQr = $('#modalQr');
    if (modalQr) modalQr.src = qr;

    const prepItems = $('#prepItems');
    if (prepItems) {
      prepItems.innerHTML = (contact.prepItems || []).map((text) => `<span class="prep-tag">${esc(text)}</span>`).join('');
    }
  }

  function renderComing(content) {
    const daily = content.modes.daily || {};
    $('#comingBadge').textContent = [daily.label || '日常托管', daily.statusLabel || '筹备中'].join(' · ');
    $('#comingEyebrow').textContent = daily.eyebrow || '';
    $('#comingTitle').textContent = daily.title || '日常托管，正在认真筹备中';
    $('#comingBody').textContent = daily.body || '';
    $('#comingNote').textContent = daily.note || '';
  }

  function renderAll(content) {
    renderSite(content);
    renderHero(content);
    renderWhy(content);
    renderPillars(content);
    renderDay(content);
    renderAdvantages(content);
    renderGallery();
    renderEnroll(content);
    renderFaq(content);
    renderContact(content);
    renderComing(content);
  }

  /* ------------------------------ 滚动交互 ------------------------------ */

  let revealObserver = null;

  function setupReveal() {
    const nodes = $$('.reveal');
    if (!nodes.length) return;

    if (!('IntersectionObserver' in window)) {
      nodes.forEach((node) => node.classList.add('is-visible'));
      return;
    }

    if (!revealObserver) {
      revealObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    }

    nodes.forEach((node) => {
      if (!node.classList.contains('is-visible')) revealObserver.observe(node);
    });
  }

  function updateScrollUI() {
    const header = $('#siteHeader');
    const floating = $('.float-consult');
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    if (header) header.classList.toggle('is-scrolled', y > 16);
    if (floating) floating.classList.toggle('is-visible', y > 680);
  }

  /* ------------------------------ 事件绑定 ------------------------------ */

  function bindEvents() {
    document.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const openWechat = target.closest('[data-open-wechat]');
      if (openWechat) {
        event.preventDefault();
        openWechatDialog();
        return;
      }

      const closeDialog = target.closest('[data-close-dialog]');
      if (closeDialog) {
        closeNearestDialog(closeDialog);
        return;
      }

      const copy = target.closest('[data-copy-phone]');
      if (copy) {
        copyPhone();
        return;
      }

      const mode = target.closest('[data-mode]');
      if (mode) {
        if (mode.dataset.mode === 'daily') {
          openComingDialog();
        } else if (mode.dataset.mode === 'holiday' && state.menuOpen) {
          closeMenu();
        }
        return;
      }

      const menuToggle = target.closest('.nav-toggle');
      if (menuToggle) {
        if (state.menuOpen) closeMenu();
        else openMenu();
        return;
      }

      const closeMenuButton = target.closest('[data-close-menu]');
      if (closeMenuButton) {
        closeMenu();
        return;
      }

      const menuLink = target.closest('#mobileMenu a[href]');
      if (menuLink) {
        closeMenu({ restoreFocus: false });
        const href = menuLink.getAttribute('href') || '';
        if (href.startsWith('#')) {
          event.preventDefault();
          const destination = document.querySelector(href);
          if (destination) {
            window.requestAnimationFrame(() => {
              destination.scrollIntoView({ behavior: 'smooth', block: 'start' });
              if (window.history.pushState) {
                window.history.pushState(null, '', href);
              } else {
                window.location.hash = href;
              }
            });
          }
        }
        return;
      }

      const filter = target.closest('.filter-btn');
      if (filter) {
        setGalleryFilter(filter.dataset.filter || '全部');
        return;
      }

      const galleryOpen = target.closest('[data-gallery-index]');
      if (galleryOpen) {
        openLightbox(Number(galleryOpen.dataset.galleryIndex));
        return;
      }
    });

    const scrim = $('#menuScrim');
    if (scrim) scrim.addEventListener('click', () => closeMenu());

    const menu = $('#mobileMenu');
    if (menu) menu.addEventListener('keydown', trapMenuFocus);

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && state.menuOpen) {
        closeMenu();
        return;
      }
      if (dialogs.gallery && dialogs.gallery.open) {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          navigateLightbox(-1);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          navigateLightbox(1);
        }
      }
    });

    const prev = $('#lightboxPrev');
    if (prev) prev.addEventListener('click', () => navigateLightbox(-1));
    const next = $('#lightboxNext');
    if (next) next.addEventListener('click', () => navigateLightbox(1));

    window.addEventListener('scroll', updateScrollUI, { passive: true });
    window.addEventListener('resize', () => {
      if (state.menuOpen && window.innerWidth > 1120) closeMenu({ restoreFocus: false });
      updateScrollUI();
    });

    $$('[data-mode="daily"]').forEach((button) => {
      button.setAttribute('aria-haspopup', 'dialog');
    });
  }

  /* ------------------------------ 启动 ------------------------------ */

  function hideLoader() {
    const loader = $('#pageLoader');
    if (!loader) return;
    window.setTimeout(() => loader.classList.add('is-hidden'), 160);
  }

  function showFatalError() {
    const loader = $('#pageLoader');
    const text = $('#pageLoaderText');
    if (text) {
      text.innerHTML = '页面内容加载失败，请刷新重试。<br>也可以直接联系翟老师：<a href="tel:13582840655" style="color:#c51b25;text-decoration:underline">13582840655</a>';
    }
    if (loader) loader.classList.remove('is-hidden');
  }

  async function init() {
    cacheDialogs();
    setupDialogBehaviour();
    bindEvents();
    updateScrollUI();

    try {
      const response = await fetch(CONTENT_URL, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const content = await response.json();
      if (!content || !content.site || !content.modes || !content.modes.holiday) {
        throw new Error('content shape invalid');
      }
      state.content = content;
      renderAll(content);
      setupReveal();
      updateScrollUI();
      document.body.dataset.loaded = 'true';
      hideLoader();
    } catch (error) {
      console.error('启航网站加载失败：', error);
      showFatalError();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
