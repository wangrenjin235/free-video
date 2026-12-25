const isFileProtocol = window.location.protocol === "file:";

async function requestJson(path) {
    if (isFileProtocol) {
        throw new Error("EDGE_UNAVAILABLE");
    }
    const resp = await fetch(path, { headers: { Accept: "application/json" } });
    const ct = resp.headers.get("content-type") || "";
    if (!ct.includes("application/json")) {
        throw new Error("EDGE_UNAVAILABLE");
    }
    const data = await resp.json();
    if (!resp.ok || (data && data.code && data.code !== 0)) {
        throw new Error((data && data.message) || `请求失败 (${resp.status})`);
    }
    return data;
}

export function fetchFeed(typeId = "", page = 1) {
    const params = new URLSearchParams({ pg: String(page) });
    if (typeId) params.set("t", String(typeId));
    return requestJson(`/api/feed?${params.toString()}`);
}

export function searchVod(keyword) {
    const params = new URLSearchParams({ wd: keyword });
    return requestJson(`/api/search?${params.toString()}`);
}

export function fetchVodDetail(id) {
    const params = new URLSearchParams({ id: String(id) });
    return requestJson(`/api/detail?${params.toString()}`);
}

export function resolveExternalUrl(url) {
    const params = new URLSearchParams({ url });
    return requestJson(`/api/resolve?${params.toString()}`);
}
