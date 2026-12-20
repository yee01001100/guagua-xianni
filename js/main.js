/* 站点交互：天数计算、时间线、相册筛选、大图浏览、随机回忆和小彩蛋 */
(function () {
  'use strict';

  var data = window.LOVE_DATA;
  if (!data) return;

  var DAY_MS = 86400000;
  var $ = function (selector, root) { return (root || document).querySelector(selector); };
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  var photos = Array.isArray(data.photos) ? data.photos : [];
  var photoById = {};
  photos.forEach(function (photo) { photoById[photo.id] = photo; });

  var categories = Array.isArray(data.categories) ? data.categories : [{ id: 'all', name: '全部' }];
  var categoryById = {};
  categories.forEach(function (category) { categoryById[category.id] = category; });

  var startParts = String(data.startDate || '2025-07-05').split('-').map(Number);
  var startUTC = Date.UTC(startParts[0], startParts[1] - 1, startParts[2]);

  /* 按中国标准时间取“今天”，让纪念日不会因访客时区而偏移。 */
  function chinaTodayUTC() {
    try {
      var parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(new Date());
      var map = {};
      parts.forEach(function (part) { map[part.type] = part.value; });
      return Date.UTC(Number(map.year), Number(map.month) - 1, Number(map.day));
    } catch (error) {
      var now = new Date();
      return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    }
  }

  function isoToUTC(iso) {
    var parts = String(iso).split('-').map(Number);
    return Date.UTC(parts[0], parts[1] - 1, parts[2]);
  }

  /* 第 1 天是 2025-07-05，含起始当天，因此 2026-12-20 是第 534 天。 */
  function dayNumber(iso) {
    var target = iso ? isoToUTC(iso) : chinaTodayUTC();
    return Math.max(1, Math.round((target - startUTC) / DAY_MS) + 1);
  }

  function pad2(value) { return value < 10 ? '0' + value : String(value); }

  function formatUTCDate(date) {
    return date.getUTCFullYear() + '.' + pad2(date.getUTCMonth() + 1) + '.' + pad2(date.getUTCDate());
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  var currentDay = dayNumber();
  var dayTimer = null;

  function updateClock() {
    var nextDay = dayNumber();
    if (nextDay === currentDay && dayTimer !== null) return;
    currentDay = nextDay;
    $$('[data-days]').forEach(function (element) { element.textContent = String(currentDay); });
    $$('[data-photo-count]').forEach(function (element) { element.textContent = String(photos.length); });
    document.title = (data.siteTitle || '我们的小站') + ' · 第 ' + currentDay + ' 天';
    updateNextAnniversary();
  }

  /* 纪念日是每年 7 月 5 日；这里计算下一个周年、剩余天数和这一年已走的进度。 */
  function anniversaryLabel(years) {
    if (years === 1) return '一周年';
    if (years === 2) return '两周年';
    return years + ' 周年';
  }

  function anniversaryInfo(todayUTC) {
    var month = startParts[1] - 1;
    var day = startParts[2];
    var startYear = startParts[0];
    var thisYear = new Date(todayUTC).getUTCFullYear();
    var thisYearDate = Date.UTC(thisYear, month, day);
    var thisYearNumber = thisYear - startYear;

    if (thisYearNumber >= 1 && todayUTC === thisYearDate) {
      var nextUTC = Date.UTC(thisYear + 1, month, day);
      return { isToday: true, label: anniversaryLabel(thisYearNumber), nextUTC: nextUTC, percent: 100 };
    }

    var nextYear = todayUTC < thisYearDate ? thisYear : thisYear + 1;
    var lastYear = nextYear - 1;
    var nextUTC = Date.UTC(nextYear, month, day);
    var lastUTC = Math.max(Date.UTC(lastYear, month, day), startUTC);
    var total = Math.max(1, Math.round((nextUTC - lastUTC) / DAY_MS));
    var passed = Math.max(0, Math.min(total, Math.round((todayUTC - lastUTC) / DAY_MS)));

    return {
      isToday: false,
      label: anniversaryLabel(nextYear - startYear),
      nextUTC: nextUTC,
      left: Math.max(0, Math.round((nextUTC - todayUTC) / DAY_MS)),
      passed: passed,
      total: total,
      percent: Math.round((passed / total) * 100)
    };
  }

  function updateNextAnniversary() {
    var title = $('#next-title');
    if (!title) return;

    var todayUTC = chinaTodayUTC();
    var info = anniversaryInfo(todayUTC);
    var percent = Math.max(0, Math.min(100, info.percent || 0));

    if (info.isToday) {
      title.textContent = '今天 · ' + info.label;
      $('#next-desc').textContent = '7 月 5 日，纪念日快乐';
      $('#next-count').textContent = '今天是我们的纪念日。';
    } else {
      title.textContent = '下一个纪念日 · ' + info.label;
      $('#next-desc').textContent = formatUTCDate(new Date(info.nextUTC)) + ' · 还有 ' + info.left + ' 天';
      $('#next-count').textContent = '已经走过 ' + info.passed + ' / ' + info.total + ' 天。';
    }

    var progress = $('#next-progress');
    var fill = $('#progress-fill');
    if (progress) progress.setAttribute('aria-valuenow', String(percent));
    if (fill) {
      fill.style.width = '0%';
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () { fill.style.width = percent + '%'; });
      });
    }
  }

  /* ---------- 时间线 ---------- */

  var timeline = $('#timeline');
  var tapeColors = ['pink', 'mint', 'butter'];

  function renderTimeline() {
    if (!timeline) return;
    timeline.innerHTML = (data.milestones || []).map(function (milestone, index) {
      var photo = photoById[milestone.photo];
      var day = dayNumber(milestone.date);
      var date = new Date(isoToUTC(milestone.date));
      var photoHTML = '';

      if (photo) {
        photoHTML =
          '<button class="timeline-photo' + (photo.crop ? ' is-cropped' : '') + '" type="button" ' +
            'data-open-photo="' + esc(photo.id) + '" style="--focus:' + esc(photo.focus || '50% 50%') + ';" ' +
            'aria-label="放大查看：' + esc(photo.title) + '">' +
            '<span class="tape tape--' + tapeColors[index % tapeColors.length] + '" aria-hidden="true"></span>' +
            '<img src="' + esc(photo.thumb) + '" srcset="' + esc(photo.thumb) + ' 640w, ' + esc(photo.full) + ' 1440w" ' +
              'sizes="(max-width: 820px) 78vw, 350px" width="' + Number(photo.w) + '" height="' + Number(photo.h) + '" ' +
              'loading="lazy" decoding="async" alt="' + esc(photo.alt) + '">' +
          '</button>';
      }

      return '<article class="timeline-item' + (index % 2 ? ' is-reversed' : '') + '">' +
        '<div class="timeline-copy">' +
          '<span class="timeline-day">第 ' + day + ' 天 · ' + formatUTCDate(date) + '</span>' +
          '<h3>' + esc(milestone.title) + '</h3>' +
          '<p>' + esc(milestone.text) + '</p>' +
        '</div>' +
        '<div class="timeline-axis" aria-hidden="true"><span class="timeline-dot">♥</span></div>' +
        photoHTML +
      '</article>';
    }).join('');
  }

  /* ---------- 照片墙与大图 ---------- */

  var activeFilter = 'all';
  var filtersElement = $('#gallery-filters');
  var galleryElement = $('#gallery-grid');
  var tilts = [-1.05, .65, -.35, .95, -.7, .45, -.2, .8];

  function countForCategory(id) {
    if (id === 'all') return photos.length;
    return photos.filter(function (photo) { return photo.cat === id; }).length;
  }

  function visiblePhotos() {
    if (activeFilter === 'all') return photos;
    return photos.filter(function (photo) { return photo.cat === activeFilter; });
  }

  function renderFilters() {
    if (!filtersElement) return;
    filtersElement.innerHTML = categories.map(function (category) {
      var active = category.id === activeFilter;
      return '<button class="filter-chip' + (active ? ' is-active' : '') + '" type="button" ' +
        'data-filter="' + esc(category.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        esc(category.name) + '<span>' + countForCategory(category.id) + '</span></button>';
    }).join('');
  }

  function syncFilterButtons() {
    $$('[data-filter]', filtersElement).forEach(function (button) {
      var active = button.getAttribute('data-filter') === activeFilter;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function renderGallery() {
    if (!galleryElement) return;
    var list = visiblePhotos();
    if (!list.length) {
      galleryElement.innerHTML = '<p class="noscript-note">这个分类里暂时还没有照片。</p>';
      return;
    }

    galleryElement.innerHTML = list.map(function (photo, index) {
      var category = categoryById[photo.cat];
      return '<button class="photo-card' + (photo.crop ? ' is-cropped' : '') + '" type="button" ' +
        'data-photo-id="' + esc(photo.id) + '" ' +
        'style="--tilt:' + tilts[index % tilts.length] + 'deg; --focus:' + esc(photo.focus || '50% 50%') + '; --delay:' + Math.min(index, 14) * 32 + 'ms;" ' +
        'aria-label="放大查看：' + esc(photo.title) + '">' +
        '<span class="photo-frame">' +
          '<img src="' + esc(photo.thumb) + '" srcset="' + esc(photo.thumb) + ' 640w, ' + esc(photo.full) + ' 1440w" ' +
            'sizes="(max-width: 540px) 90vw, (max-width: 820px) 43vw, (max-width: 1100px) 30vw, 270px" ' +
            'width="' + Number(photo.w) + '" height="' + Number(photo.h) + '" loading="lazy" decoding="async" alt="' + esc(photo.alt) + '">' +
        '</span>' +
        '<span class="photo-copy">' +
          '<span class="photo-title">' + esc(photo.title) + '</span>' +
          '<span class="photo-cat">' + esc(category ? category.name : '') + '</span>' +
        '</span>' +
      '</button>';
    }).join('');
  }

  if (filtersElement) {
    renderFilters();
    filtersElement.addEventListener('click', function (event) {
      var button = event.target.closest('[data-filter]');
      if (!button) return;
      var nextFilter = button.getAttribute('data-filter');
      if (!nextFilter || nextFilter === activeFilter) return;
      activeFilter = nextFilter;
      syncFilterButtons();
      renderGallery();
    });
  }

  /* ---------- 大图浏览 ---------- */

  var lightbox = $('#lightbox');
  var lightboxImg = $('#lightbox-img');
  var lightboxTitle = $('#lightbox-title');
  var lightboxCat = $('#lightbox-cat');
  var lightboxCount = $('#lightbox-count');
  var lightboxInner = lightbox ? $('.lightbox-inner', lightbox) : null;
  var lightboxList = [];
  var lightboxIndex = 0;
  var lightboxTrigger = null;

  function renderLightbox() {
    var photo = lightboxList[lightboxIndex];
    if (!photo) return;
    lightboxImg.src = photo.full;
    lightboxImg.alt = photo.alt || photo.title || '';
    lightboxTitle.textContent = photo.title || '';
    var category = categoryById[photo.cat];
    lightboxCat.textContent = category ? category.name : '';
    lightboxCount.textContent = (lightboxIndex + 1) + ' / ' + lightboxList.length;

    var nextPhoto = lightboxList[(lightboxIndex + 1) % lightboxList.length];
    if (nextPhoto && nextPhoto.id !== photo.id) {
      var preload = new Image();
      preload.src = nextPhoto.full;
    }
  }

  function openLightbox(list, index, trigger) {
    if (!lightbox || !list || !list.length) return;
    lightboxList = list;
    lightboxIndex = ((index % list.length) + list.length) % list.length;
    lightboxTrigger = trigger || document.activeElement;
    renderLightbox();
    if (typeof lightbox.showModal === 'function') {
      if (!lightbox.open) lightbox.showModal();
    } else {
      lightbox.setAttribute('open', '');
    }
    document.body.classList.add('modal-open');
  }

  function stepLightbox(delta) {
    if (!lightboxList.length) return;
    lightboxIndex = (lightboxIndex + delta + lightboxList.length) % lightboxList.length;
    renderLightbox();
  }

  function cleanupLightbox() {
    document.body.classList.remove('modal-open');
    lightboxImg.removeAttribute('src');
    if (lightboxTrigger && document.contains(lightboxTrigger)) {
      try { lightboxTrigger.focus({ preventScroll: true }); } catch (error) { lightboxTrigger.focus(); }
    }
  }

  function closeLightbox() {
    if (!lightbox) return;
    if (typeof lightbox.close === 'function') {
      lightbox.close();
    } else {
      lightbox.removeAttribute('open');
      cleanupLightbox();
    }
  }

  function openPhotoById(id, trigger) {
    var index = photos.findIndex(function (photo) { return photo.id === id; });
    if (index < 0) return;
    openLightbox(photos, index, trigger);
  }

  if (lightbox) {
    $('#lightbox-close').addEventListener('click', closeLightbox);
    $('#lightbox-prev').addEventListener('click', function () { stepLightbox(-1); });
    $('#lightbox-next').addEventListener('click', function () { stepLightbox(1); });

    lightbox.addEventListener('click', function (event) {
      if (event.target === lightbox || event.target === lightboxInner) closeLightbox();
    });

    lightbox.addEventListener('close', cleanupLightbox);

    lightbox.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowLeft') { event.preventDefault(); stepLightbox(-1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); stepLightbox(1); }
    });

    var touchStartX = null;
    var touchStartY = null;
    lightbox.addEventListener('touchstart', function (event) {
      if (event.touches.length !== 1) return;
      touchStartX = event.touches[0].clientX;
      touchStartY = event.touches[0].clientY;
    }, { passive: true });
    lightbox.addEventListener('touchend', function (event) {
      if (touchStartX === null) return;
      var dx = event.changedTouches[0].clientX - touchStartX;
      var dy = event.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) stepLightbox(dx < 0 ? 1 : -1);
      touchStartX = null;
      touchStartY = null;
    }, { passive: true });
  }

  document.addEventListener('click', function (event) {
    var openButton = event.target.closest('[data-open-photo]');
    if (openButton) {
      openPhotoById(openButton.getAttribute('data-open-photo'), openButton);
      return;
    }

    var card = event.target.closest('[data-photo-id]');
    if (card) {
      var list = visiblePhotos();
      var index = list.findIndex(function (photo) { return photo.id === card.getAttribute('data-photo-id'); });
      if (index >= 0) openLightbox(list, index, card);
    }
  });

  /* ---------- 随机抽一张回忆 ---------- */

  $$('[data-random]').forEach(function (button) {
    button.addEventListener('click', function () {
      if (!photos.length) return;
      var index = Math.floor(Math.random() * photos.length);
      openLightbox(photos, index, button);
    });
  });

  /* ---------- 手写信、视频、结尾文字 ---------- */

  var letter = data.letter || {};
  if ($('#letter-title-out')) {
    $('#letter-title-out').textContent = letter.title || '七夕快乐';
    $('#letter-date-out').textContent = '· ' + (letter.dateLabel || '');
    $('#letter-salutation').textContent = letter.salutation || '';
    $('#letter-body').innerHTML = (letter.paragraphs || []).map(function (paragraph) {
      return '<p>' + esc(paragraph) + '</p>';
    }).join('');
    $('#letter-signature').textContent = letter.signature || '';
    $('#letter-sign-date').textContent = letter.dateLabel || '';
  }

  var video = data.video || {};
  if ($('#movie-title-line')) {
    $('#movie-title-line').textContent = video.title || '';
    $('#movie-desc').textContent = video.description || '';
    $('#movie-duration').textContent = video.duration || '';
    $('#movie-meta').textContent = video.meta || '';
  }

  var closing = data.closing || {};
  if ($('#closing-text')) {
    if (closing.text) $('#closing-text').textContent = closing.text;
    if (closing.sign) $('#closing-sign').textContent = closing.sign;
  }

  /* ---------- 小猫彩蛋 ---------- */

  var toast = $('#toast');
  var toastTimer = null;

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toast.classList.remove('is-show'); }, 2800);
  }

  function heartBurst(trigger, amount) {
    if (reducedMotion.matches) return;
    var rect = trigger.getBoundingClientRect();
    var centerX = rect.left + rect.width / 2;
    var centerY = rect.top + rect.height / 2;
    var colors = ['#e5507d', '#f18b2b', '#9b6ad6', '#ff7fa3'];
    var glyphs = ['♡', '♥', '✦', '♡'];

    for (var i = 0; i < amount; i += 1) {
      var heart = document.createElement('span');
      var angle = Math.random() * Math.PI * 2;
      var distance = 55 + Math.random() * 100;
      heart.className = 'burst-heart';
      heart.textContent = glyphs[i % glyphs.length];
      heart.style.left = centerX + 'px';
      heart.style.top = centerY + 'px';
      heart.style.color = colors[i % colors.length];
      heart.style.animationDelay = (i * 16) + 'ms';
      heart.style.setProperty('--dx', (Math.cos(angle) * distance).toFixed(1) + 'px');
      heart.style.setProperty('--dy', (Math.sin(angle) * distance - 45).toFixed(1) + 'px');
      heart.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 160) + 'deg');
      document.body.appendChild(heart);
      window.setTimeout(function (node) { return function () { node.remove(); }; }(heart), 1500);
    }
  }

  $$('[data-love-burst]').forEach(function (button) {
    button.addEventListener('click', function () {
      heartBurst(button, 16);
      showToast('月薪喵：太甜了。');
    });
  });

  /* ---------- 滚动显现与导航高亮 ---------- */

  var revealElements = $$('.reveal');
  if ('IntersectionObserver' in window && !reducedMotion.matches) {
    var revealObserver = new IntersectionObserver(function (entries, observer) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: .1, rootMargin: '0px 0px -35px 0px' });
    revealElements.forEach(function (element) { revealObserver.observe(element); });
  } else {
    revealElements.forEach(function (element) { element.classList.add('is-visible'); });
  }

  var navLinks = $$('.site-nav a');
  var navSections = navLinks.map(function (link) {
    return document.querySelector(link.getAttribute('href'));
  }).filter(Boolean);

  if ('IntersectionObserver' in window && navSections.length) {
    var navObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        navLinks.forEach(function (link) {
          link.classList.toggle('is-active', link.getAttribute('href') === '#' + entry.target.id);
        });
      });
    }, { rootMargin: '-38% 0px -54% 0px', threshold: 0 });
    navSections.forEach(function (section) { navObserver.observe(section); });
  }

  /* ---------- 启动 ---------- */

  updateClock();
  renderTimeline();
  renderGallery();

  /* 每分钟检查一次日期，跨过零点后自动更新天数。 */
  dayTimer = window.setInterval(updateClock, 60000);
})();
