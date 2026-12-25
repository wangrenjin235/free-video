// Cloudflare Pages Functions 共享工具（不作为路由暴露）
const API_HOSTS = [
    "https://api.wsyzy.net/api.php/provide/vod/",
    "https://wsyzy.cc/api.php/provide/vod/"
];

const SUGGEST_URL = "https://wsyzy.cc/index.php/ajax/suggest";

// 过滤不适合通用观影场景的分类
const BLOCKED_TYPE_IDS = new Set([55, 56, 57, 58, 59, 60, 61, 73]);
const BLOCKED_TYPE_RE = /伦理|三级|两性|写真|热舞|擦边/;

const DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*"
};

export function jsonResponse(data, status = 200, cacheSeconds = 0) {
    const headers = {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
    };
    if (cacheSeconds > 0 && status === 200) {
        headers["Cache-Control"] = `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`;
    } else {
        headers["Cache-Control"] = "no-store";
    }
    return new Response(JSON.stringify(data), { status, headers });
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, {
            ...options,
            signal: controller.signal,
            headers: { ...DEFAULT_HEADERS, ...(options.headers || {}) }
        });
    } finally {
        clearTimeout(timer);
    }
}

export async function fetchVodApi(queryString, timeoutMs = 8000) {
    let lastError = null;
    for (const base of API_HOSTS) {
        try {
            const resp = await fetchWithTimeout(`${base}?${queryString}`, {}, timeoutMs);
            if (!resp.ok) {
                lastError = new Error(`HTTP ${resp.status}`);
                continue;
            }
            const text = await resp.text();
            const json = JSON.parse(text);
            if (json && Array.isArray(json.list)) {
                return json;
            }
            lastError = new Error("Invalid upstream payload");
        } catch (err) {
            lastError = err;
        }
    }
    throw lastError || new Error("Upstream API unavailable");
}

export async function fetchSuggestList(keyword, timeoutMs = 7000) {
    const url = `${SUGGEST_URL}?mid=1&wd=${encodeURIComponent(keyword)}`;
    const resp = await fetchWithTimeout(url, {}, timeoutMs);
    if (!resp.ok) throw new Error(`Suggest HTTP ${resp.status}`);
    const json = await resp.json();
    return Array.isArray(json.list) ? json.list.filter(item => item && item.id && item.name) : [];
}

export function isAllowedItem(item) {
    if (!item) return false;
    const typeId = Number(item.type_id);
    if (BLOCKED_TYPE_IDS.has(typeId)) return false;
    const typeName = String(item.type_name || "");
    if (BLOCKED_TYPE_RE.test(typeName)) return false;
    return true;
}

export function parsePlaySources(vodPlayFrom, vodPlayUrl) {
    if (!vodPlayUrl) return [];
    const fromList = String(vodPlayFrom || "默认线路").split("$$$");
    const urlGroups = String(vodPlayUrl).split("$$$");
    const sources = [];

    urlGroups.forEach((group, idx) => {
        const episodes = group
            .split("#")
            .map((entry, epIdx) => {
                const sep = entry.indexOf("$");
                if (sep > 0) {
                    return {
                        name: entry.slice(0, sep).trim() || `第${epIdx + 1}集`,
                        url: entry.slice(sep + 1).trim()
                    };
                }
                return { name: `第${epIdx + 1}集`, url: entry.trim() };
            })
            .filter(ep => /^https?:\/\//i.test(ep.url));

        if (episodes.length > 0) {
            const rawFrom = (fromList[idx] || "").trim();
            const label = rawFrom === "wsym3u8" ? "高速直连" : (rawFrom || `线路 ${idx + 1}`);
            sources.push({ name: label, episodes });
        }
    });

    return sources;
}

export function stripHtml(str) {
    return String(str || "")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, " ")
        .trim();
}

export function normalizeCard(item) {
    return {
        id: Number(item.vod_id || item.id),
        name: String(item.vod_name || item.name || "").trim(),
        pic: String(item.vod_pic || item.pic || "").trim(),
        type: String(item.type_name || "").trim(),
        typeId: Number(item.type_id || 0),
        year: String(item.vod_year || "").trim(),
        area: String(item.vod_area || "").trim(),
        remarks: String(item.vod_remarks || "").trim(),
        score: String(item.vod_score || "").trim(),
        time: String(item.vod_time || "").split(" ")[0] || ""
    };
}

export function normalizeDetail(item) {
    return {
        ...normalizeCard(item),
        sub: String(item.vod_sub || "").trim(),
        actor: String(item.vod_actor || "").trim(),
        director: String(item.vod_director || "").trim(),
        blurb: stripHtml(item.vod_content || item.vod_blurb || ""),
        sources: parsePlaySources(item.vod_play_from, item.vod_play_url)
    };
}
