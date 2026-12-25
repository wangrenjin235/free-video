const KEYS = {
    history: "star_cinema_history_v2",
    favorites: "star_cinema_favorites_v2",
    prefs: "star_cinema_prefs_v2",
    epProgress: "star_cinema_progress_v2"
};

function readJson(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return parsed ?? fallback;
    } catch (_) {
        return fallback;
    }
}

function writeJson(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
}

export function getPrefs() {
    const p = readJson(KEYS.prefs, {});
    return {
        parserIndex: Number.isInteger(p.parserIndex) ? p.parserIndex : 0,
        playbackRate: Number(p.playbackRate) || 1,
        autoNext: p.autoNext !== false
    };
}

export function updatePrefs(patch) {
    const next = { ...getPrefs(), ...patch };
    writeJson(KEYS.prefs, next);
    return next;
}

export function getHistory() {
    const list = readJson(KEYS.history, []);
    return Array.isArray(list) ? list : [];
}

export function upsertHistory(record) {
    const list = getHistory().filter(item => item.key !== record.key);
    const now = new Date();
    const time = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    list.unshift({ ...record, time, updatedAt: Date.now() });
    writeJson(KEYS.history, list.slice(0, 20));
    return list;
}

export function removeHistory(key) {
    const next = getHistory().filter(item => item.key !== key);
    writeJson(KEYS.history, next);
    return next;
}

export function clearHistory() {
    writeJson(KEYS.history, []);
}

export function getFavorites() {
    const list = readJson(KEYS.favorites, []);
    return Array.isArray(list) ? list : [];
}

export function isFavorite(vodId) {
    return getFavorites().some(item => Number(item.id) === Number(vodId));
}

export function toggleFavorite(vod) {
    const list = getFavorites();
    const exists = list.some(item => Number(item.id) === Number(vod.id));
    let next;
    if (exists) {
        next = list.filter(item => Number(item.id) !== Number(vod.id));
    } else {
        next = [{
            id: Number(vod.id),
            name: vod.name,
            pic: vod.pic || "",
            type: vod.type || "",
            year: vod.year || "",
            remarks: vod.remarks || "",
            score: vod.score || ""
        }, ...list].slice(0, 50);
    }
    writeJson(KEYS.favorites, next);
    return !exists;
}

export function getProgress(progressKey) {
    const map = readJson(KEYS.epProgress, {});
    return map[progressKey] || null;
}

export function saveProgress(progressKey, currentTime, duration) {
    if (!progressKey || !Number.isFinite(currentTime) || currentTime < 3) return;
    const map = readJson(KEYS.epProgress, {});
    map[progressKey] = {
        time: Math.floor(currentTime),
        duration: Number.isFinite(duration) ? Math.floor(duration) : 0,
        updatedAt: Date.now()
    };
    // 最多保留最近 80 条进度记录，防止 localStorage 膨胀
    const entries = Object.entries(map).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
    writeJson(KEYS.epProgress, Object.fromEntries(entries.slice(0, 80)));
}
