/* =========================================================
   月夜拾句・星聲書齋 — Main App Controller
   ========================================================= */

(function () {
  const { authors, quotes, songs: builtInSongs } = window.APP_DATA;

  const STORAGE_KEYS = {
    theme: "tsukiyo_theme_v1",
    favorites: "tsukiyo_fav_quotes_v1",
    customSongs: "tsukiyo_custom_songs_v1"
  };

  // ---------- Utility Helpers ----------
  function getTodaySeed() {
    const now = new Date();
    return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  }

  function formatTodayLabel() {
    const now = new Date();
    const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
    return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日（週${weekdays[now.getDay()]}）`;
  }

  function pickRandomExcluding(list, currentId) {
    if (list.length === 0) return null;
    if (list.length === 1) return list[0];
    const pool = list.filter((item) => item.id !== currentId);
    const chosenPool = pool.length > 0 ? pool : list;
    return chosenPool[Math.floor(Math.random() * chosenPool.length)];
  }

  function extractYouTubeId(raw) {
    const trimmed = raw.trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
    try {
      const url = new URL(trimmed);
      if (url.hostname.includes("youtu.be")) {
        const id = url.pathname.replace("/", "").slice(0, 11);
        if (/^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
      }
      const v = url.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const match = url.pathname.match(/\/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})/);
      if (match) return match[1];
    } catch {
      return null;
    }
    return null;
  }

  // ---------- Toast ----------
  let toastTimer = null;
  const toastEl = document.getElementById("toast");
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2400);
  }

  // ---------- Ambient Starfield Background ----------
  function initStarfield() {
    const canvas = document.getElementById("bg-stars");
    const ctx = canvas.getContext("2d");
    let stars = [];

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const count = Math.min(110, Math.floor((canvas.width * canvas.height) / 15000));
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: Math.random() * 1.4 + 0.35,
        phase: Math.random() * Math.PI * 2,
        speed: Math.random() * 1.4 + 0.4
      }));
    }

    resize();
    window.addEventListener("resize", resize);

    function draw(now) {
      const t = now / 1000;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const s of stars) {
        const alpha = 0.18 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
        ctx.fillStyle = `rgba(242, 234, 212, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(draw);
    }

    requestAnimationFrame(draw);
  }

  // ---------- Theme Switcher ----------
  function initTheme() {
    const btn = document.getElementById("theme-toggle");
    const icon = document.getElementById("theme-icon");
    const text = document.getElementById("theme-text");

    function applyTheme(theme) {
      document.documentElement.setAttribute("data-theme", theme);
      localStorage.setItem(STORAGE_KEYS.theme, theme);
      if (theme === "washi") {
        icon.textContent = "☀";
        text.textContent = "和紙暮墨";
      } else {
        icon.textContent = "☾";
        text.textContent = "深夜藍月";
      }
    }

    const saved = localStorage.getItem(STORAGE_KEYS.theme) || "midnight";
    applyTheme(saved);

    btn.addEventListener("click", () => {
      const curr = document.documentElement.getAttribute("data-theme");
      applyTheme(curr === "midnight" ? "washi" : "midnight");
    });
  }

  // ---------- Quotes Module ----------
  function initQuotes() {
    const filterBar = document.getElementById("author-filters");
    const quoteStage = document.getElementById("quote-stage");
    const quoteContent = document.getElementById("quote-content");
    const quoteText = document.getElementById("quote-text");
    const quoteAuthor = document.getElementById("quote-author");
    const quoteWork = document.getElementById("quote-work");
    const authorSeal = document.getElementById("author-seal");

    const nextQuoteBtn = document.getElementById("next-quote-btn");
    const copyQuoteBtn = document.getElementById("copy-quote-btn");
    const favQuoteBtn = document.getElementById("fav-quote-btn");
    const writingModeBtn = document.getElementById("writing-mode-btn");
    const favToggleBtn = document.getElementById("favorites-toggle-btn");
    const closeFavBtn = document.getElementById("close-favorites-btn");
    const favDrawer = document.getElementById("favorites-drawer");
    const favList = document.getElementById("favorites-list");
    const favCount = document.getElementById("fav-count");

    let activeAuthor = "all";
    let currentQuote = null;
    let favorites = JSON.parse(localStorage.getItem(STORAGE_KEYS.favorites) || "[]");

    document.getElementById("stat-quotes").textContent = String(quotes.length);

    function getFilteredQuotes() {
      return activeAuthor === "all"
        ? quotes
        : quotes.filter((q) => q.authorId === activeAuthor);
    }

    function updateFavButton() {
      if (!currentQuote) return;
      const isFav = favorites.includes(currentQuote.id);
      favQuoteBtn.classList.toggle("is-favorited", isFav);
      favQuoteBtn.setAttribute("aria-pressed", String(isFav));
      favQuoteBtn.textContent = isFav ? "♥ 已收藏" : "♡ 收藏";
      favCount.textContent = String(favorites.length);
    }

    function renderFavoritesList() {
      favList.replaceChildren();
      if (favorites.length === 0) {
        const li = document.createElement("li");
        li.className = "empty-note";
        li.textContent = "目前還沒有收藏的名言，按下「收藏」留下打動你的句子吧。";
        favList.appendChild(li);
        return;
      }

      favorites.forEach((id) => {
        const q = quotes.find((item) => item.id === id);
        if (!q) return;
        const li = document.createElement("li");

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "playlist-item-btn";
        const wrap = document.createElement("span");
        const strong = document.createElement("strong");
        strong.textContent = q.author;
        wrap.appendChild(strong);
        wrap.appendChild(document.createTextNode(`：${q.text.slice(0, 32)}${q.text.length > 32 ? "…" : ""}`));
        btn.appendChild(wrap);
        btn.addEventListener("click", () => {
          renderQuote(q, true);
          favDrawer.classList.add("hidden");
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "ghost-btn small";
        delBtn.textContent = "移除";
        delBtn.addEventListener("click", () => {
          favorites = favorites.filter((fid) => fid !== id);
          localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
          updateFavButton();
          renderFavoritesList();
        });

        li.appendChild(btn);
        li.appendChild(delBtn);
        favList.appendChild(li);
      });
    }

    function renderQuote(q, animate = true) {
      if (!q) return;
      currentQuote = q;
      const authorMeta = authors[q.authorId] || { seal: q.author.slice(0, 2), color: "#a83232" };

      const applyContent = () => {
        quoteText.textContent = q.text;
        quoteAuthor.textContent = q.author;
        quoteWork.textContent = q.work;
        authorSeal.textContent = authorMeta.seal;
        authorSeal.style.background = authorMeta.color;
        updateFavButton();
      };

      if (!animate) {
        applyContent();
        return;
      }

      quoteContent.classList.add("switching");
      setTimeout(() => {
        applyContent();
        quoteContent.classList.remove("switching");
      }, 170);
    }

    // Author filter clicks
    filterBar.addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      activeAuthor = chip.dataset.author;
      filterBar.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === chip));
      const pool = getFilteredQuotes();
      renderQuote(pickRandomExcluding(pool, currentQuote?.id), true);
    });

    // Next quote
    nextQuoteBtn.addEventListener("click", () => {
      const pool = getFilteredQuotes();
      renderQuote(pickRandomExcluding(pool, currentQuote?.id), true);
    });

    // Copy quote
    copyQuoteBtn.addEventListener("click", async () => {
      if (!currentQuote) return;
      const formatted = `「${currentQuote.text}」—— ${currentQuote.author} ${currentQuote.work}`;
      try {
        await navigator.clipboard.writeText(formatted);
        showToast("已複製名言到剪貼簿！");
      } catch {
        showToast("複製完成：" + currentQuote.author);
      }
    });

    // Favorite toggle
    favQuoteBtn.addEventListener("click", () => {
      if (!currentQuote) return;
      if (favorites.includes(currentQuote.id)) {
        favorites = favorites.filter((id) => id !== currentQuote.id);
        showToast("已取消收藏");
      } else {
        favorites.unshift(currentQuote.id);
        showToast("已加入我的收藏語錄");
      }
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
      updateFavButton();
      renderFavoritesList();
    });

    // Vertical / Horizontal toggle
    writingModeBtn.addEventListener("click", () => {
      const isVertical = quoteStage.classList.toggle("vertical-mode");
      writingModeBtn.textContent = isVertical ? "橫書" : "直書";
    });

    // Favorites drawer
    favToggleBtn.addEventListener("click", () => {
      favDrawer.classList.toggle("hidden");
      renderFavoritesList();
    });
    closeFavBtn.addEventListener("click", () => favDrawer.classList.add("hidden"));

    // Initial daily quote based on today's date
    const dailyIndex = getTodaySeed() % quotes.length;
    renderQuote(quotes[dailyIndex], false);
    renderFavoritesList();
  }

  // ---------- Music Module ----------
  function initMusic() {
    const artistFilters = document.getElementById("artist-filters");
    const ytPlayer = document.getElementById("yt-player");
    const songArtist = document.getElementById("song-artist");
    const songMood = document.getElementById("song-mood");
    const songTitle = document.getElementById("song-title");
    const songSubtitle = document.getElementById("song-subtitle");
    const openYtLink = document.getElementById("open-yt-link");
    const dailyBadge = document.getElementById("daily-music-badge");

    const nextSongBtn = document.getElementById("next-song-btn");
    const playlistToggleBtn = document.getElementById("playlist-toggle-btn");
    const closePlaylistBtn = document.getElementById("close-playlist-btn");
    const playlistDrawer = document.getElementById("playlist-drawer");
    const playlistList = document.getElementById("playlist-list");
    const playlistCount = document.getElementById("playlist-count");

    const addSongToggleBtn = document.getElementById("add-song-toggle-btn");
    const addSongForm = document.getElementById("add-song-form");
    const cancelAddSongBtn = document.getElementById("cancel-add-song");

    let customSongs = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.customSongs) || "[]");
      if (Array.isArray(parsed)) {
        customSongs = parsed.filter((s) => s && typeof s.id === "string" && /^[a-zA-Z0-9_-]{11}$/.test(s.id));
      }
    } catch {
      customSongs = [];
    }
    let allSongs = [...builtInSongs, ...customSongs];
    let activeArtist = "all";
    let currentSong = null;

    function updateCounts() {
      playlistCount.textContent = String(allSongs.length);
      document.getElementById("stat-songs").textContent = String(allSongs.length);
    }

    function getFilteredSongs() {
      return activeArtist === "all"
        ? allSongs
        : allSongs.filter((s) => s.artist.toLowerCase() === activeArtist.toLowerCase());
    }

    function loadSong(song, autoplay = false, isDaily = false) {
      if (!song || !/^[a-zA-Z0-9_-]{11}$/.test(song.id)) return;
      currentSong = song;

      const params = new URLSearchParams({
        rel: "0",
        modestbranding: "1",
        autoplay: autoplay ? "1" : "0"
      });
      ytPlayer.src = `https://www.youtube-nocookie.com/embed/${song.id}?${params.toString()}`;

      songArtist.textContent = song.artist;
      songMood.textContent = song.mood || "精選推薦";
      songTitle.textContent = song.title;
      songSubtitle.textContent = song.subtitle || "";
      openYtLink.href = `https://www.youtube.com/watch?v=${song.id}`;
      dailyBadge.textContent = isDaily ? "今日推薦" : "隨機播放中";

      renderPlaylist();
    }

    function renderPlaylist() {
      playlistList.replaceChildren();
      const list = getFilteredSongs();
      list.forEach((song) => {
        const li = document.createElement("li");
        if (currentSong && song.id === currentSong.id) li.classList.add("current");

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "playlist-item-btn";
        const artistSpan = document.createElement("span");
        artistSpan.className = "artist-pill";
        artistSpan.textContent = song.artist;
        const titleSpan = document.createElement("span");
        titleSpan.textContent = song.title;
        btn.appendChild(artistSpan);
        btn.appendChild(titleSpan);
        btn.addEventListener("click", () => {
          loadSong(song, true, false);
          showToast(`正在播放：${song.artist} — ${song.title}`);
        });

        li.appendChild(btn);

        if (song.isCustom) {
          const del = document.createElement("button");
          del.type = "button";
          del.className = "ghost-btn small";
          del.textContent = "刪除";
          del.addEventListener("click", () => {
            customSongs = customSongs.filter((cs) => cs.id !== song.id);
            localStorage.setItem(STORAGE_KEYS.customSongs, JSON.stringify(customSongs));
            allSongs = [...builtInSongs, ...customSongs];
            updateCounts();
            renderPlaylist();
            showToast("已移除自訂歌曲");
          });
          li.appendChild(del);
        }

        playlistList.appendChild(li);
      });
    }

    // Artist filter clicks
    artistFilters.addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      activeArtist = chip.dataset.artist;
      artistFilters.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === chip));
      const pool = getFilteredSongs();
      const next = pickRandomExcluding(pool, currentSong?.id);
      if (next) loadSong(next, true, false);
    });

    // Next song button
    nextSongBtn.addEventListener("click", () => {
      const pool = getFilteredSongs();
      const next = pickRandomExcluding(pool, currentSong?.id);
      if (next) {
        loadSong(next, true, false);
        showToast(`換一首：${next.artist} — ${next.title}`);
      }
    });

    // Playlist drawer
    playlistToggleBtn.addEventListener("click", () => {
      playlistDrawer.classList.toggle("hidden");
      renderPlaylist();
    });
    closePlaylistBtn.addEventListener("click", () => playlistDrawer.classList.add("hidden"));

    // Add custom song
    addSongToggleBtn.addEventListener("click", () => {
      addSongForm.classList.toggle("hidden");
    });
    cancelAddSongBtn.addEventListener("click", () => {
      addSongForm.classList.add("hidden");
    });

    addSongForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const urlInput = document.getElementById("custom-song-url");
      const titleInput = document.getElementById("custom-song-title");
      const artistInput = document.getElementById("custom-song-artist");

      const videoId = extractYouTubeId(urlInput.value);
      if (!videoId) {
        showToast("無法解析 YouTube 網址，請確認連結格式。");
        return;
      }

      const newSong = {
        id: videoId,
        artist: artistInput.value.trim(),
        title: titleInput.value.trim(),
        subtitle: "使用者自訂加入",
        mood: "私人歌單",
        isCustom: true
      };

      customSongs.push(newSong);
      localStorage.setItem(STORAGE_KEYS.customSongs, JSON.stringify(customSongs));
      allSongs = [...builtInSongs, ...customSongs];
      updateCounts();

      urlInput.value = "";
      titleInput.value = "";
      artistInput.value = "";
      addSongForm.classList.add("hidden");

      activeArtist = "all";
      artistFilters.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c.dataset.artist === "all"));
      loadSong(newSong, true, false);
      showToast(`已加入並播放：${newSong.title}`);
    });

    // Initial daily recommendation (deterministic by date)
    updateCounts();
    const dailySongIdx = (getTodaySeed() * 7) % allSongs.length;
    loadSong(allSongs[dailySongIdx], false, true);
  }

  // ---------- Bootstrap ----------
  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("today-label").textContent = formatTodayLabel();
    initStarfield();
    initTheme();
    initQuotes();
    initMusic();

    const heroHighScore = document.getElementById("stat-highscore");
    new window.TsukiyoGame((best) => {
      heroHighScore.textContent = String(best);
    });
  });
})();
