import { fetchSuggestList, fetchVodApi, isAllowedItem, jsonResponse, normalizeCard } from "./_shared.js";

export async function onRequestOptions() {
    return jsonResponse({ ok: true }, 200);
}

function scoreName(name, kw) {
    if (name === kw) return 4;
    if (name.startsWith(kw)) return 3;
    if (name.includes(kw)) return 2;
    if (kw.length >= 2 && kw.includes(name)) return 1;
    return 0;
}

export async function onRequestGet({ request }) {
    try {
        const { searchParams } = new URL(request.url);
        const wd = (searchParams.get("wd") || "").trim().slice(0, 60);
        if (!wd) {
            return jsonResponse({ code: 400, message: "请输入搜索关键词", list: [] }, 400);
        }

        let candidates = [];
        try {
            candidates = await fetchSuggestList(wd, 7000);
        } catch (_) {
            candidates = [];
        }

        // 联想接口偶发抖动时自动重试一次
        if (!candidates.length) {
            await new Promise(r => setTimeout(r, 350));
            try {
                candidates = await fetchSuggestList(wd, 7000);
            } catch (_) {
                candidates = [];
            }
        }

        if (!candidates.length) {
            return jsonResponse({ code: 0, list: [] }, 200, 60);
        }

        const ids = candidates.slice(0, 20).map(c => c.id).join(",");
        let detailMap = new Map();
        try {
            const detailData = await fetchVodApi(`ac=detail&ids=${ids}`, 9000);
            (detailData.list || []).forEach(item => {
                detailMap.set(Number(item.vod_id), item);
            });
        } catch (_) {
            // 详情拉取失败时降级使用联想列表基础数据
        }

        const merged = [];
        for (const c of candidates.slice(0, 20)) {
            const detail = detailMap.get(Number(c.id));
            if (detail) {
                if (!isAllowedItem(detail)) continue;
                merged.push(normalizeCard(detail));
            } else {
                merged.push(normalizeCard(c));
            }
        }

        // 按匹配度优先，其次按年份由新到旧排序
        merged.sort((a, b) => {
            const diff = scoreName(b.name, wd) - scoreName(a.name, wd);
            if (diff !== 0) return diff;
            return (Number.parseInt(b.year, 10) || 0) - (Number.parseInt(a.year, 10) || 0);
        });

        return jsonResponse({ code: 0, list: merged }, 200, 180);
    } catch (err) {
        return jsonResponse({ code: 502, message: "搜索服务暂时不可用", detail: err.message, list: [] }, 502);
    }
}
