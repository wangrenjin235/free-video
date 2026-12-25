import { M3U8_FALLBACK_PLAYER, formatTime } from "./config.js";
import { getProgress, saveProgress } from "./store.js";

export class CinemaPlayer {
    constructor(elements, callbacks = {}) {
        this.video = elements.video;
        this.iframe = elements.iframe;
        this.loading = elements.loading;
        this.loadingText = elements.loadingText;
        this.resumeBanner = elements.resumeBanner;
        this.resumeText = elements.resumeText;
        this.resumeRestartBtn = elements.resumeRestartBtn;
        this.callbacks = callbacks;

        this.hls = null;
        this.engine = "none"; // "hls" | "iframe" | "none"
        this.currentMediaUrl = "";
        this.progressKey = "";
        this.playbackRate = 1;
        this.autoNext = true;
        this.lastSaveTs = 0;
        this.loadingTimer = null;
        this.resumeTimer = null;
        this.rafId = null;

        this._bindEvents();
    }

    _bindEvents() {
        this.video.addEventListener("loadedmetadata", () => {
            this.hideLoading();
            this.video.playbackRate = this.playbackRate;
            this._applyResumeProgress();
        });

        this.video.addEventListener("canplay", () => {
            this.hideLoading();
        });

        this.video.addEventListener("timeupdate", () => {
            if (!this.progressKey || this.video.paused) return;
            const now = Date.now();
            if (now - this.lastSaveTs >= 5000) {
                this.lastSaveTs = now;
                saveProgress(this.progressKey, this.video.currentTime, this.video.duration);
                this.callbacks.onProgress?.(this.video.currentTime, this.video.duration);
            }
        });

        this.video.addEventListener("pause", () => {
            if (this.progressKey && this.video.currentTime > 3) {
                saveProgress(this.progressKey, this.video.currentTime, this.video.duration);
                this.callbacks.onProgress?.(this.video.currentTime, this.video.duration);
            }
        });

        this.video.addEventListener("ended", () => {
            if (this.progressKey && this.video.duration) {
                saveProgress(this.progressKey, 0, this.video.duration);
            }
            if (this.autoNext) {
                this.callbacks.onEnded?.();
            }
        });

        this.iframe.addEventListener("load", () => {
            if (this.iframe.src && this.iframe.src !== "about:blank") {
                this.hideLoading();
            }
        });

        this.resumeRestartBtn?.addEventListener("click", () => {
            this.video.currentTime = 0;
            this.video.play().catch(() => {});
            this._hideResumeBanner();
        });
    }

    _applyResumeProgress() {
        if (!this.progressKey) return;
        const saved = getProgress(this.progressKey);
        const dur = this.video.duration;
        if (!saved || saved.time < 10) return;
        if (Number.isFinite(dur) && dur > 30 && saved.time > dur - 15) return;

        try {
            this.video.currentTime = saved.time;
            this.resumeText.textContent = `已自动续播至 ${formatTime(saved.time)}`;
            this.resumeBanner.classList.add("visible");
            clearTimeout(this.resumeTimer);
            this.resumeTimer = setTimeout(() => this._hideResumeBanner(), 5500);
        } catch (_) {}
    }

    _hideResumeBanner() {
        clearTimeout(this.resumeTimer);
        this.resumeBanner?.classList.remove("visible");
    }

    showLoading(text = "正在加载视频画面...") {
        clearTimeout(this.loadingTimer);
        this.loadingText.textContent = text;
        this.loading.classList.add("active");
        this.loadingTimer = setTimeout(() => this.hideLoading(), 8000);
    }

    hideLoading() {
        clearTimeout(this.loadingTimer);
        this.loading.classList.remove("active");
    }

    destroyHls() {
        if (this.hls) {
            try { this.hls.destroy(); } catch (_) {}
            this.hls = null;
        }
        try {
            this.video.pause();
            this.video.removeAttribute("src");
            this.video.load();
        } catch (_) {}
    }

    stop() {
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        this.destroyHls();
        this.iframe.src = "about:blank";
        this.video.style.display = "none";
        this.iframe.style.display = "none";
        this._hideResumeBanner();
        this.hideLoading();
        this.engine = "none";
    }

    setPlaybackRate(rate) {
        this.playbackRate = Number(rate) || 1;
        if (this.engine === "hls") {
            this.video.playbackRate = this.playbackRate;
        }
    }

    setAutoNext(enabled) {
        this.autoNext = !!enabled;
    }

    async togglePiP() {
        if (this.engine !== "hls") return false;
        if (!document.pictureInPictureEnabled) return false;
        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture();
            } else {
                await this.video.requestPictureInPicture();
            }
            return true;
        } catch (_) {
            return false;
        }
    }

    playHls(m3u8Url, progressKey = "", label = "正在高速加载视频流...") {
        this.stop();
        this.engine = "hls";
        this.currentMediaUrl = m3u8Url;
        this.progressKey = progressKey;
        this.lastSaveTs = 0;

        this.iframe.style.display = "none";
        this.video.style.display = "block";
        this.showLoading(label);

        const HlsLib = window.Hls;
        if (HlsLib && HlsLib.isSupported()) {
            const hls = new HlsLib({
                enableWorker: true,
                lowLatencyMode: false,
                backBufferLength: 60
            });
            this.hls = hls;
            hls.loadSource(m3u8Url);
            hls.attachMedia(this.video);
            hls.on(HlsLib.Events.MANIFEST_PARSED, () => {
                this.hideLoading();
                this.video.playbackRate = this.playbackRate;
                this.video.play().catch(() => {});
            });
            hls.on(HlsLib.Events.ERROR, (_, data) => {
                if (!data || !data.fatal) return;
                if (data.type === HlsLib.ErrorTypes.NETWORK_ERROR) {
                    hls.startLoad();
                } else if (data.type === HlsLib.ErrorTypes.MEDIA_ERROR) {
                    hls.recoverMediaError();
                } else {
                    // 遇到不可恢复错误时，自动无缝降级到备用 iframe 播放器
                    this.callbacks.onHlsFallback?.();
                    this.playIframe(M3U8_FALLBACK_PLAYER + encodeURIComponent(m3u8Url), "已自动切至备用播放器加载...");
                }
            });
        } else if (this.video.canPlayType("application/vnd.apple.mpegurl")) {
            // Safari 原生 HLS
            this.video.src = m3u8Url;
            this.video.play().catch(() => {});
        } else {
            this.callbacks.onHlsFallback?.();
            this.playIframe(M3U8_FALLBACK_PLAYER + encodeURIComponent(m3u8Url), "正在使用兼容播放器加载...");
        }
    }

    playIframe(targetUrl, label = "正在加载解析画面...") {
        this.stop();
        this.engine = "iframe";
        this.currentMediaUrl = targetUrl;
        this.progressKey = "";

        this.video.style.display = "none";
        this.iframe.style.display = "block";
        this.showLoading(label);

        this.iframe.src = "about:blank";
        this.rafId = requestAnimationFrame(() => {
            this.rafId = null;
            this.iframe.src = targetUrl;
        });
    }

    switchHlsToIframeFallback() {
        if (!this.currentMediaUrl) return;
        const raw = this.currentMediaUrl;
        if (this.engine === "hls") {
            this.playIframe(M3U8_FALLBACK_PLAYER + encodeURIComponent(raw), "正在切换至备用播放器...");
        }
    }

    handleShortcut(e) {
        if (this.engine !== "hls") return false;
        const tag = (e.target && e.target.tagName || "").toLowerCase();
        if (tag === "input" || tag === "textarea" || tag === "select") return false;

        switch (e.key) {
            case " ":
                e.preventDefault();
                if (this.video.paused) this.video.play().catch(() => {});
                else this.video.pause();
                return true;
            case "ArrowRight":
                e.preventDefault();
                this.video.currentTime = Math.min(this.video.duration || Infinity, this.video.currentTime + 10);
                return true;
            case "ArrowLeft":
                e.preventDefault();
                this.video.currentTime = Math.max(0, this.video.currentTime - 10);
                return true;
            case "ArrowUp":
                e.preventDefault();
                this.video.volume = Math.min(1, +(this.video.volume + 0.1).toFixed(2));
                return true;
            case "ArrowDown":
                e.preventDefault();
                this.video.volume = Math.max(0, +(this.video.volume - 0.1).toFixed(2));
                return true;
            case "f":
            case "F":
                e.preventDefault();
                if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                else this.video.requestFullscreen?.().catch(() => {});
                return true;
            default:
                return false;
        }
    }
}
