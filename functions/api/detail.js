import { fetchVodApi, isAllowedItem, jsonResponse, normalizeDetail } from "./_shared.js";

export async function onRequestOptions() {
    return jsonResponse({ ok: true }, 200);
}

export async function onRequestGet({ request }) {
    try {
        const { searchParams } = new URL(request.url);
        const id = (searchParams.get("id") || "").trim();
        if (!/^\d+$/.test(id)) {
            return jsonResponse({ code: 400, message: "无效的影片 ID" }, 400);
        }

        const data = await fetchVodApi(`ac=detail&ids=${id}`, 9000);
        const raw = data.list && data.list[0];
        if (!raw || !isAllowedItem(raw)) {
            return jsonResponse({ code: 404, message: "未找到该影片资源" }, 404);
        }

        return jsonResponse({ code: 0, data: normalizeDetail(raw) }, 200, 300);
    } catch (err) {
        return jsonResponse({ code: 502, message: "获取影片详情失败", detail: err.message }, 502);
    }
}
