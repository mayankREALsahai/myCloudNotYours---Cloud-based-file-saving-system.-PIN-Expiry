// Server-only. Fetches a page's title and image (Open Graph tags) for link previews.

const UA = "Mozilla/5.0 (compatible; myCloudnotyours/1.0; +link-preview)";

export function firstUrl(text: string | null | undefined): string | null {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) return null;
  return match[0].replace(/[).,;!?]+$/, "");
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h === "::1" ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  );
}

function meta(html: string, prop: string): string | null {
  const a = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, "i");
  const b = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, "i");
  const value = (html.match(a) ?? html.match(b))?.[1]?.trim();
  return value || null;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export async function fetchLinkPreview(
  raw: string,
): Promise<{ title: string | null; image: string | null } | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol) || isPrivateHost(url.hostname)) return null;

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: { "user-agent": UA, accept: "text/html" },
      redirect: "follow",
    });
    if (!(res.headers.get("content-type") ?? "").includes("text/html")) {
      return { title: null, image: null };
    }

    const html = (await res.text()).slice(0, 300_000);
    const rawTitle =
      meta(html, "og:title") ??
      meta(html, "twitter:title") ??
      html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ??
      null;

    const rawImage = meta(html, "og:image") ?? meta(html, "twitter:image");
    let image: string | null = null;
    if (rawImage) {
      try {
        image = new URL(rawImage, url).toString();
      } catch {
        image = null;
      }
    }

    return { title: rawTitle ? decodeEntities(rawTitle) : null, image };
  } catch {
    return null;
  }
}
