export const CHANNELS = [
    { id: "", name: "全部热映" },
    { id: "62", name: "4K电影" },
    { id: "71", name: "Netflix电影" },
    { id: "13", name: "国产剧" },
    { id: "14", name: "欧美剧" },
    { id: "15", name: "韩剧" },
    { id: "16", name: "日剧" },
    { id: "17", name: "港剧" },
    { id: "29", name: "国产动漫" },
    { id: "30", name: "日韩动漫" },
    { id: "25", name: "大陆综艺" },
    { id: "9", name: "科幻片" },
    { id: "6", name: "动作片" },
    { id: "7", name: "喜剧片" },
    { id: "20", name: "纪录片" }
];

export const HOT_KEYWORDS = ["流浪地球", "庆余年", "三体", "凡人修仙传", "周游记", "甄嬛传", "漫长的季节"];

export const PARSE_SOURCES = [
    { name: "臻享线路", url: "https://aibox.eu.org/?url=", tag: "推荐" },
    { name: "LX线路", url: "https://jx.lxyy.club/index.php?url=" },
    { name: "七哥线路", url: "https://jx.202617.xyz/tv.php?url=" },
    { name: "TXNQ线路", url: "https://bfq.txnp.cn/player?url=" },
    { name: "789线路", url: "https://jiexi.789jiexi.com/?url=" },
    { name: "冰豆线路", url: "https://bd.jx.cn/?url=" },
    { name: "麒麟线路", url: "https://free.maccms.xyz/?url=" }
];

export const M3U8_FALLBACK_PLAYER = "https://wsyzy.vip/m3u8/?url=";

export const PLATFORMS = [
    { id: "iqiyi", name: "爱奇艺", short: "爱", color: "#00be06", host: "iqiyi.com", home: "https://www.iqiyi.com/", desc: "电影 / 独播剧" },
    { id: "qq", name: "腾讯视频", short: "腾", color: "#ff6a00", host: "qq.com", home: "https://v.qq.com/", desc: "国剧 / 热门动漫" },
    { id: "youku", name: "优酷", short: "优", color: "#0ea5e9", host: "youku.com", home: "https://www.youku.com/", desc: "独播剧 / 综艺" },
    { id: "bilibili", name: "哔哩哔哩", short: "B", color: "#fb7299", host: "bilibili.com", home: "https://www.bilibili.com/anime/", desc: "番剧 / 纪录片" },
    { id: "mgtv", name: "芒果TV", short: "芒", color: "#ff5722", host: "mgtv.com", home: "https://www.mgtv.com/", desc: "王牌综艺 / 剧集" },
    { id: "sohu", name: "搜狐视频", short: "搜", color: "#e60012", host: "sohu.com", home: "https://tv.sohu.com/", desc: "美剧 / 经典剧" },
    { id: "acfun", name: "AcFun", short: "A", color: "#fd4c5d", host: "acfun.cn", home: "https://www.acfun.cn/", desc: "二次元 / 番剧" },
    { id: "1905", name: "1905电影", short: "影", color: "#2563eb", host: "1905.com", home: "https://www.1905.com/", desc: "院线高清电影" }
];

const TRACKING_PARAMS = new Set([
    "ptag", "share_from", "from", "spm", "spm_id_from", "vd_source",
    "isappinstalled", "scene", "rfr", "vfrm", "vfrmblk", "vfrmrst",
    "s_from", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
    "share_medium", "share_plat", "share_source", "share_tag", "bbid", "ts"
]);

export const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

export function isM3u8Url(url) {
    return /\.m3u8(?:[?#]|$)/i.test(String(url || ""));
}

export function cleanVideoUrl(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
        if (!isM3u8Url(parsed.href)) {
            for (const key of [...parsed.searchParams.keys()]) {
                if (TRACKING_PARAMS.has(key.toLowerCase())) {
                    parsed.searchParams.delete(key);
                }
            }
        }
        return parsed.href;
    } catch (_) {
        return null;
    }
}

function extractShareTitle(rawText, matchedUrl) {
    if (!rawText || !matchedUrl) return "";
    let text = rawText.replace(matchedUrl, " ");
    const bracketMatch = text.match(/[《【「]([^》】」]{2,36})[》】」]/);
    if (bracketMatch) {
        const candidate = bracketMatch[1].trim();
        if (!/爱奇艺|腾讯视频|优酷|哔哩哔哩|芒果TV|搜狐视频|打开|复制/.test(candidate)) {
            return candidate;
        }
    }
    text = text
        .replace(/[（(][^）)]*(?:来自|分享|打开|App|客户端)[^）)]*[）)]/gi, " ")
        .replace(/(?:复制(?:本段|这段|链接)?|打开|前往|点击(?:链接)?|我在)[^\s，。！!]*?(?:观看|查看|App|客户端)?/gi, " ")
        .replace(/[@#]\S+/g, " ")
        .replace(/[《》【】「」"'`·•|｜]/g, " ")
        .replace(/[，。！？、：:；;~～]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    if (text.length >= 2 && text.length <= 36) return text;
    return text.length > 36 ? text.slice(0, 36).trim() : "";
}

export function parseShareInput(rawText) {
    const text = (rawText || "").trim();
    if (!text) return { url: null, title: "" };
    const match = text.match(/https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/i);
    if (!match) return { url: null, title: "" };
    let candidate = match[0].replace(/[.,;:!?'"\])+]+$/g, "");
    while (candidate.endsWith(")") && !candidate.includes("(")) {
        candidate = candidate.slice(0, -1);
    }
    const url = cleanVideoUrl(candidate);
    if (!url) return { url: null, title: "" };
    return { url, title: extractShareTitle(text, match[0]) };
}

export function detectSiteInfo(url) {
    if (!url) return null;
    if (isM3u8Url(url)) return { name: "M3U8", color: "#0284c7" };
    try {
        const host = new URL(url).hostname.toLowerCase();
        const hit = PLATFORMS.find(p => host.includes(p.host));
        if (hit) return { name: hit.name, color: hit.color };
        if (host.includes("iq.com")) return { name: "爱奇艺国际", color: "#00be06" };
        if (host.includes("le.com")) return { name: "乐视", color: "#e4393c" };
        if (host.includes("pptv.com")) return { name: "PPTV", color: "#0099ff" };
        if (host.includes("b23.tv")) return { name: "B站短链", color: "#fb7299" };
        return { name: host.replace(/^www\./, "").split(".")[0], color: "#475569" };
    } catch (_) {
        return null;
    }
}

export function buildParseUrl(parser, videoUrl) {
    if (/[&#]/.test(videoUrl)) {
        return parser.url + encodeURIComponent(videoUrl);
    }
    return parser.url + videoUrl;
}

export function formatReadableUrl(url) {
    try {
        const u = new URL(url);
        const path = (u.pathname + u.search).replace(/^\/+/, "");
        return path ? `${u.hostname}/${path}` : u.hostname;
    } catch (_) {
        return url;
    }
}

export function formatTime(seconds) {
    const s = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = n => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}
