const GRAPH_BASE = "https://graph.facebook.com/v19.0";

export type IgTopMedia = {
  id: string;
  media_type?: string;
  media_product_type?: string;
  caption?: string;
  permalink?: string;
  media_url?: string;
  thumbnail_url?: string;
  like_count?: number;
  comments_count?: number;
  timestamp?: string;
};

export type RankedIgMedia = {
  rank: number;
  id: string;
  mediaType: string | null;
  mediaProductType: string | null;
  caption: string | null;
  permalink: string | null;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  likeCount: number | null;
  commentsCount: number | null;
  timestamp: string | null;
  score: number;
};

function buildGraphUrl(path: string, params: Record<string, string>) {
  const qs = new URLSearchParams(params);
  return `${GRAPH_BASE}${path}?${qs.toString()}`;
}

async function fetchGraphJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const data = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) {
    const message = data?.error?.message ?? `Graph API 요청 실패: ${res.status}`;
    throw new Error(message);
  }
  return data as T;
}

export async function findHashtagId(params: {
  accessToken: string;
  igUserId: string;
  hashtagQuery: string;
}) {
  const { accessToken, igUserId, hashtagQuery } = params;
  const url = buildGraphUrl("/ig_hashtag_search", {
    user_id: igUserId,
    q: hashtagQuery,
    access_token: accessToken,
  });
  const data = await fetchGraphJson<{ data?: Array<{ id: string; name?: string }> }>(url);
  const first = data?.data?.[0];
  if (!first?.id) {
    throw new Error(`해시태그를 찾지 못했습니다: ${hashtagQuery}`);
  }
  return first.id;
}

export async function fetchTopMediaByHashtag(params: {
  accessToken: string;
  igUserId: string;
  hashtagId: string;
  limit: number;
}) {
  const { accessToken, igUserId, hashtagId, limit } = params;
  const fields = [
    "id",
    "media_type",
    "media_product_type",
    "caption",
    "permalink",
    "media_url",
    "thumbnail_url",
    "like_count",
    "comments_count",
    "timestamp",
  ].join(",");

  const url = buildGraphUrl(`/${hashtagId}/top_media`, {
    user_id: igUserId,
    fields,
    limit: String(limit),
    access_token: accessToken,
  });

  const data = await fetchGraphJson<{ data?: IgTopMedia[] }>(url);
  return Array.isArray(data.data) ? data.data : [];
}

function safeNumber(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function recencyWeight(timestamp?: string): number {
  if (!timestamp) return 0;
  const time = new Date(timestamp).getTime();
  if (!Number.isFinite(time)) return 0;
  const now = Date.now();
  const days = Math.max(0, (now - time) / (1000 * 60 * 60 * 24));
  return Math.exp(-days / 7);
}

export function rankIgTopMedia(items: IgTopMedia[]): RankedIgMedia[] {
  const onlyVideo = items.filter((it) => {
    const product = String(it.media_product_type ?? "").toUpperCase();
    const mediaType = String(it.media_type ?? "").toUpperCase();
    return product === "REELS" || mediaType === "VIDEO";
  });

  const target = onlyVideo.length > 0 ? onlyVideo : items;

  const scored = target.map((it) => {
    const likes = safeNumber(it.like_count);
    const comments = safeNumber(it.comments_count);
    const score = Math.log1p(likes) * 0.65 + Math.log1p(comments) * 0.2 + recencyWeight(it.timestamp) * 0.15;
    return { it, score };
  });

  scored.sort((a, b) => b.score - a.score);

  return scored.map((row, idx) => ({
    rank: idx + 1,
    id: row.it.id,
    mediaType: row.it.media_type ?? null,
    mediaProductType: row.it.media_product_type ?? null,
    caption: row.it.caption ?? null,
    permalink: row.it.permalink ?? null,
    mediaUrl: row.it.media_url ?? null,
    thumbnailUrl: row.it.thumbnail_url ?? null,
    likeCount: row.it.like_count ?? null,
    commentsCount: row.it.comments_count ?? null,
    timestamp: row.it.timestamp ?? null,
    score: Number(row.score.toFixed(4)),
  }));
}
