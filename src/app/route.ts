export interface ListFilters {
  industry: string;
  prefecture: string;
  okOnly: boolean;
}

export type Route =
  | { name: "search" }
  | { name: "list"; filters: ListFilters }
  | { name: "company"; code: string }
  | { name: "settings" };

export const HOME_HASH = "#/";
export const SETTINGS_HASH = "#/settings";

export function companyHash(code: string): string {
  return `#/company/${encodeURIComponent(code)}`;
}

/** 既定値（絞り込みなし・条件クリアのみ）は省略する */
export function listHash(f: ListFilters): string {
  const q = new URLSearchParams();
  if (f.industry) q.set("industry", f.industry);
  if (f.prefecture) q.set("prefecture", f.prefecture);
  if (!f.okOnly) q.set("ok", "0");
  const s = q.toString();
  return s ? `#/list?${s}` : "#/list";
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function parseHash(hash: string): Route {
  const body = hash.replace(/^#/, "");
  const [path = "", query = ""] = body.split("?", 2) as [string, string?];
  if (path === "/settings") return { name: "settings" };
  if (path === "/list") {
    const q = new URLSearchParams(query);
    return {
      name: "list",
      filters: { industry: q.get("industry") ?? "", prefecture: q.get("prefecture") ?? "", okOnly: q.get("ok") !== "0" },
    };
  }
  if (path.startsWith("/company/")) return { name: "company", code: safeDecode(path.slice("/company/".length)) };
  return { name: "search" };
}
