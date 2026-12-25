import { fetchVodApi, isAllowedItem, jsonResponse, normalizeCard } from "./_shared.js";

export async function onRequestOptions() {
    return jsonResponse({ ok: true }, 200);
}

export async function onRequestGet({ request }) {
    try {
        const { searchParams } = new URL(request.url);
        const typeId = (searchParams.get("t") || "").trim();
        const page = Math.max(1, Math.min(50, Number.parseInt(searchParams.get("pg") || "1", 10) || 1));

        const params = new URLSearchParams({ ac: "detail", pg: String(page) });
        if (/^\d+$/.test(typeId)) {
            params.set("t", typeId);
        }

        const data = await fetchVodApi(params.toString(), 9000);
        const list = (data.list || []).filter(isAllowedItem).map(normalizeCard);

        return jsonResponse({
            code: 0,
            page: Number(data.page || page),
            pagecount: Number(data.pagecount || 1),
            total: Number(data.total || list.length),
            list
        }, 200, 300);
    } catch (err) {
        return jsonResponse({ code: 502, message: "影视列表暂时加载失败，请稍后重试", detail: err.message }, 502);
    }
}
