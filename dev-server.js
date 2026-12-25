/**
 * 零依赖本地开发预览服务器（兼容 Node.js 14+）
 * 用于在本地同时提供静态资源 + 模拟 Cloudflare Pages Functions (/api/*)
 * 启动方式：node dev-server.js
 */
const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = Number(process.env.PORT) || 8788;
const ROOT = __dirname;

const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".ico": "image/x-icon"
};

const API_HOSTS = [
    "https://api.wsyzy.net/api.php/provide/vod/",
    "https://wsyzy.cc/api.php/provide/vod/"
];
const SUGGEST_URL = "https://wsyzy.cc/index.php/ajax/suggest";
const BLOCKED_TYPE_IDS = new Set([55, 56, 57, 58, 59, 60, 61, 73]);
const BLOCKED_TYPE_RE = /伦理|三级|两性|写真|热舞|擦边/;
const SITE_NAMES = "爱奇艺|腾讯视频|腾讯|优酷|芒果TV|芒果|哔哩哔哩|bilibili|B站|搜狐视频|搜狐|乐视视频|乐视|PPTV聚力|PPTV|1905电影网|1905|土豆网|土豆|AcFun";
const SITE_RE = new RegExp(`(?:^|[\\s\\-_：:|｜，,。·]+)(?:${SITE_NAMES})(?=$|[\\s\\-_：:|｜，,。·]+)`, "gi");

function httpGetText(targetUrl, timeoutMs = 8000, maxRedirects = 5) {
    return new Promise((resolve, reject) => {
        const parsed = new URL(targetUrl);
        const mod = parsed.protocol === "https:" ? https : http;
        const req = mod.get(
            {
                hostname: parsed.hostname,
                port: parsed.port || undefined,
                path: parsed.pathname + parsed.search,
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
                    "Accept": "*/*"
                }
            },
            res => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && maxRedirects > 0) {
                    const nextUrl = new URL(res.headers.location, targetUrl).href;
                    res.resume();
                    httpGetText(nextUrl, timeoutMs, maxRedirects - 1).then(resolve, reject);
                    return;
                }
                const chunks = [];
                let total = 0;
                res.on("data", chunk => {
                    total += chunk.length;
                    if (total <= 1024 * 1024) chunks.push(chunk);
                });
                res.on("end", () => {
                    resolve({
                        status: res.statusCode || 0,
                        url: targetUrl,
                        headers: res.headers,
                        body: Buffer.concat(chunks).toString("utf8")
                    });
                });
            }
        );
        req.setTimeout(timeoutMs, () => {
            req.destroy(new Error("timeout"));
        });
        req.on("error", reject);
    });
}

async function fetchVodApi(qs) {
    let lastErr;
    for (const base of API_HOSTS) {
        try {
            const res = await httpGetText(`${base}?${qs}`, 9000);
            if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
            const json = JSON.parse(res.body);
            if (json && Array.isArray(json.list)) return json;
        } catch (err) {
            lastErr = err;
        }
    }
    throw lastErr || new Error("Upstream failed");
}

function isAllowedItem(item) {
    if (!item) return false;
    if (BLOCKED_TYPE_IDS.has(Number(item.type_id))) return false;
    if (BLOCKED_TYPE_RE.test(String(item.type_name || ""))) return false;
    return true;
}

function stripHtml(str) {
    return String(str || "").replace(/<[^>]+>/g, "").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}

function normalizeCard(item) {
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

function parsePlaySources(from, url) {
    if (!url) return [];
    const froms = String(from || "").split("$$$");
    return String(url).split("$$$").map((group, idx) => {
        const episodes = group.split("#").map((s, i) => {
            const sep = s.indexOf("$");
            return sep > 0
                ? { name: s.slice(0, sep).trim() || `第${i + 1}集`, url: s.slice(sep + 1).trim() }
                : { name: `第${i + 1}集`, url: s.trim() };
        }).filter(ep => /^https?:\/\//i.test(ep.url));
        const raw = (froms[idx] || "").trim();
        return { name: raw === "wsym3u8" ? "高速直连" : (raw || `线路 ${idx + 1}`), episodes };
    }).filter(s => s.episodes.length > 0);
}

function sendJson(res, status, data) {
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*"
    });
    res.end(JSON.stringify(data));
}

async function handleApi(reqUrl, res) {
    const { pathname, searchParams } = reqUrl;
    try {
        if (pathname === "/api/feed") {
            const t = (searchParams.get("t") || "").trim();
            const pg = Math.max(1, Number.parseInt(searchParams.get("pg") || "1", 10) || 1);
            const qs = new URLSearchParams({ ac: "detail", pg: String(pg) });
            if (/^\d+$/.test(t)) qs.set("t", t);
            const data = await fetchVodApi(qs.toString());
            const list = (data.list || []).filter(isAllowedItem).map(normalizeCard);
            return sendJson(res, 200, { code: 0, page: Number(data.page || pg), pagecount: Number(data.pagecount || 1), list });
        }

        if (pathname === "/api/search") {
            const wd = (searchParams.get("wd") || "").trim();
            if (!wd) return sendJson(res, 400, { code: 400, message: "请输入关键词", list: [] });
            const sugRes = await httpGetText(`${SUGGEST_URL}?mid=1&wd=${encodeURIComponent(wd)}`, 7000);
            const sugJson = JSON.parse(sugRes.body || "{}");
            const cands = (sugJson.list || []).filter(x => x && x.id && x.name).slice(0, 20);
            if (!cands.length) return sendJson(res, 200, { code: 0, list: [] });

            const detailMap = new Map();
            try {
                const det = await fetchVodApi(`ac=detail&ids=${cands.map(c => c.id).join(",")}`);
                (det.list || []).forEach(d => detailMap.set(Number(d.vod_id), d));
            } catch (_) {}

            const list = [];
            for (const c of cands) {
                const d = detailMap.get(Number(c.id));
                if (d) {
                    if (!isAllowedItem(d)) continue;
                    list.push(normalizeCard(d));
                } else {
                    list.push(normalizeCard(c));
                }
            }
            return sendJson(res, 200, { code: 0, list });
        }

        if (pathname === "/api/detail") {
            const id = (searchParams.get("id") || "").trim();
            if (!/^\d+$/.test(id)) return sendJson(res, 400, { code: 400, message: "无效 ID" });
            const data = await fetchVodApi(`ac=detail&ids=${id}`);
            const raw = data.list && data.list[0];
            if (!raw || !isAllowedItem(raw)) return sendJson(res, 404, { code: 404, message: "未找到影片" });
            return sendJson(res, 200, {
                code: 0,
                data: {
                    ...normalizeCard(raw),
                    blurb: stripHtml(raw.vod_content || raw.vod_blurb || ""),
                    sources: parsePlaySources(raw.vod_play_from, raw.vod_play_url)
                }
            });
        }

        if (pathname === "/api/resolve") {
            const target = (searchParams.get("url") || "").trim();
            const resp = await httpGetText(target, 6500);
            const html = resp.body.slice(0, 80000);
            const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
            const tt = html.match(/<title[^>]*>([^<]+)<\/title>/i);
            const rawTitle = (og && og[1]) || (tt && tt[1]) || "";
            const title = rawTitle.replace(/[《》【】「」]/g, "").replace(SITE_RE, " ").split(/[-_|｜\s]+/).find(p => p.length >= 2) || "";
            return sendJson(res, 200, {
                code: 0,
                data: { originalUrl: target, resolvedUrl: resp.url, rawTitle, title, episode: 0 }
            });
        }

        sendJson(res, 404, { code: 404, message: "API not found" });
    } catch (err) {
        sendJson(res, 502, { code: 502, message: err.message || "Upstream error" });
    }
}

const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, `http://localhost:${PORT}`);
    if (reqUrl.pathname.startsWith("/api/")) {
        handleApi(reqUrl, res);
        return;
    }

    let relPath = reqUrl.pathname === "/" ? "/index.html" : reqUrl.pathname;
    const filePath = path.normalize(path.join(ROOT, relPath));
    if (!filePath.startsWith(ROOT)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
    }

    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            res.end("Not Found");
            return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
        res.end(content);
    });
});

server.listen(PORT, () => {
    console.log(`星影院本地开发服务已启动：http://localhost:${PORT}`);
});
