/** 링크 모음 아이콘 (F-50): 주소를 보고 종류를 고른다. 그 밖의 사이트는 첫 글자 동그라미 */

export type LinkKind = "github" | "drive" | "notion" | "link";

export function linkKind(url: string): LinkKind {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "link";
  }
  const is = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (is("github.com")) return "github";
  if (is("drive.google.com") || is("docs.google.com")) return "drive";
  if (is("notion.so") || is("notion.site")) return "notion";
  return "link";
}

export const LINK_KIND_LABEL: Record<LinkKind, string> = {
  github: "GitHub",
  drive: "구글 드라이브",
  notion: "Notion",
  link: "링크",
};

/** 링크 이름. 없으면 주소에서 http(s):// 를 뗀 것 */
export const linkTitle = (name: string, url: string) => name.trim() || url.replace(/^https?:\/\//i, "");

/** 주소가 http:// 또는 https:// 로 시작하는지 (Rust notes_links::normalize_url 과 같은 규칙) */
export function isValidLinkUrl(url: string): boolean {
  const u = url.trim();
  const rest = u.replace(/^https?:\/\//i, "");
  return rest !== u && rest.length > 0 && !rest.startsWith("/") && !/\s/.test(u);
}

/** 주소의 사이트 이름: "www.youtube.com" → "youtube.com" */
export function siteName(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^(www|m)\./, "");
  } catch {
    return url;
  }
}

/** 그 밖의 사이트: 사이트 이름의 첫 글자를, 사이트마다 정해진 색 동그라미에 쓴다 (예: youtube.com → 빨간 Y) */
const BADGE_COLORS = ["#e05a5a", "#e08a3c", "#c9a227", "#4f9d4a", "#2f9e8f", "#3a7bd5", "#6a5acd", "#b4549a", "#d9534f"];

function SiteBadge({ url, className }: { url: string; className: string }) {
  const site = siteName(url);
  let hash = 0;
  for (const ch of site) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const letter = (site.match(/[a-z0-9가-힣]/i)?.[0] ?? "?").toUpperCase();
  return (
    <svg viewBox="0 0 16 16" className={className} role="img" aria-label={site}>
      <circle cx="8" cy="8" r="8" fill={BADGE_COLORS[hash % BADGE_COLORS.length]} />
      <text x="8" y="11.6" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#fff" fontFamily="system-ui, sans-serif">
        {letter}
      </text>
    </svg>
  );
}

export function LinkIcon({ url, className = "h-4 w-4" }: { url: string; className?: string }) {
  const kind = linkKind(url);
  const label = LINK_KIND_LABEL[kind];
  switch (kind) {
    case "github":
      return (
        <svg viewBox="0 0 16 16" className={className} role="img" aria-label={label}>
          <circle cx="8" cy="8" r="8" fill="#24292f" />
          <path
            d="M5.6 5.2v5.6M5.6 10.8a1.1 1.1 0 1 0 0 .01M10.4 5.2a1.1 1.1 0 1 0 0 .01M10.4 6.3c0 2-4.8 1.4-4.8 3.6"
            fill="none"
            stroke="#fff"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case "drive":
      return (
        <svg viewBox="0 0 16 16" className={className} role="img" aria-label={label}>
          <path d="M5.5 2h5l4.5 8h-5z" fill="#fbbc04" />
          <path d="M5.5 2 1 10l2.5 4.2L8 6.2z" fill="#34a853" />
          <path d="M3.5 14.2h9L15 10H6z" fill="#4285f4" />
        </svg>
      );
    case "notion":
      return (
        <svg viewBox="0 0 16 16" className={className} role="img" aria-label={label}>
          <rect x="1.5" y="1.5" width="13" height="13" rx="2.5" fill="#fff" stroke="#222" strokeWidth="1.3" />
          <path d="M5.5 11.2V4.8l5 6.4V4.8" fill="none" stroke="#222" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      );
    default:
      return <SiteBadge url={url} className={className} />;
  }
}
