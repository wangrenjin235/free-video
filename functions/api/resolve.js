import { fetchWithTimeout, jsonResponse } from "./_shared.js";

export async function onRequestOptions() {
    return jsonResponse({ ok: true }, 200);
}

const SITE_NAMES = "爱奇艺|腾讯视频|腾讯|优酷|芒果TV|芒果|哔哩哔哩|bilibili|B站|搜狐视频|搜狐|乐视视频|乐视|PPTV聚力|PPTV|1905电影网|1905|土豆网|土豆|AcFun";
const SITE_RE = new RegExp(`(?:^|[\\s\\-_：:|｜，,。·]+)(?:${SITE_NAMES})(?=$|[\\s\\-_：:|｜，,。·]+)`, "gi");
const LEAD_RE = new RegExp(`^(?:${SITE_NAMES})+`, "i");
const TAIL_RE = new RegExp(`(?:[\\s\\-_：:|｜]+|^)(?:${SITE_NAMES})$`, "i");

function isPrivateHost(hostname) {
    const h = hostname.toLowerCase();
    return (
        h === "localhost" ||
        h.endsWith(".local") ||
        h.endsWith(".internal") ||
        /^127\./.test(h) ||
        /^10\./.test(h) ||
        /^192\.168\./.test(h) ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
        /^169\.254\./.test(h) ||
        /^\[?::1\]?$/.test(h)
    );
}

function cleanTitle(raw) {
    let t = String(raw || "")
        .replace(/&amp;/gi, "&")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/[《》【】「」]/g, "")
        .replace(SITE_RE, " ")
        .replace(LEAD_RE, "")
        .replace(TAIL_RE, "")
        .replace(/在线观看|高清正版|免费观看|完整版|正片|预告|全集|高清|蓝光/g, "")
        .trim();

    const parts = t
        .split(/[-_|｜\s]+/)
        .map(s => s.replace(/第\d+[集期话季部]/, "").trim())
        .filter(Boolean);

    return parts.find(p => p.length >= 2) || parts[0] || "";
}

function extractEpisodeNum(url, title) {
    const m1 = url.match(/[?&](?:ep|episode|p|e|cur)=(\d{1,5})(?!\d)/i)
        || url.match(/\/p(\d{1,5})\.html/i)
        || url.match(/\/ep(\d{1,5})(?!\d)/i);
    if (m1) return Number.parseInt(m1[1], 10);
    const m2 = `${title} ${url}`.match(/第?\s*(\d{1,5})\s*[集期话]/);
    return m2 ? Number.parseInt(m2[1], 10) : 0;
}

export async function onRequestGet({ request }) {
    try {
        const { searchParams } = new URL(request.url);
        const target = (searchParams.get("url") || "").trim();
        if (!target) {
            return jsonResponse({ code: 400, message: "缺少 url 参数" }, 400);
        }

        let parsed;
        try {
            parsed = new URL(target);
        } catch (_) {
            return jsonResponse({ code: 400, message: "无效的链接格式" }, 400);
        }

        if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || isPrivateHost(parsed.hostname)) {
            return jsonResponse({ code: 400, message: "不支持的目标地址" }, 400);
        }

        const resp = await fetchWithTimeout(parsed.href, {
            redirect: "follow",
            headers: {
                "Accept": "text/html,application/xhtml+xml,*/*;q=0.8",
                "Accept-Language": "zh-CN,zh;q=0.9"
            }
        }, 6500);

        const resolvedUrl = resp.url || parsed.href;
        const contentType = resp.headers.get("content-type") || "";
        let rawTitle = "";

        if (contentType.includes("text/html")) {
            const html = (await resp.text()).slice(0, 80000);
            const ogMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
                || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
            const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
            rawTitle = (ogMatch && ogMatch[1]) || (titleMatch && titleMatch[1]) || "";
        }

        const title = cleanTitle(rawTitle);
        const episode = extractEpisodeNum(resolvedUrl, rawTitle);

        return jsonResponse({
            code: 0,
            data: {
                originalUrl: parsed.href,
                resolvedUrl,
                rawTitle: rawTitle.trim(),
                title,
                episode
            }
        }, 200, 600);
    } catch (err) {
        return jsonResponse({ code: 502, message: "链接信息解析超时", detail: err.message }, 502);
    }
}
