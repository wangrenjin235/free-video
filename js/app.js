import {
    CHANNELS,
    HOT_KEYWORDS,
    M3U8_FALLBACK_PLAYER,
    PARSE_SOURCES,
    PLATFORMS,
    buildParseUrl,
    detectSiteInfo,
    formatReadableUrl,
    formatTime,
    isM3u8Url,
    isMobile,
    parseShareInput
} from "./config.js";
import { fetchFeed, fetchVodDetail, resolveExternalUrl, searchVod } from "./api.js";
import {
    clearHistory,
    getFavorites,
    getHistory,
    getPrefs,
    getProgress,
    isFavorite,
    removeHistory,
    toggleFavorite,
    updatePrefs,
    upsertHistory
} from "./store.js";
import { CinemaPlayer } from "./player.js";

const $ = id => document.getElementById(id);

const els = {
    brandHome: $("brandHome"),
    navTabs: document.querySelectorAll(".nav-tab, .mobile-tab"),
    cinemaBtn: $("cinemaBtn"),
    cinemaBtnText: $("cinemaBtnText"),
    omniInput: $("omniInput"),
    omniBadge: $("omniBadge"),
    clearOmniBtn: $("clearOmniBtn"),
    pasteBtn: $("pasteBtn"),
    omniSubmitBtn: $("omniSubmitBtn"),
    hotTagsRow: $("hotTagsRow"),
    edgeNotice: $("edgeNotice"),
    edgeNoticeSwitchBtn: $("edgeNoticeSwitchBtn"),

    // 焦点银幕
    spotlight: $("spotlight"),
    spotlightBackdrop: $("spotlightBackdrop"),
    spotlightMeta: $("spotlightMeta"),
    spotlightTitle: $("spotlightTitle"),
    spotlightDesc: $("spotlightDesc"),
    spotlightPlayBtn: $("spotlightPlayBtn"),
    spotlightFavBtn: $("spotlightFavBtn"),
    spotlightNextBtn: $("spotlightNextBtn"),
    spotlightPoster: $("spotlightPoster"),

    // 播放舞台
    theaterSection: $("theaterSection"),
    theaterGrid: $("theaterGrid"),
    engineBadge: $("engineBadge"),
    playerNowTitle: $("playerNowTitle"),
    favBtn: $("favBtn"),
    closeTheaterBtn: $("closeTheaterBtn"),
    hlsVideo: $("hlsVideo"),
    playerFrame: $("playerFrame"),
    playerLoading: $("playerLoading"),
    loadingText: $("loadingText"),
    resumeBanner: $("resumeBanner"),
    resumeText: $("resumeText"),
    resumeRestartBtn: $("resumeRestartBtn"),

    // 播放底座
    hlsToolbar: $("hlsToolbar"),
    speedGroup: $("speedGroup"),
    autoNextBtn: $("autoNextBtn"),
    pipBtn: $("pipBtn"),
    fallbackEngineBtn: $("fallbackEngineBtn"),
    lineBar: $("lineBar"),
    linePills: $("linePills"),
    statusText: $("statusText"),
    findVodBtn: $("findVodBtn"),
    prevEpBtn: $("prevEpBtn"),
    nextEpBtn: $("nextEpBtn"),
    nextLineBtn: $("nextLineBtn"),
    refreshBtn: $("refreshBtn"),
    newWinBtn: $("newWinBtn"),

    // 选集侧栏
    episodePanel: $("episodePanel"),
    vodMiniPoster: $("vodMiniPoster"),
    vodMetaTitle: $("vodMetaTitle"),
    vodMetaTags: $("vodMetaTags"),
    vodBlurb: $("vodBlurb"),
    epCountLabel: $("epCountLabel"),
    epOrderBtn: $("epOrderBtn"),
    epSourceTabs: $("epSourceTabs"),
    epRangeTabs: $("epRangeTabs"),
    epGrid: $("epGrid"),

    // 三大视图
    viewDiscover: $("viewDiscover"),
    viewParse: $("viewParse"),
    viewLibrary: $("viewLibrary"),
    channelBar: $("channelBar"),
    discoverTitle: $("discoverTitle"),
    discoverSub: $("discoverSub"),
    backFeedBtn: $("backFeedBtn"),
    posterGrid: $("posterGrid"),
    loadMoreWrap: $("loadMoreWrap"),
    loadMoreBtn: $("loadMoreBtn"),

    parseQuickPasteBtn: $("parseQuickPasteBtn"),
    platformGrid: $("platformGrid"),
    favoritesGrid: $("favoritesGrid"),
    historyList: $("historyList"),
    clearHistoryBtn: $("clearHistoryBtn"),
    toast: $("toast")
};

const prefs = getPrefs();
const state = {
    view: "discover",
    edgeAvailable: true,
    channelId: "",
    feedPage: 1,
    feedPageCount: 1,
    feedLoading: false,
    searchMode: false,
    searchKeyword: "",
    spotlightPool: [],
    spotlightIndex: 0,
    spotlightDetailCache: new Map(),
    parserIndex: Math.min(Math.max(0, prefs.parserIndex), PARSE_SOURCES.length - 1),
    pendingShareTitle: "",

    playType: "none", // "vod" | "m3u8" | "url" | "none"
    currentVod: null,
    sourceIndex: 0,
    episodeIndex: 0,
    epDescending: false,
    epRangeIndex: 0,
    currentUrl: "",
    currentTitle: "",
    currentRawM3u8: ""
};

const EP_PAGE_SIZE = 30;
let toastTimer = null;

function showToast(msg) {
    clearTimeout(toastTimer);
    els.toast.textContent = msg;
    els.toast.classList.add("show");
    toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2500);
}

const player = new CinemaPlayer(
    {
        video: els.hlsVideo,
        iframe: els.playerFrame,
        loading: els.playerLoading,
        loadingText: els.loadingText,
        resumeBanner: els.resumeBanner,
        resumeText: els.resumeText,
        resumeRestartBtn: els.resumeRestartBtn
    },
    {
        onProgress(currentTime, duration) {
            if (state.playType === "vod" && state.currentVod) {
                const ep = getCurrentEpisode();
                upsertHistory({
                    key: `vod:${state.currentVod.id}`,
                    type: "vod",
                    vodId: state.currentVod.id,
                    title: state.currentVod.name,
                    pic: state.currentVod.pic,
                    epIndex: state.episodeIndex,
                    epName: ep ? ep.name : "",
                    progress: Math.floor(currentTime),
                    duration: Math.floor(duration || 0)
                });
                if (state.view === "library") renderLibrary();
            }
        },
        onEnded() {
            if (state.playType === "vod") {
                const eps = getCurrentEpisodes();
                if (state.episodeIndex + 1 < eps.length) {
                    showToast(`即将连播 ${eps[state.episodeIndex + 1].name}`);
                    playVodEpisode(state.episodeIndex + 1);
                }
            }
        },
        onHlsFallback() {
            els.engineBadge.textContent = "备用播放器";
            els.engineBadge.classList.add("iframe");
            showToast("主线路受限，已自动切换至备用播放器");
        }
    }
);

player.setPlaybackRate(prefs.playbackRate);
player.setAutoNext(prefs.autoNext);

function getCurrentEpisodes() {
    if (!state.currentVod || !state.currentVod.sources || !state.currentVod.sources.length) return [];
    const src = state.currentVod.sources[state.sourceIndex] || state.currentVod.sources[0];
    return src ? src.episodes : [];
}

function getCurrentEpisode() {
    const eps = getCurrentEpisodes();
    return eps[state.episodeIndex] || null;
}

/* ========== 视图与基础渲染 ========== */
function switchView(viewName) {
    const alreadyActive = state.view === viewName;
    state.view = viewName;
    els.navTabs.forEach(btn => {
        const active = btn.dataset.view === viewName;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-selected", String(active));
    });
    els.viewDiscover.classList.toggle("active", viewName === "discover");
    els.viewParse.classList.toggle("active", viewName === "parse");
    els.viewLibrary.classList.toggle("active", viewName === "library");
    if (viewName === "library") renderLibrary();
    if (alreadyActive) {
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
}

function renderHotTags() {
    els.hotTagsRow.innerHTML = `<span class="hot-tags-label">常搜</span>`;
    HOT_KEYWORDS.forEach(kw => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "hot-tag";
        btn.textContent = kw;
        btn.addEventListener("click", () => {
            els.omniInput.value = kw;
            updateOmniUI();
            handleSearch(kw);
        });
        els.hotTagsRow.appendChild(btn);
    });
}

function renderChannels() {
    els.channelBar.innerHTML = "";
    CHANNELS.forEach(ch => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `channel-chip ${ch.id === state.channelId && !state.searchMode ? "active" : ""}`;
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(ch.id === state.channelId && !state.searchMode));
        btn.textContent = ch.name;
        btn.addEventListener("click", () => {
            state.channelId = ch.id;
            state.searchMode = false;
            state.searchKeyword = "";
            els.backFeedBtn.style.display = "none";
            renderChannels();
            loadFeed(1, false);
        });
        els.channelBar.appendChild(btn);
    });
}

function renderParseLines() {
    els.linePills.innerHTML = "";
    PARSE_SOURCES.forEach((src, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `line-pill ${idx === state.parserIndex ? "active" : ""}`;
        const label = document.createElement("span");
        label.textContent = src.name;
        btn.appendChild(label);
        if (src.tag) {
            const tag = document.createElement("span");
            tag.className = "pill-tag";
            tag.textContent = src.tag;
            btn.appendChild(tag);
        }
        btn.addEventListener("click", () => selectParserLine(idx, true));
        els.linePills.appendChild(btn);
    });
}

function selectParserLine(index, replay) {
    state.parserIndex = index;
    updatePrefs({ parserIndex: index });
    els.linePills.querySelectorAll(".line-pill").forEach((el, idx) => {
        const active = idx === index;
        el.classList.toggle("active", active);
        if (active) el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    });
    if (replay && state.playType === "url" && state.currentUrl) {
        playExternalUrl(state.currentUrl, state.currentTitle, true);
        showToast(`已切换至 ${PARSE_SOURCES[index].name}`);
    }
}

function renderPlatforms() {
    els.platformGrid.innerHTML = "";
    PLATFORMS.forEach(p => {
        const a = document.createElement("a");
        a.className = "site-card";
        a.href = p.home;
        a.target = "_blank";
        a.rel = "noopener noreferrer";

        const avatar = document.createElement("div");
        avatar.className = "site-avatar";
        avatar.style.background = p.color;
        avatar.textContent = p.short;

        const info = document.createElement("div");
        const name = document.createElement("div");
        name.className = "site-name";
        name.textContent = p.name;
        const desc = document.createElement("div");
        desc.className = "site-desc";
        desc.textContent = p.desc;

        info.appendChild(name);
        info.appendChild(desc);
        a.appendChild(avatar);
        a.appendChild(info);
        els.platformGrid.appendChild(a);
    });
}

function renderSpeedButtons() {
    const rates = [0.75, 1, 1.25, 1.5, 2];
    els.speedGroup.innerHTML = "";
    rates.forEach(r => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `speed-btn ${r === player.playbackRate ? "active" : ""}`;
        btn.textContent = `${r}x`;
        btn.addEventListener("click", () => {
            player.setPlaybackRate(r);
            updatePrefs({ playbackRate: r });
            renderSpeedButtons();
            showToast(`播放倍速 ${r}x`);
        });
        els.speedGroup.appendChild(btn);
    });
}

function renderAutoNextBtn() {
    els.autoNextBtn.textContent = player.autoNext ? "自动连播：开" : "自动连播：关";
    els.autoNextBtn.classList.toggle("accent", player.autoNext);
}

function initMobileCapabilities() {
    if (!document.pictureInPictureEnabled) {
        els.pipBtn.classList.add("hidden");
    }
}

/* ========== 焦点银幕（今夜放映） ========== */
function updateSpotlightVisibility() {
    const shouldShow = !state.searchMode && state.playType === "none" && state.spotlightPool.length > 0;
    els.spotlight.style.display = shouldShow ? "grid" : "none";
}

function renderSpotlightItem() {
    if (!state.spotlightPool.length) {
        els.spotlight.style.display = "none";
        return;
    }
    const item = state.spotlightPool[state.spotlightIndex % state.spotlightPool.length];
    els.spotlightTitle.textContent = item.name;
    els.spotlightPoster.src = item.pic || "";
    els.spotlightBackdrop.src = item.pic || "";

    els.spotlightMeta.innerHTML = "";
    const lead = document.createElement("strong");
    lead.textContent = "今日推荐";
    els.spotlightMeta.appendChild(lead);

    [item.type, item.year, item.area, item.remarks, item.score && Number(item.score) > 0 ? `${item.score} 分` : ""]
        .filter(Boolean)
        .forEach(label => {
            const s = document.createElement("span");
            s.textContent = label;
            els.spotlightMeta.appendChild(s);
        });

    const cached = state.spotlightDetailCache.get(item.id);
    els.spotlightDesc.textContent = cached || "点击开始播放即可直连高清画质，支持倍速与断点续播。";

    const faved = isFavorite(item.id);
    els.spotlightFavBtn.textContent = faved ? "已在片单" : "加入片单";

    updateSpotlightVisibility();

    // 静默补全焦点影片的一句话简介
    if (!cached && state.edgeAvailable) {
        fetchVodDetail(item.id).then(res => {
            const blurb = res.data && res.data.blurb;
            if (blurb) {
                state.spotlightDetailCache.set(item.id, blurb);
                const cur = state.spotlightPool[state.spotlightIndex % state.spotlightPool.length];
                if (cur && cur.id === item.id) {
                    els.spotlightDesc.textContent = blurb;
                }
            }
        }).catch(() => {});
    }
}

/* ========== 海报画廊与搜片 ========== */
function renderSkeletons(count = 12) {
    els.posterGrid.innerHTML = "";
    for (let i = 0; i < count; i++) {
        const card = document.createElement("div");
        card.className = "skeleton-card";
        card.innerHTML = `<div class="skeleton-poster"></div><div class="skeleton-line"></div>`;
        els.posterGrid.appendChild(card);
    }
}

function createPosterCard(item) {
    const card = document.createElement("article");
    card.className = "poster-card";
    card.tabIndex = 0;

    const thumb = document.createElement("div");
    thumb.className = "poster-thumb";

    if (item.pic) {
        const img = document.createElement("img");
        img.src = item.pic;
        img.alt = item.name;
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        img.addEventListener("error", () => {
            img.remove();
            const fb = document.createElement("div");
            fb.className = "poster-fallback";
            fb.textContent = item.name;
            thumb.appendChild(fb);
        });
        thumb.appendChild(img);
    } else {
        const fb = document.createElement("div");
        fb.className = "poster-fallback";
        fb.textContent = item.name;
        thumb.appendChild(fb);
    }

    if (item.score && Number(item.score) > 0) {
        const topTag = document.createElement("span");
        topTag.className = "poster-tag-top";
        topTag.textContent = `${item.score}`;
        thumb.appendChild(topTag);
    } else if (item.year) {
        const topTag = document.createElement("span");
        topTag.className = "poster-tag-top";
        topTag.textContent = item.year;
        thumb.appendChild(topTag);
    }

    if (item.remarks) {
        const botTag = document.createElement("span");
        botTag.className = "poster-tag-bottom";
        botTag.textContent = item.remarks;
        thumb.appendChild(botTag);
    }

    const mask = document.createElement("div");
    mask.className = "poster-play-mask";
    mask.innerHTML = `<div class="poster-play-circle"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 5.2v13.6c0 1 .9 1.6 1.8 1.1l11-6.8c.8-.5.8-1.7 0-2.2l-11-6.8C7.9 3.6 7 4.2 7 5.2z"/></svg></div>`;
    thumb.appendChild(mask);

    const info = document.createElement("div");
    info.className = "poster-info";

    const title = document.createElement("div");
    title.className = "poster-title";
    title.textContent = item.name;
    title.title = item.name;

    const sub = document.createElement("div");
    sub.className = "poster-sub";
    sub.textContent = [item.type, item.year, item.area].filter(Boolean).join("  ") || "点击放映";

    info.appendChild(title);
    info.appendChild(sub);
    card.appendChild(thumb);
    card.appendChild(info);

    const launch = () => openVod(item.id);
    card.addEventListener("click", launch);
    card.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            launch();
        }
    });
    return card;
}

async function loadFeed(page = 1, append = false) {
    if (state.feedLoading) return;
    state.feedLoading = true;
    const ch = CHANNELS.find(c => c.id === state.channelId) || CHANNELS[0];
    els.discoverTitle.textContent = ch.name;
    els.discoverSub.textContent = "点击海报直接放映";
    if (!append) renderSkeletons(12);
    els.loadMoreBtn.disabled = true;
    els.loadMoreBtn.textContent = "加载中";

    try {
        const res = await fetchFeed(state.channelId, page);
        state.edgeAvailable = true;
        els.edgeNotice.classList.remove("visible");
        state.feedPage = res.page || page;
        state.feedPageCount = res.pagecount || 1;

        if (!append) {
            els.posterGrid.innerHTML = "";
            const withPosters = (res.list || []).filter(item => item.pic);
            if (withPosters.length) {
                state.spotlightPool = withPosters.slice(0, 6);
                state.spotlightIndex = 0;
                renderSpotlightItem();
            } else {
                state.spotlightPool = [];
                updateSpotlightVisibility();
            }
        }

        if (!res.list || !res.list.length) {
            if (!append) {
                els.posterGrid.innerHTML = `<div class="empty-box" style="grid-column: 1 / -1;">当前频道暂无影片，可切换其他频道浏览。</div>`;
            }
        } else {
            res.list.forEach(item => els.posterGrid.appendChild(createPosterCard(item)));
        }

        const hasMore = state.feedPage < state.feedPageCount;
        els.loadMoreWrap.style.display = hasMore ? "block" : "none";
    } catch (err) {
        if (err.message === "EDGE_UNAVAILABLE") {
            state.edgeAvailable = false;
            els.edgeNotice.classList.add("visible");
            els.spotlight.style.display = "none";
            els.posterGrid.innerHTML = `<div class="empty-box" style="grid-column: 1 / -1;">站内影视库需在 Cloudflare Pages 线上环境加载；您现在仍可前往「链接播放」粘贴任意视频链接观看。</div>`;
            els.loadMoreWrap.style.display = "none";
        } else {
            if (!append) {
                els.posterGrid.innerHTML = `<div class="empty-box" style="grid-column: 1 / -1;">影片列表未能加载（${err.message}），请刷新重试。</div>`;
            }
            showToast(err.message);
        }
    } finally {
        state.feedLoading = false;
        els.loadMoreBtn.disabled = false;
        els.loadMoreBtn.textContent = "加载更多影片";
    }
}

async function handleSearch(keyword) {
    const wd = (keyword || "").trim();
    if (!wd) return;
    switchView("discover");
    state.searchMode = true;
    state.searchKeyword = wd;
    updateSpotlightVisibility();
    renderChannels();
    els.backFeedBtn.style.display = "inline-flex";
    els.discoverTitle.textContent = `「${wd}」`;
    els.discoverSub.textContent = "正在检索片源";
    els.loadMoreWrap.style.display = "none";
    renderSkeletons(8);

    try {
        const res = await searchVod(wd);
        els.posterGrid.innerHTML = "";
        if (!res.list || !res.list.length) {
            els.discoverSub.textContent = "暂无匹配影片";
            els.posterGrid.innerHTML = `<div class="empty-box" style="grid-column: 1 / -1;">未找到「${wd}」，可以换个关键词，或前往「链接播放」粘贴平台链接观看。</div>`;
            return;
        }
        els.discoverSub.textContent = `找到 ${res.list.length} 部影片`;
        res.list.forEach(item => els.posterGrid.appendChild(createPosterCard(item)));
    } catch (err) {
        if (err.message === "EDGE_UNAVAILABLE") {
            els.edgeNotice.classList.add("visible");
            els.posterGrid.innerHTML = `<div class="empty-box" style="grid-column: 1 / -1;">站内检索需在 Cloudflare Pages 线上环境使用。</div>`;
        } else {
            els.posterGrid.innerHTML = `<div class="empty-box" style="grid-column: 1 / -1;">检索失败（${err.message}），请稍后重试。</div>`;
            showToast(err.message);
        }
    }
}

/* ========== 站内影片放映与选集 ========== */
async function openVod(vodId, preferredEpIndex = null) {
    els.theaterSection.classList.add("active");
    els.theaterGrid.classList.add("has-sidebar");
    els.episodePanel.classList.add("active");
    els.hlsToolbar.classList.add("active");
    els.lineBar.classList.remove("active");
    player.showLoading("正在读取影片与选集");
    window.scrollTo({ top: 0, behavior: "smooth" });

    try {
        const res = await fetchVodDetail(vodId);
        const vod = res.data;
        if (!vod || !vod.sources || !vod.sources.length) {
            throw new Error("该影片暂无可播放选集");
        }

        state.playType = "vod";
        state.currentVod = vod;
        state.sourceIndex = 0;
        updateSpotlightVisibility();

        let targetEp = 0;
        if (Number.isInteger(preferredEpIndex) && preferredEpIndex >= 0) {
            targetEp = preferredEpIndex;
        } else {
            const hist = getHistory().find(h => h.key === `vod:${vod.id}`);
            if (hist && Number.isInteger(hist.epIndex)) {
                targetEp = hist.epIndex;
            }
        }

        const maxEp = vod.sources[0].episodes.length - 1;
        state.episodeIndex = Math.min(Math.max(0, targetEp), maxEp);

        renderVodSidebar();
        playVodEpisode(state.episodeIndex);
    } catch (err) {
        player.hideLoading();
        showToast(err.message || "影片加载失败");
    }
}

function renderVodSidebar() {
    const vod = state.currentVod;
    if (!vod) return;

    els.vodMiniPoster.src = vod.pic || "";
    els.vodMiniPoster.style.display = vod.pic ? "block" : "none";
    els.vodMetaTitle.textContent = vod.name;
    els.vodMetaTags.textContent = [vod.type, vod.year, vod.area, vod.remarks, vod.score && Number(vod.score) > 0 ? `${vod.score} 分` : ""].filter(Boolean).join("  ");
    els.vodBlurb.textContent = vod.blurb || "暂无剧情简介。";

    updateFavBtnUI();

    els.epSourceTabs.innerHTML = "";
    if (vod.sources.length > 1) {
        vod.sources.forEach((src, idx) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `mini-btn ${idx === state.sourceIndex ? "fav-active" : ""}`;
            btn.textContent = src.name;
            btn.addEventListener("click", () => {
                state.sourceIndex = idx;
                const eps = getCurrentEpisodes();
                state.episodeIndex = Math.min(state.episodeIndex, Math.max(0, eps.length - 1));
                renderVodSidebar();
                playVodEpisode(state.episodeIndex);
            });
            els.epSourceTabs.appendChild(btn);
        });
    }

    const eps = getCurrentEpisodes();
    els.epCountLabel.textContent = `选集（共 ${eps.length} 集）`;
    els.epOrderBtn.textContent = state.epDescending ? "倒序" : "正序";

    const ordered = eps.map((_, i) => i);
    if (state.epDescending) ordered.reverse();

    const totalRanges = Math.ceil(ordered.length / EP_PAGE_SIZE);
    els.epRangeTabs.innerHTML = "";
    let visibleIndices = ordered;

    if (totalRanges > 1) {
        state.epRangeIndex = Math.min(Math.max(0, state.epRangeIndex), totalRanges - 1);
        for (let r = 0; r < totalRanges; r++) {
            const start = r * EP_PAGE_SIZE;
            const end = Math.min(ordered.length, start + EP_PAGE_SIZE);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `ep-range-btn ${r === state.epRangeIndex ? "active" : ""}`;
            btn.textContent = `${ordered[start] + 1}-${ordered[end - 1] + 1}`;
            btn.addEventListener("click", () => {
                state.epRangeIndex = r;
                renderVodSidebar();
            });
            els.epRangeTabs.appendChild(btn);
        }
        const sliceStart = state.epRangeIndex * EP_PAGE_SIZE;
        visibleIndices = ordered.slice(sliceStart, sliceStart + EP_PAGE_SIZE);
    } else {
        state.epRangeIndex = 0;
    }

    els.epGrid.innerHTML = "";
    visibleIndices.forEach(idx => {
        const ep = eps[idx];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `ep-btn ${idx === state.episodeIndex ? "active" : ""}`;
        btn.textContent = ep.name;
        btn.title = ep.name;
        btn.addEventListener("click", () => playVodEpisode(idx));
        els.epGrid.appendChild(btn);
    });
}

function playVodEpisode(epIdx) {
    const eps = getCurrentEpisodes();
    if (!eps.length || epIdx < 0 || epIdx >= eps.length) return;

    state.episodeIndex = epIdx;
    const ep = eps[epIdx];
    const vod = state.currentVod;
    state.currentRawM3u8 = ep.url;
    state.currentUrl = ep.url;
    state.currentTitle = `${vod.name}  ${ep.name}`;

    els.theaterSection.classList.add("active");
    els.theaterGrid.classList.add("has-sidebar");
    els.episodePanel.classList.add("active");
    els.hlsToolbar.classList.add("active");
    els.lineBar.classList.remove("active");

    els.engineBadge.textContent = "直连播放";
    els.engineBadge.classList.remove("iframe");
    els.playerNowTitle.textContent = state.currentTitle;
    els.favBtn.style.display = "inline-flex";

    els.findVodBtn.classList.add("hidden");
    els.nextLineBtn.classList.add("hidden");
    els.prevEpBtn.classList.toggle("hidden", epIdx <= 0);
    els.nextEpBtn.classList.toggle("hidden", epIdx >= eps.length - 1);
    els.statusText.textContent = `正在播放 ${vod.name}（${ep.name}）`;

    const posInOrder = state.epDescending ? (eps.length - 1 - epIdx) : epIdx;
    state.epRangeIndex = Math.floor(posInOrder / EP_PAGE_SIZE);

    renderVodSidebar();
    const activeEpBtn = els.epGrid.querySelector(".ep-btn.active");
    activeEpBtn?.scrollIntoView({ behavior: "smooth", block: "nearest" });

    const progressKey = `vod:${vod.id}:s${state.sourceIndex}:e${epIdx}`;
    if (isM3u8Url(ep.url)) {
        player.playHls(ep.url, progressKey, `正在加载 ${ep.name}`);
    } else {
        els.engineBadge.textContent = "在线播放";
        els.engineBadge.classList.add("iframe");
        player.playIframe(ep.url, `正在加载 ${ep.name}`);
    }

    const saved = getProgress(progressKey);
    upsertHistory({
        key: `vod:${vod.id}`,
        type: "vod",
        vodId: vod.id,
        title: vod.name,
        pic: vod.pic,
        epIndex: epIdx,
        epName: ep.name,
        progress: saved ? saved.time : 0,
        duration: saved ? saved.duration : 0
    });
}

function updateFavBtnUI() {
    if (!state.currentVod) return;
    const faved = isFavorite(state.currentVod.id);
    els.favBtn.classList.toggle("fav-active", faved);
    els.favBtn.textContent = faved ? "已在片单" : "加入片单";
}

/* ========== 外部链接 & M3U8 直链播放 ========== */
async function playExternalUrl(rawUrl, explicitTitle = "", skipResolve = false) {
    const url = rawUrl;
    const title = explicitTitle || "";

    if (isM3u8Url(url)) {
        state.playType = "m3u8";
        state.currentVod = null;
        state.currentUrl = url;
        state.currentRawM3u8 = url;
        state.currentTitle = title || "M3U8 直链视频";
        updateSpotlightVisibility();

        els.theaterSection.classList.add("active");
        els.theaterGrid.classList.remove("has-sidebar");
        els.episodePanel.classList.remove("active");
        els.hlsToolbar.classList.add("active");
        els.lineBar.classList.remove("active");
        els.favBtn.style.display = "none";

        els.engineBadge.textContent = "直连播放";
        els.engineBadge.classList.remove("iframe");
        els.playerNowTitle.textContent = state.currentTitle;
        els.statusText.textContent = `正在播放 ${formatReadableUrl(url)}`;
        els.findVodBtn.classList.add("hidden");
        els.prevEpBtn.classList.add("hidden");
        els.nextEpBtn.classList.add("hidden");
        els.nextLineBtn.classList.add("hidden");

        player.playHls(url, `m3u8:${url}`, "正在加载视频流");
        upsertHistory({
            key: `url:${url}`,
            type: "url",
            url,
            title: state.currentTitle,
            parserName: "直连播放"
        });
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
    }

    state.playType = "url";
    state.currentVod = null;
    state.currentUrl = url;
    state.currentTitle = title;
    updateSpotlightVisibility();

    els.theaterSection.classList.add("active");
    els.theaterGrid.classList.remove("has-sidebar");
    els.episodePanel.classList.remove("active");
    els.hlsToolbar.classList.remove("active");
    els.lineBar.classList.add("active");
    els.favBtn.style.display = "none";

    const parser = PARSE_SOURCES[state.parserIndex] || PARSE_SOURCES[0];
    const site = detectSiteInfo(url);
    const displayTitle = title || (site ? `${site.name}视频` : formatReadableUrl(url));

    els.engineBadge.textContent = parser.name;
    els.engineBadge.classList.add("iframe");
    els.playerNowTitle.textContent = displayTitle;
    els.statusText.textContent = `正在使用 ${parser.name} 播放`;

    els.prevEpBtn.classList.add("hidden");
    els.nextEpBtn.classList.add("hidden");
    els.nextLineBtn.classList.remove("hidden");
    els.findVodBtn.classList.toggle("hidden", !title || !state.edgeAvailable);

    const parseUrl = buildParseUrl(parser, url);
    player.playIframe(parseUrl, `正在使用 ${parser.name} 加载画面`);

    upsertHistory({
        key: `url:${url}`,
        type: "url",
        url,
        title: title || "",
        parserName: parser.name
    });
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (!skipResolve && state.edgeAvailable) {
        try {
            const res = await resolveExternalUrl(url);
            const info = res.data;
            if (!info || state.currentUrl !== url) return;

            const resolvedChanged = info.resolvedUrl && info.resolvedUrl !== url && !isM3u8Url(info.resolvedUrl);
            const detectedTitle = info.title || title;

            if (detectedTitle) {
                state.currentTitle = detectedTitle;
                els.playerNowTitle.textContent = info.episode > 0 ? `${detectedTitle}  第${info.episode}集` : detectedTitle;
                els.findVodBtn.classList.remove("hidden");
                upsertHistory({
                    key: `url:${resolvedChanged ? info.resolvedUrl : url}`,
                    type: "url",
                    url: resolvedChanged ? info.resolvedUrl : url,
                    title: detectedTitle,
                    parserName: parser.name
                });
            }

            if (resolvedChanged && /b23\.tv|t\.cn|url\.cn/i.test(url)) {
                state.currentUrl = info.resolvedUrl;
                els.omniInput.value = info.resolvedUrl;
                updateOmniUI();
                player.playIframe(buildParseUrl(parser, info.resolvedUrl), `已还原短链，正在加载 ${parser.name}`);
                showToast("已还原短链地址");
            }
        } catch (_) {}
    }
}

/* ========== 我的片单与观看历史 ========== */
function renderLibrary() {
    const favs = getFavorites();
    els.favoritesGrid.innerHTML = "";
    if (!favs.length) {
        els.favoritesGrid.innerHTML = `<div class="empty-box" style="grid-column: 1 / -1;">片单还没有影片。在任意影片播放页点击「加入片单」，即可在这里快速回看。</div>`;
    } else {
        favs.forEach(item => els.favoritesGrid.appendChild(createPosterCard(item)));
    }

    const hist = getHistory();
    els.historyList.innerHTML = "";
    if (!hist.length) {
        els.historyList.innerHTML = `<div class="empty-box">暂无观看记录。开始播放后会自动保存观看进度。</div>`;
        return;
    }

    hist.forEach(item => {
        const row = document.createElement("div");
        row.className = "history-item";

        const badge = document.createElement("span");
        badge.className = "history-badge";

        const body = document.createElement("div");
        body.className = "history-body";

        const titleEl = document.createElement("div");
        titleEl.className = "history-title";

        const metaEl = document.createElement("div");
        metaEl.className = "history-meta";

        if (item.type === "vod") {
            badge.style.background = "#9A7437";
            badge.textContent = "站内片源";
            titleEl.textContent = item.title || "站内影片";
            const progText = item.progress > 5 ? `  看到 ${formatTime(item.progress)}` : "";
            metaEl.textContent = `${item.epName || "第1集"}${progText}  ${item.time || ""}`;

            body.appendChild(titleEl);
            body.appendChild(metaEl);

            if (item.duration > 30 && item.progress > 5) {
                const pct = Math.min(100, Math.round((item.progress / item.duration) * 100));
                const track = document.createElement("div");
                track.className = "progress-track";
                const fill = document.createElement("div");
                fill.className = "progress-fill";
                fill.style.width = `${pct}%`;
                track.appendChild(fill);
                body.appendChild(track);
            }

            row.addEventListener("click", () => openVod(item.vodId, item.epIndex));
        } else {
            const site = detectSiteInfo(item.url) || { name: "外部链接", color: "#475569" };
            badge.style.background = site.color;
            badge.textContent = site.name;
            titleEl.textContent = item.title || formatReadableUrl(item.url);
            metaEl.textContent = `${item.parserName || "线路播放"}  ${item.time || ""}`;

            body.appendChild(titleEl);
            body.appendChild(metaEl);

            row.addEventListener("click", () => {
                els.omniInput.value = item.url;
                updateOmniUI();
                playExternalUrl(item.url, item.title || "");
            });
        }

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "del-btn";
        delBtn.title = "删除记录";
        delBtn.textContent = "×";
        delBtn.addEventListener("click", e => {
            e.stopPropagation();
            removeHistory(item.key);
            renderLibrary();
        });

        row.appendChild(badge);
        row.appendChild(body);
        row.appendChild(delBtn);
        els.historyList.appendChild(row);
    });
}

/* ========== 输入栏交互 ========== */
function updateOmniUI() {
    const val = els.omniInput.value;
    els.clearOmniBtn.classList.toggle("visible", val.length > 0);
    const { url } = parseShareInput(val);
    if (url) {
        const info = detectSiteInfo(url) || { name: "链接", color: "#76726A" };
        els.omniBadge.textContent = info.name;
        els.omniBadge.style.background = info.color;
        els.omniBadge.classList.add("visible");
        els.omniSubmitBtn.textContent = "播放";
    } else {
        els.omniBadge.classList.remove("visible");
        els.omniSubmitBtn.textContent = "搜索";
    }
}

function submitOmniInput() {
    const raw = els.omniInput.value.trim();
    if (!raw) {
        showToast("请输入影片名称或粘贴视频链接");
        els.omniInput.focus();
        return;
    }
    if (isMobile) els.omniInput.blur();
    const { url, title } = parseShareInput(raw);
    if (url) {
        const finalTitle = title || state.pendingShareTitle || "";
        state.pendingShareTitle = "";
        els.omniInput.value = url;
        updateOmniUI();
        playExternalUrl(url, finalTitle);
    } else {
        handleSearch(raw);
    }
}

async function handlePasteClick() {
    try {
        const text = await navigator.clipboard.readText();
        if (!text.trim()) {
            showToast("剪贴板为空");
            els.omniInput.focus();
            return;
        }
        const { url, title } = parseShareInput(text);
        if (url) {
            els.omniInput.value = url;
            state.pendingShareTitle = title;
            updateOmniUI();
            playExternalUrl(url, title);
        } else {
            els.omniInput.value = text.trim();
            updateOmniUI();
            handleSearch(text.trim());
        }
    } catch (_) {
        els.omniInput.focus();
        showToast(isMobile ? "请长按输入框手动粘贴" : "请使用 Ctrl+V 手动粘贴");
    }
}

function setCinemaMode(enabled) {
    document.body.classList.toggle("cinema-mode", enabled);
    els.cinemaBtn.classList.toggle("active", enabled);
    els.cinemaBtnText.textContent = enabled ? "开灯" : "关灯";
    showToast(enabled ? (isMobile ? "已关灯" : "已关灯，按 Esc 可开灯") : "已开灯");
}

/* ========== 事件绑定 ========== */
els.brandHome.addEventListener("click", () => {
    switchView("discover");
    if (state.searchMode) {
        state.searchMode = false;
        els.backFeedBtn.style.display = "none";
        renderChannels();
        loadFeed(1, false);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
});

els.navTabs.forEach(tab => {
    tab.addEventListener("click", () => switchView(tab.dataset.view));
});

els.cinemaBtn.addEventListener("click", () => {
    setCinemaMode(!document.body.classList.contains("cinema-mode"));
});

els.spotlightPlayBtn.addEventListener("click", () => {
    const item = state.spotlightPool[state.spotlightIndex % state.spotlightPool.length];
    if (item) openVod(item.id);
});

els.spotlightFavBtn.addEventListener("click", () => {
    const item = state.spotlightPool[state.spotlightIndex % state.spotlightPool.length];
    if (!item) return;
    const added = toggleFavorite(item);
    els.spotlightFavBtn.textContent = added ? "已在片单" : "加入片单";
    showToast(added ? `已加入片单：${item.name}` : "已移出片单");
    if (state.view === "library") renderLibrary();
});

els.spotlightNextBtn.addEventListener("click", () => {
    if (state.spotlightPool.length <= 1) return;
    state.spotlightIndex = (state.spotlightIndex + 1) % state.spotlightPool.length;
    renderSpotlightItem();
});

els.omniInput.addEventListener("input", () => {
    state.pendingShareTitle = "";
    updateOmniUI();
});

els.omniInput.addEventListener("paste", () => {
    setTimeout(() => {
        const raw = els.omniInput.value;
        const { url, title } = parseShareInput(raw);
        if (url && url !== raw.trim()) {
            els.omniInput.value = url;
            state.pendingShareTitle = title;
            showToast(title ? `已提取「${title}」链接` : "已提取视频链接");
        }
        updateOmniUI();
    }, 0);
});

els.omniInput.addEventListener("keydown", e => {
    if (e.key === "Enter") submitOmniInput();
});

els.clearOmniBtn.addEventListener("click", () => {
    els.omniInput.value = "";
    state.pendingShareTitle = "";
    updateOmniUI();
    els.omniInput.focus();
});

els.pasteBtn.addEventListener("click", handlePasteClick);
els.parseQuickPasteBtn?.addEventListener("click", handlePasteClick);
els.omniSubmitBtn.addEventListener("click", submitOmniInput);

els.vodBlurb.addEventListener("click", () => {
    els.vodBlurb.classList.toggle("expanded");
});

els.edgeNoticeSwitchBtn.addEventListener("click", () => switchView("parse"));

els.backFeedBtn.addEventListener("click", () => {
    state.searchMode = false;
    state.searchKeyword = "";
    els.backFeedBtn.style.display = "none";
    renderChannels();
    loadFeed(1, false);
});

els.loadMoreBtn.addEventListener("click", () => {
    loadFeed(state.feedPage + 1, true);
});

els.closeTheaterBtn.addEventListener("click", () => {
    player.stop();
    els.theaterSection.classList.remove("active");
    state.playType = "none";
    updateSpotlightVisibility();
    if (document.body.classList.contains("cinema-mode")) {
        setCinemaMode(false);
    }
});

els.favBtn.addEventListener("click", () => {
    if (!state.currentVod) return;
    const added = toggleFavorite(state.currentVod);
    updateFavBtnUI();
    showToast(added ? `已加入片单：${state.currentVod.name}` : "已移出片单");
    if (state.view === "library") renderLibrary();
});

els.autoNextBtn.addEventListener("click", () => {
    const nextVal = !player.autoNext;
    player.setAutoNext(nextVal);
    updatePrefs({ autoNext: nextVal });
    renderAutoNextBtn();
    showToast(nextVal ? "已开启自动连播" : "已关闭自动连播");
});

els.pipBtn.addEventListener("click", async () => {
    const ok = await player.togglePiP();
    if (!ok) showToast("当前浏览器不支持画中画");
});

els.fallbackEngineBtn.addEventListener("click", () => {
    if (player.engine === "hls" && state.currentRawM3u8) {
        els.engineBadge.textContent = "备用播放器";
        els.engineBadge.classList.add("iframe");
        player.switchHlsToIframeFallback();
        showToast("已切换至备用播放器");
    } else if (state.currentRawM3u8 && isM3u8Url(state.currentRawM3u8)) {
        els.engineBadge.textContent = "直连播放";
        els.engineBadge.classList.remove("iframe");
        const key = state.playType === "vod" && state.currentVod
            ? `vod:${state.currentVod.id}:s${state.sourceIndex}:e${state.episodeIndex}`
            : `m3u8:${state.currentRawM3u8}`;
        player.playHls(state.currentRawM3u8, key, "正在切回直连播放器");
        showToast("已切回直连播放器");
    }
});

els.epOrderBtn.addEventListener("click", () => {
    state.epDescending = !state.epDescending;
    const eps = getCurrentEpisodes();
    if (eps.length) {
        const pos = state.epDescending ? (eps.length - 1 - state.episodeIndex) : state.episodeIndex;
        state.epRangeIndex = Math.floor(pos / EP_PAGE_SIZE);
    }
    renderVodSidebar();
});

els.prevEpBtn.addEventListener("click", () => {
    if (state.playType === "vod" && state.episodeIndex > 0) {
        playVodEpisode(state.episodeIndex - 1);
    }
});

els.nextEpBtn.addEventListener("click", () => {
    if (state.playType === "vod") {
        const eps = getCurrentEpisodes();
        if (state.episodeIndex + 1 < eps.length) {
            playVodEpisode(state.episodeIndex + 1);
        }
    }
});

els.findVodBtn.addEventListener("click", () => {
    if (state.currentTitle) {
        els.omniInput.value = state.currentTitle;
        updateOmniUI();
        handleSearch(state.currentTitle);
    }
});

els.nextLineBtn.addEventListener("click", () => {
    const nextIdx = (state.parserIndex + 1) % PARSE_SOURCES.length;
    selectParserLine(nextIdx, true);
});

els.refreshBtn.addEventListener("click", () => {
    if (state.playType === "vod") {
        playVodEpisode(state.episodeIndex);
        showToast("正在重新加载当前剧集");
    } else if (state.currentUrl) {
        playExternalUrl(state.currentUrl, state.currentTitle, true);
        showToast("正在重新加载画面");
    }
});

els.newWinBtn.addEventListener("click", () => {
    if (state.playType === "vod" || state.playType === "m3u8") {
        if (state.currentRawM3u8) {
            window.open(M3U8_FALLBACK_PLAYER + encodeURIComponent(state.currentRawM3u8), "_blank", "noopener,noreferrer");
        }
    } else if (state.currentUrl) {
        const parser = PARSE_SOURCES[state.parserIndex] || PARSE_SOURCES[0];
        window.open(buildParseUrl(parser, state.currentUrl), "_blank", "noopener,noreferrer");
    }
});

els.clearHistoryBtn.addEventListener("click", () => {
    clearHistory();
    renderLibrary();
    showToast("已清空观看记录");
});

document.addEventListener("keydown", e => {
    if (e.key === "Escape" && document.body.classList.contains("cinema-mode")) {
        setCinemaMode(false);
        return;
    }
    const tag = (e.target && e.target.tagName || "").toLowerCase();
    if (tag !== "input" && tag !== "textarea" && (e.key === "n" || e.key === "N") && state.playType === "vod") {
        const eps = getCurrentEpisodes();
        if (state.episodeIndex + 1 < eps.length) {
            e.preventDefault();
            playVodEpisode(state.episodeIndex + 1);
            return;
        }
    }
    player.handleShortcut(e);
});

/* ========== 启动初始化 ========== */
function initFromUrlParams() {
    try {
        const params = new URLSearchParams(window.location.search);
        const vodId = params.get("id");
        const ep = params.get("ep");
        const url = params.get("url");
        const title = params.get("title") || "";
        const wd = params.get("wd");

        if (vodId && /^\d+$/.test(vodId)) {
            openVod(Number(vodId), ep !== null ? Number.parseInt(ep, 10) : null);
        } else if (url) {
            els.omniInput.value = url;
            updateOmniUI();
            playExternalUrl(url, title);
        } else if (wd) {
            els.omniInput.value = wd;
            updateOmniUI();
            handleSearch(wd);
        }
    } catch (_) {}
}

renderHotTags();
renderChannels();
renderParseLines();
renderPlatforms();
renderSpeedButtons();
renderAutoNextBtn();
initMobileCapabilities();
loadFeed(1, false);
initFromUrlParams();
