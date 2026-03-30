import { ENV } from "../config/env";
import sharp from "sharp";
import decodeHeic from "heic-decode";
import {
  runApidojoInstagramHashtagScraper,
  runApidojoTiktokScraper,
  runBestTiktokScraper,
  runFacebookAdsLibraryScraper,
  runTiktokCreativeCenterTopAdsDashboard,
  runTiktokCreativeCenterTrendingVideos,
  type TiktokCreativeCenterTopAdsDashboardSortBy,
  type TiktokCreativeCenterTrendingVideosSortBy,
} from "../services/apify.service";
import { normalizeAndRank, normalizeInOrder } from "../services/rank.service";
import { validateAdLibraryUrl } from "../utils/validateUrl";
import { sanitizeUrl } from "../utils/sanitizeUrl";
import { pickTrendingTopN } from "../services/trending.service";
import { compositeThumbnailWithProduct } from "../services/imageComposite.service";
import { generateVideoPromptFromGemini } from "../services/videoPromptGemini.service";
import {
  clampVideoPromptToSorisoriLimit,
  GEMINI_VIDEO_PROMPT_RETURN_MAX_CHARS,
  SORISORI_VIDEO_PROMPT_MAX_CHARS,
} from "../utils/videoPromptClamp";

// 캐시 비활성화:
// - 기존에는 MemoryCache(인메모리)로 URL 단위 응답을 캐시했음
// - 지금은 항상 실시간으로 Apify를 호출하도록 캐시 로직을 주석 처리함
// import { MemoryCache } from "../services/cache.service";
// const cache = new MemoryCache<any>(ENV.CACHE_TTL_SECONDS);

export async function getTopAds(req: any, res: any) {
  const urlRaw = String(req.query.url || "").trim();

  if (!urlRaw || !validateAdLibraryUrl(urlRaw)) {
    return res.status(400).json({ error: "유효한 Ads Library URL을 ?url= 로 넣어주세요." });
  }

  const url = sanitizeUrl(urlRaw);

  if (!ENV.APIFY_TOKEN) {
    return res.status(500).json({ error: "서버에 APIFY_TOKEN이 설정되지 않았습니다." });
  }

  // 캐시 비활성화:
  // const cacheKey = `${url}`;
  // const cached = cache.get(cacheKey);
  // if (cached) return res.json({ count: cached.items.length, items: cached.items, cached: true });

  try {
    const TOP_N = 30;
    const TRENDING_N = 5;

    const rawItems = await runFacebookAdsLibraryScraper({
      apifyToken: ENV.APIFY_TOKEN,
      adLibraryUrl: url,
      limit: 10,
      scrapeAdDetails: false,
    });

    const trendingRaw = pickTrendingTopN(rawItems, TRENDING_N);
    const trending = trendingRaw.length ? normalizeInOrder(trendingRaw, TRENDING_N) : null;

    const ranked = normalizeAndRank(rawItems, TOP_N);
      
    const payload = { 
      count: ranked.length, 
      trending,
      items: ranked, 
      cached: false
    };

    // 캐시 비활성화:
    // cache.set(cacheKey, payload);
    return res.json(payload);
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "Apify fetch failed" });
  }
}

function asBool(v: unknown, defaultValue: boolean) {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "true" || s === "1" || s === "yes" || s === "y") return true;
    if (s === "false" || s === "0" || s === "no" || s === "n") return false;
  }
  return defaultValue;
}

function asString(v: unknown, defaultValue: string) {
  const s = typeof v === "string" ? v.trim() : "";
  return s || defaultValue;
}

function pickHashtagNames(raw: any): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((x) => (typeof x?.name === "string" ? x.name.trim() : ""))
    .filter(Boolean);
}

function pickTiktokThumbnail(it: any): string | null {
  // 프론트에서 요구하는 키 이름은 thumbnail
  const candidates = [
    it?.thumbnail,
    it?.cover,
    it?.videoThumbnail,
    it?.video?.thumbnail,
    it?.video?.cover,
    it?.video?.dynamicCover,
    it?.video?.originCover,
    it?.video_info?.cover,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c;
  }
  return null;
}

function pickAnyString(...candidates: unknown[]): string | null {
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c;
  }
  return null;
}

function pickAnyNumber(...candidates: unknown[]): number | null {
  for (const c of candidates) {
    if (typeof c === "number" && Number.isFinite(c)) return c;
    if (typeof c === "string") {
      const normalized = c.replace(/,/g, "").trim();
      if (!normalized) continue;
      const n = Number(normalized);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function normalizeTiktokSearchStartUrls(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: string[] = [];
  for (const x of list) {
    if (typeof x !== "string") continue;
    const s = x.trim();
    if (!s) continue;

    // 이미 URL이면 그대로 사용
    if (/^https?:\/\//i.test(s)) {
      out.push(s);
      continue;
    }

    // 키워드 입력이면 https://www.tiktok.com/search?q= 로 보정
    const u = new URL("https://www.tiktok.com/search");
    u.searchParams.set("q", s);
    out.push(u.toString());
  }
  return out;
}

function normalizeInstagramHashtagStartUrls(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: string[] = [];
  for (const x of list) {
    if (typeof x !== "string") continue;
    const s = x.trim();
    if (!s) continue;

    if (/^https?:\/\//i.test(s)) {
      out.push(s);
      continue;
    }

    const normalizedTag = s
      .replace(/^#/, "")
      .replace(/^\/+/, "")
      .replace(/^explore\/tags\//i, "")
      .replace(/\/+$/, "")
      .trim();

    if (!normalizedTag) continue;
    out.push(`https://www.instagram.com/explore/tags/${encodeURIComponent(normalizedTag)}/`);
  }
  return out;
}

export async function postTiktokTrending(req: any, res: any) {
  if (!ENV.APIFY_TOKEN) {
    return res.status(500).json({ error: "서버에 APIFY_TOKEN이 설정되지 않았습니다." });
  }

  const body = req?.body ?? {};

  const getTranscripts = asBool(body.getTranscripts, true);
  const scrapeTrending = asBool(body.scrapeTrending, true);
  const region = asString(body.region, "KR").toUpperCase();
  const sortBy = asString(body.sortBy, "most-liked");

  const hashtagsText = typeof body.hashtagsText === "string" ? body.hashtagsText.trim() : "";
  const hashtagsFromText = hashtagsText
    ? hashtagsText
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean)
        .map((s: string) => s.replace(/^#/, ""))
    : [];

  const hashtagsRaw = Array.isArray(body.hashtags) ? body.hashtags : [];
  const hashtagsFromArray = hashtagsRaw
    .map((x: any) => (typeof x === "string" ? x.trim().replace(/^#/, "") : ""))
    .filter(Boolean);

  // hashtagsText가 있으면 우선 사용, 없으면 hashtags 배열 사용
  const hashtags = hashtagsFromText.length ? hashtagsFromText : hashtagsFromArray;

  if (hashtags.length === 0 && !scrapeTrending) {
    return res.status(400).json({ error: "hashtags(문자열 배열) 또는 scrapeTrending=true 중 하나는 필요합니다." });
  }

  try {
    const rawItems = await runBestTiktokScraper({
      apifyToken: ENV.APIFY_TOKEN,
      getTranscripts,
      hashtags,
      region,
      scrapeTrending,
      sortBy,
    });

    const items = (rawItems ?? []).map((it: any) => {
      return {
        description: typeof it?.description === "string" ? it.description : null,
        createTime: typeof it?.createTime === "string" ? it.createTime : null,
        isAd: typeof it?.isAd === "boolean" ? it.isAd : null,

        author: {
          username: typeof it?.author?.username === "string" ? it.author.username : null,
          avatar: typeof it?.author?.avatar === "string" ? it.author.avatar : null,
          signature: typeof it?.author?.signature === "string" ? it.author.signature : null,
          region: typeof it?.author?.region === "string" ? it.author.region : null,
        },

        music: {
          title: typeof it?.music?.title === "string" ? it.music.title : null,
          author: typeof it?.music?.author === "string" ? it.music.author : null,
        },

        videoUrl: typeof it?.videoUrl === "string" ? it.videoUrl : null,
        thumbnail: pickTiktokThumbnail(it),
        playCount: typeof it?.playCount === "number" ? it.playCount : null,
        commentCount: typeof it?.commentCount === "number" ? it.commentCount : null,
        shareCount: typeof it?.shareCount === "number" ? it.shareCount : null,
        collectCount: typeof it?.collectCount === "number" ? it.collectCount : null,
        likeCount: typeof it?.likeCount === "number" ? it.likeCount : null,

        url: typeof it?.url === "string" ? it.url : null,
        transcriptUrl: typeof it?.transcriptUrl === "string" ? it.transcriptUrl : null,
        region: typeof it?.region === "string" ? it.region : null,
        hashtags: pickHashtagNames(it?.hashtags),
        transcript: typeof it?.transcript === "string" ? it.transcript : null,
      };
    });

    return res.json({
      count: items.length,
      items,
    });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "Apify fetch failed" });
  }
}

export async function postTiktokScraper(req: any, res: any) {
  if (!ENV.APIFY_TOKEN) {
    return res.status(500).json({ error: "서버에 APIFY_TOKEN이 설정되지 않았습니다." });
  }

  const body = req?.body ?? {};

  const startUrls = normalizeTiktokSearchStartUrls(body.startUrls);
  if (!startUrls.length) {
    return res.status(400).json({ error: "startUrls(문자열 배열)은 필수입니다. (키워드 또는 URL)" });
  }

  const dateRangeRaw = typeof body.dateRange === "string" ? body.dateRange.trim().toUpperCase() : "";
  const sortTypeRaw = typeof body.sortType === "string" ? body.sortType.trim().toUpperCase() : "";
  const locationRaw = typeof body.location === "string" ? body.location.trim().toUpperCase() : "";

  const dateRangeAllowed = new Set([
    "DEFAULT",
    "ALL_TIME",
    "YESTERDAY",
    "THIS_WEEK",
    "THIS_MONTH",
    "LAST_THREE_MONTHS",
    "LAST_SIX_MONTHS",
  ]);
  const sortTypeAllowed = new Set(["RELEVANCE", "MOST_LIKED", "DATE_POSTED"]);

  const dateRange = dateRangeAllowed.has(dateRangeRaw) ? dateRangeRaw : undefined;
  const sortType = sortTypeAllowed.has(sortTypeRaw) ? sortTypeRaw : undefined;
  const location = /^[A-Z]{2,3}$/.test(locationRaw) ? locationRaw : undefined;

  try {
    const rawItems = await runApidojoTiktokScraper({
      apifyToken: ENV.APIFY_TOKEN,
      startUrls,
      dateRange,
      location,
      sortType,
      maxItems: 100,
    });

    const mapped = (rawItems ?? []).map((it: any) => {
      const channelUsername = pickAnyString(it?.channel?.username, it?.["channel.username"]);
      const channelAvatar = pickAnyString(it?.channel?.avatar, it?.["channel.avatar"]);
      const channelFollowers = pickAnyNumber(it?.channel?.followers, it?.["channel.followers"]);

      const videoUrl = pickAnyString(it?.video?.url, it?.["video.url"]);
      const videoCover = pickAnyString(it?.video?.cover, it?.["video.cover"]);
      const videoThumbnail = pickAnyString(it?.video?.thumbnail, it?.["video.thumbnail"]);

      return {
        id: pickAnyString(it?.id) ?? null,
        title: pickAnyString(it?.title) ?? null,
        views: typeof it?.views === "number" ? it.views : null,
        likes: typeof it?.likes === "number" ? it.likes : null,
        comments: typeof it?.comments === "number" ? it.comments : null,
        shares: typeof it?.shares === "number" ? it.shares : null,
        bookmarks: typeof it?.bookmarks === "number" ? it.bookmarks : null,
        uploadedAtFormatted: pickAnyString(it?.uploadedAtFormatted) ?? null,
        postPage: pickAnyString(it?.postPage) ?? null,
        "channel.username": channelUsername,
        "channel.avatar": channelAvatar,
        "channel.followers": channelFollowers,
        "video.url": videoUrl,
        "video.cover": videoCover,
        "video.thumbnail": videoThumbnail,
      };
    });

    const seen = new Set<string>();
    const items = mapped.filter((it: any) => {
      const key = (it.postPage ?? it.id ?? it["video.url"] ?? "").toString().trim() || `fallback-${seen.size}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return res.json({ count: items.length, items });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "Apify fetch failed" });
  }
}

export async function postInstagramReelsScraper(req: any, res: any) {
  if (!ENV.APIFY_TOKEN) {
    return res.status(500).json({ error: "서버에 APIFY_TOKEN이 설정되지 않았습니다." });
  }

  const body = req?.body ?? {};
  const startUrls = normalizeInstagramHashtagStartUrls(body.startUrls);
  if (!startUrls.length) {
    return res.status(400).json({ error: "startUrls(문자열 배열)은 필수입니다. (인스타그램 해시태그 URL 또는 태그명)" });
  }

  try {
    const rawItems = await runApidojoInstagramHashtagScraper({
      apifyToken: ENV.APIFY_TOKEN,
      startUrls,
      maxItems: 100,
    });

    const mapped = (rawItems ?? [])
      .filter((it: any) => it?.isVideo === true)
      .map((it: any) => ({
        id: pickAnyString(it?.id) ?? null,
        url: pickAnyString(it?.url) ?? null,
        createdAt: pickAnyString(it?.createdAt) ?? null,
        likeCount: pickAnyNumber(it?.likeCount) ?? null,
        commentCount: pickAnyNumber(it?.commentCount) ?? null,
        caption: pickAnyString(it?.caption) ?? null,
        "owner.username": pickAnyString(it?.owner?.username, it?.["owner.username"]) ?? null,
        "video.url": pickAnyString(it?.video?.url, it?.["video.url"]) ?? null,
        "video.playCount": pickAnyNumber(it?.video?.playCount, it?.["video.playCount"]) ?? null,
        "image.url": pickAnyString(it?.image?.url, it?.["image.url"]) ?? null,
      }));

    const seen = new Set<string>();
    const items = mapped.filter((it: any) => {
      const key = (it.url ?? it["video.url"] ?? it.id ?? "").toString().trim() || `fallback-${seen.size}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return res.json({ count: items.length, items });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "Apify fetch failed" });
  }
}

/** 썸네일 + 제품 이미지 합성만 수행 (Sorisori Image Generations). 단계별 플로우에서 1단계로 호출. */
export async function postGenerateCompositeImage(req: any, res: any) {
  if (!ENV.SORISORI_API_KEY) {
    return res.status(500).json({ error: "서버에 SORISORI_API_KEY가 설정되지 않았습니다." });
  }
  const body = req?.body ?? {};
  const thumbnailImageUrl = typeof body.thumbnailImageUrl === "string" ? body.thumbnailImageUrl.trim() : "";
  const rawProductImages = Array.isArray(body.productImages) ? body.productImages : [];
  const fallbackSingleImage =
    typeof body.productImageBase64 === "string" && body.productImageBase64.trim()
      ? [
          {
            base64: body.productImageBase64.trim(),
            mimeType: typeof body.productImageMimeType === "string" ? body.productImageMimeType.trim() : "image/jpeg",
            fileName: "product-1",
          },
        ]
      : [];
  const productImages = (rawProductImages.length ? rawProductImages : fallbackSingleImage)
    .map((item: any, index: number) => ({
      base64: typeof item?.base64 === "string" ? item.base64.trim() : "",
      mimeType: typeof item?.mimeType === "string" ? item.mimeType.trim() : "image/jpeg",
      fileName: typeof item?.fileName === "string" && item.fileName.trim() ? item.fileName.trim() : `product-${index + 1}`,
    }))
    .filter((item: { base64: string; mimeType: string; fileName: string }) => item.base64);

  const rawBrandLogoImage = body.brandLogoImage;
  const brandLogoImageCandidate =
    rawBrandLogoImage && typeof rawBrandLogoImage === "object"
      ? {
          base64: typeof rawBrandLogoImage?.base64 === "string" ? rawBrandLogoImage.base64.trim() : "",
          mimeType: typeof rawBrandLogoImage?.mimeType === "string" ? rawBrandLogoImage.mimeType.trim() : undefined,
          fileName: typeof rawBrandLogoImage?.fileName === "string" ? rawBrandLogoImage.fileName.trim() : undefined,
        }
      : undefined;
  const brandLogoImage =
    brandLogoImageCandidate && typeof brandLogoImageCandidate.base64 === "string" && brandLogoImageCandidate.base64.trim()
      ? brandLogoImageCandidate
      : undefined;
  const aspectRatio = typeof body.aspectRatio === "string" ? body.aspectRatio.trim() : "9:16";
  const productDescription = typeof body.productDescription === "string" ? body.productDescription.trim() : "";

  if (!thumbnailImageUrl) {
    return res.status(400).json({ error: "thumbnailImageUrl이 필요합니다." });
  }
  if (productImages.length === 0) {
    return res.status(400).json({ error: "제품 이미지(productImages)가 필요합니다." });
  }

  let compositeFailureReason: string | undefined;
  const composite = await compositeThumbnailWithProduct({
    thumbnailImageUrl,
    productImages,
    brandLogoImage,
    apiKey: ENV.SORISORI_API_KEY,
    baseUrl: ENV.SORISORI_API_BASE,
    aspectRatio: aspectRatio || "9:16",
    productDescription: productDescription || undefined,
  });

  if (!composite) {
    return res.status(502).json({
      error: "이미지 합성에 실패했습니다.",
      compositeSucceeded: false,
      compositeFailureReason: "SORISORI_API_KEY 또는 썸네일/제품 이미지를 확인해 주세요.",
    });
  }

  if (!composite.isComposite) {
    compositeFailureReason = "Sorisori 이미지 합성이 실패해 썸네일만 반환했습니다.";
  }

  const payload: {
    compositeImageBase64: string;
    compositeImageMimeType: string;
    compositeSucceeded: boolean;
    compositeFailureReason?: string;
  } = {
    compositeImageBase64: composite.compositeBase64,
    compositeImageMimeType: composite.mimeType,
    compositeSucceeded: composite.isComposite,
  };
  if (compositeFailureReason) payload.compositeFailureReason = compositeFailureReason;
  return res.json(payload);
}

/** TikTok 스크래퍼 카드 정보로 비슷한 포맷의 영상 제작용 프롬프트만 생성 (Gemini). 원본 영상 + 합성 썸네일을 Gemini에 보내 구도·조명·리뷰형·자막 언어 반영. */
export async function postGenerateVideoPrompt(req: any, res: any) {
  if (!ENV.GOOGLE_GENAI_API_KEY) {
    return res.status(500).json({ error: "서버에 GOOGLE_GENAI_API_KEY가 설정되지 않았습니다." });
  }

  const body = req?.body ?? {};
  const thumbnailImageUrl = typeof body.thumbnailImageUrl === "string" ? body.thumbnailImageUrl.trim() : "";
  let videoUrl: string | null = null;
  if (typeof body.videoUrl === "string" && body.videoUrl.trim()) {
    videoUrl = body.videoUrl.trim();
  } else if (body.videoUrl && typeof body.videoUrl === "object") {
    videoUrl = pickBestVideoUrl(body.videoUrl);
  }
  let compositeImageBase64 = typeof body.compositeImageBase64 === "string" ? body.compositeImageBase64.trim() : "";
  let compositeImageMimeType = typeof body.compositeImageMimeType === "string" ? body.compositeImageMimeType.trim() : "image/png";
  const seconds =
    typeof body.seconds === "number" ? body.seconds : typeof body.seconds === "string" ? parseInt(body.seconds, 10) : 5;
  const videoSeconds = Number.isFinite(seconds) && seconds >= 3 ? seconds : 5;
  const productDescription = typeof body.productDescription === "string" ? body.productDescription.trim() : "";

  if (!compositeImageBase64 && thumbnailImageUrl) {
    try {
      const res = await fetch(thumbnailImageUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; ad-ranker/1.0)", Accept: "image/*" },
        redirect: "follow",
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        compositeImageBase64 = buf.toString("base64");
        const ct = res.headers.get("content-type") || "";
        compositeImageMimeType = ct.includes("png") ? "image/png" : ct.includes("webp") ? "image/webp" : "image/jpeg";
      }
    } catch {
      // ignore
    }
  }

  if (!compositeImageBase64) {
    return res.status(400).json({
      error: "합성 썸네일 이미지(compositeImageBase64) 또는 썸네일 URL(thumbnailImageUrl)이 필요합니다. 1단계에서 이미지 생성 후 프롬프트를 생성해 주세요.",
    });
  }

  try {
    const prompt = await generateVideoPromptFromGemini({
      videoUrl: videoUrl || undefined,
      compositeImageBase64,
      compositeImageMimeType,
      seconds: videoSeconds,
      productDescription: productDescription || undefined,
      apiKey: ENV.GOOGLE_GENAI_API_KEY,
    });
    const promptClamped = clampVideoPromptToSorisoriLimit(prompt, GEMINI_VIDEO_PROMPT_RETURN_MAX_CHARS);
    return res.json({ prompt: promptClamped });
  } catch (e: any) {
    const msg = e?.message || "Gemini 요청 실패";
    return res.status(502).json({ error: msg });
  }
}

function getSorisoriConfig() {
  const base = (ENV.SORISORI_API_BASE || "https://api2.sorisori.ai").replace(/\/+$/, "");
  const apiKey = ENV.SORISORI_API_KEY || "";
  return { base, apiKey };
}

async function parseUpstreamJsonSafe(upstream: Response): Promise<any> {
  const text = await upstream.text().catch(() => "");
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { error: text };
  }
}

function toNonEmptyString(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s || null;
}

export async function postVideoGeneration(req: any, res: any) {
  const { base, apiKey } = getSorisoriConfig();
  if (!apiKey) {
    return res.status(500).json({ error: "서버에 SORISORI_API_KEY가 설정되지 않았습니다." });
  }

  const body = req?.body ?? {};
  const rawPrompt = toNonEmptyString(body.prompt);
  const prompt = rawPrompt ? clampVideoPromptToSorisoriLimit(rawPrompt, SORISORI_VIDEO_PROMPT_MAX_CHARS) : null;
  if (!prompt) {
    return res.status(400).json({ error: "prompt는 필수입니다." });
  }

  const form = new FormData();
  form.append("prompt", prompt);
  form.append("size", toNonEmptyString(body.size) ?? "9:16");
  form.append("seconds", toNonEmptyString(body.seconds) ?? "5");
  form.append("numVideos", String(body.numVideos ?? 1));

  const label = toNonEmptyString(body.label);
  if (label) form.append("label", label);
  const rawElementsEarly = body.elementImageFiles;

  const inputImageUrl = toNonEmptyString(body.inputImageUrl);
  if (inputImageUrl) form.append("startFrameImageUrl", inputImageUrl);

  const imageFileBase64 = typeof body.imageFileBase64 === "string" ? body.imageFileBase64.trim() : "";
  const imageFileMimeType = typeof body.imageFileMimeType === "string" ? body.imageFileMimeType.trim().toLowerCase() : "";
  if (imageFileBase64) {
    try {
      const buf = Buffer.from(imageFileBase64, "base64");
      if (buf.length > 0) {
        const mime = imageFileMimeType || "image/jpeg";
        const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
        form.append("startFrameImageFile", new Blob([buf], { type: mime }), `start-frame.${ext}`);
      }
    } catch (_) {
      // ignore invalid base64
    }
  }

  /** Sorisori: imageFiles — 최대 6장 (multipart 동일 필드명 반복). */
  const rawElements = rawElementsEarly;
  if (Array.isArray(rawElements)) {
    const max = Math.min(6, rawElements.length);
    for (let i = 0; i < max; i++) {
      const item = rawElements[i] as { base64?: string; mimeType?: string } | null | undefined;
      const b64 = typeof item?.base64 === "string" ? item.base64.trim() : "";
      if (!b64) continue;
      try {
        const buf = Buffer.from(b64, "base64");
        if (buf.length === 0) continue;
        const mime = (typeof item?.mimeType === "string" ? item.mimeType.trim().toLowerCase() : "") || "image/jpeg";
        const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
        form.append("imageFiles", new Blob([buf], { type: mime }), `image-${i + 1}.${ext}`);
      } catch (_) {
        // skip invalid
      }
    }
  }

  try {
    const upstream = await fetch(`${base}/api/v1/video/generations/multi-image`, {
      method: "POST",
      headers: {
        "X-API-KEY": apiKey,
        accept: "*/*",
      },
      body: form,
    });

    const payload = await parseUpstreamJsonSafe(upstream);
    if (!upstream.ok) {
      const msg = payload?.error || payload?.message || `sorisori 요청 실패 (${upstream.status})`;
      return res.status(upstream.status).json({ error: msg, detail: payload ?? null });
    }

    return res.status(upstream.status).json(payload);
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "영상 생성 요청 실패" });
  }
}

export async function getVideoGenerationById(req: any, res: any) {
  const { base, apiKey } = getSorisoriConfig();
  if (!apiKey) {
    return res.status(500).json({ error: "서버에 SORISORI_API_KEY가 설정되지 않았습니다." });
  }

  const id = toNonEmptyString(req?.params?.videoGenerationId);
  if (!id) {
    return res.status(400).json({ error: "videoGenerationId가 필요합니다." });
  }

  try {
    const upstream = await fetch(`${base}/api/v1/video/generations/${encodeURIComponent(id)}`, {
      method: "GET",
      headers: {
        "X-API-KEY": apiKey,
        accept: "*/*",
      },
    });

    const payload = await parseUpstreamJsonSafe(upstream);
    if (!upstream.ok) {
      const msg = payload?.error || payload?.message || `상태 조회 실패 (${upstream.status})`;
      return res.status(upstream.status).json({ error: msg, detail: payload ?? null });
    }

    return res.status(upstream.status).json(payload);
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "영상 상태 조회 실패" });
  }
}

export async function getVideoGenerationContent(req: any, res: any) {
  const { base, apiKey } = getSorisoriConfig();
  if (!apiKey) {
    return res.status(500).json({ error: "서버에 SORISORI_API_KEY가 설정되지 않았습니다." });
  }

  const id = toNonEmptyString(req?.params?.videoGenerationId);
  if (!id) {
    return res.status(400).json({ error: "videoGenerationId가 필요합니다." });
  }

  try {
    const upstream = await fetch(`${base}/api/v1/video/generations/${encodeURIComponent(id)}/content`, {
      method: "GET",
      headers: {
        "X-API-KEY": apiKey,
        accept: "video/mp4,*/*",
      },
    });

    if (!upstream.ok) {
      const payload = await parseUpstreamJsonSafe(upstream);
      const msg = payload?.error || payload?.message || `영상 다운로드 실패 (${upstream.status})`;
      return res.status(upstream.status).json({ error: msg, detail: payload ?? null });
    }

    const ab = await upstream.arrayBuffer();
    const buf = Buffer.from(ab);
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "video/mp4");
    res.setHeader("Content-Disposition", `attachment; filename="${id}.mp4"`);
    return res.status(200).end(buf);
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "영상 다운로드 실패" });
  }
}

const ALLOWED_IMAGE_HOST_RE = /^(?:[a-z0-9-]+\.)*tiktokcdn(?:-[a-z0-9]+)?\.com$/i;

export async function getImageProxy(req: any, res: any) {
  const urlRaw = String(req.query.url || "").trim();
  if (!urlRaw) return res.status(400).send("url query parameter is required");

  let u: URL;
  try {
    u = new URL(urlRaw);
  } catch {
    return res.status(400).send("invalid url");
  }

  if (u.protocol !== "https:" && u.protocol !== "http:") {
    return res.status(400).send("only http/https allowed");
  }

  const host = u.hostname.toLowerCase();
  if (!ALLOWED_IMAGE_HOST_RE.test(host)) {
    return res.status(403).send("host not allowed");
  }

  try {
    // 1) 원본 URL fetch
    let upstream = await fetch(u.toString(), { redirect: "follow" });
    // 1-1) 확장자만 jpeg로 바꾸면 내려오는 케이스가 있어 선시도
    if (!upstream.ok && /\.hei[cf](\?|$)/i.test(u.pathname)) {
      const jpegUrl = u.toString().replace(/\.hei[cf](\?|$)/i, ".jpeg$1");
      upstream = await fetch(jpegUrl, { redirect: "follow" });
    }

    if (!upstream.ok) {
      const text = await upstream.text().catch(() => "");
      return res.status(upstream.status).send(text || `upstream error (${upstream.status})`);
    }

    const contentType = upstream.headers.get("content-type") || "application/octet-stream";
    const ab = await upstream.arrayBuffer();
    const buf = Buffer.from(ab);

    const isHeic =
      /\.hei[cf]$/i.test(u.pathname) || /image\/(heic|heif)/i.test(contentType);

    res.setHeader("Cache-Control", "public, max-age=86400"); // 1 day

    if (!isHeic) {
      res.setHeader("Content-Type", contentType);
      return res.end(buf);
    }

    // HEIC/HEIF -> JPEG 변환 (브라우저 호환성)
    try {
      const out = await sharp(buf).jpeg({ quality: 85 }).toBuffer();
      res.setHeader("Content-Type", "image/jpeg");
      return res.end(out);
    } catch (e: any) {
      // sharp가 HEIC 디코딩을 못하는 환경이 있어 2차로 JS 디코더로 변환 시도
      try {
        const decoded = await decodeHeic({ buffer: buf });
        const rgba = Buffer.from(decoded.data);
        const out = await sharp(rgba, {
          raw: { width: decoded.width, height: decoded.height, channels: 4 },
        })
          .jpeg({ quality: 85 })
          .toBuffer();
        res.setHeader("Content-Type", "image/jpeg");
        return res.end(out);
      } catch (e2: any) {
        // 최종 실패 시: 원본을 그대로 내려 (Safari 등) + status는 200 유지
        res.setHeader("Content-Type", contentType);
        return res.end(buf);
      }
    }
  } catch (e: any) {
    return res.status(500).send(e?.message || "image proxy failed");
  }
}

function asPeriod7or30(v: unknown, defaultValue: "7" | "30") {
  if (typeof v === "number") {
    if (v === 7) return "7";
    if (v === 30) return "30";
  }
  if (typeof v === "string") {
    const s = v.trim();
    if (s === "7" || s === "30") return s;
  }
  return defaultValue;
}

function asPeriod7or30or180Required(v: unknown): "7" | "30" | "180" | null {
  if (typeof v === "number") {
    if (v === 7) return "7";
    if (v === 30) return "30";
    if (v === 180) return "180";
  }
  if (typeof v === "string") {
    const s = v.trim();
    if (s === "7" || s === "30" || s === "180") return s;
  }
  return null;
}

function asCountryCode(v: unknown, defaultValue: string) {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  if (!s) return defaultValue;
  // 매우 약한 검증: 2~3자리(ISO2 + 일부 예외) 정도만 허용
  if (!/^[A-Z]{2,3}$/.test(s)) return defaultValue;
  return s;
}

function asTiktokCreativeCenterTopAdsDashboardSortByRequired(v: unknown): TiktokCreativeCenterTopAdsDashboardSortBy | null {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (s === "impression" || s === "like" || s === "play_6s_rate" || s === "play_2s_rate") return s;
  return null;
}

function asTiktokCreativeCenterVideosSortBy(
  v: unknown,
  defaultValue: TiktokCreativeCenterTrendingVideosSortBy
): TiktokCreativeCenterTrendingVideosSortBy {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (s === "vv" || s === "like" || s === "comment" || s === "repost") return s;
  return defaultValue;
}

export async function getTiktokCreativeCenterTrendingVideos(req: any, res: any) {
  if (!ENV.APIFY_TOKEN) {
    return res.status(500).json({ error: "서버에 APIFY_TOKEN이 설정되지 않았습니다." });
  }
  if (!ENV.TIKTOK_CREATIVE_CENTER_COOKIES) {
    return res.status(500).json({ error: "서버에 TIKTOK_CREATIVE_CENTER_COOKIES가 설정되지 않았습니다." });
  }

  const videosCountry = asCountryCode(req.query.videos_country, "KR");
  const videosPeriod = asPeriod7or30(req.query.videos_period, "7");
  const videosSortBy = asTiktokCreativeCenterVideosSortBy(req.query.videos_sort_by, "vv");
  const videosPage = asPositiveInt(req.query.videos_page, 1);

  try {
    const datasetItems = await runTiktokCreativeCenterTrendingVideos({
      apifyToken: ENV.APIFY_TOKEN,
      cookies: ENV.TIKTOK_CREATIVE_CENTER_COOKIES,
      videosCountry,
      videosPeriod,
      videosSortBy,
      limit: 20,
      page: videosPage,
    });

    const allVideos = (datasetItems ?? [])
      .flatMap((x) => (Array.isArray(x?.data?.videos) ? x.data!.videos! : []))
      .filter(Boolean);

    const videos = allVideos
      .map((v: any) => ({
        item_url: typeof v?.item_url === "string" ? v.item_url : null,
        title: typeof v?.title === "string" ? v.title : null,
        cover:
          typeof v?.cover === "string" && v.cover.trim()
            ? v.cover
            : null,
      }))
      .filter((v: any) => Boolean(v.item_url));

    // item_url 기준으로 중복 제거 (dataset에 여러 item이 생길 수 있어 방어)
    const uniqByUrl = new Map<string, { item_url: string; title: string | null; cover: string | null }>();
    for (const v of videos) {
      if (!v.item_url) continue;
      if (!uniqByUrl.has(v.item_url)) {
        uniqByUrl.set(v.item_url, {
          item_url: v.item_url,
          title: v.title ?? null,
          cover: v.cover ?? null,
        });
      }
    }
    const uniqueVideos = Array.from(uniqByUrl.values());

    const first = (datasetItems ?? []).find((x) => x?.data?.pagination);
    const pagination = first?.data?.pagination ?? null;

    return res.json({
      input: {
        videos_country: videosCountry,
        videos_period: videosPeriod,
        videos_sort_by: videosSortBy,
        videos_page: videosPage,
      },
      count: uniqueVideos.length,
      pagination,
      videos: uniqueVideos,
    });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "Apify fetch failed" });
  }
}

function parseOptionalCsvString(v: unknown): string[] {
  if (typeof v !== "string") return [];
  const raw = v.trim();
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseOptionalDashboardRegion(v: unknown): string[] | undefined {
  const parts = parseOptionalCsvString(v).map((s) => s.toUpperCase());
  const regions = parts.filter((s) => /^[A-Z]{2,3}$/.test(s));
  return regions.length ? regions : undefined;
}

function parseOptionalDashboardIndustry(v: unknown): string[] | undefined {
  const parts = parseOptionalCsvString(v);
  const industries = parts.filter((s) => /^\d{5,}$/.test(s));
  return industries.length ? industries : undefined;
}

function asPositiveInt(v: unknown, defaultValue: number) {
  if (typeof v === "number" && Number.isFinite(v)) {
    const n = Math.floor(v);
    return n >= 1 ? n : defaultValue;
  }
  if (typeof v === "string") {
    const s = v.trim();
    const n = Number(s);
    if (Number.isFinite(n)) {
      const nn = Math.floor(n);
      return nn >= 1 ? nn : defaultValue;
    }
  }
  return defaultValue;
}

function pickBestVideoUrl(videoUrl: unknown): string | null {
  if (!videoUrl || typeof videoUrl !== "object") return null;
  const rec = videoUrl as Record<string, unknown>;
  const preferred = ["1080p", "720p", "540p", "480p", "360p"];
  for (const k of preferred) {
    const v = rec[k];
    if (typeof v === "string" && v.trim()) return v;
  }
  for (const k of Object.keys(rec)) {
    const v = rec[k];
    if (typeof v === "string" && v.trim()) return v;
  }
  return null;
}

export async function getTiktokCreativeCenterTopAdsDashboard(req: any, res: any) {
  if (!ENV.APIFY_TOKEN) {
    return res.status(500).json({ error: "서버에 APIFY_TOKEN이 설정되지 않았습니다." });
  }
  if (!ENV.TIKTOK_CREATIVE_CENTER_COOKIES) {
    return res.status(500).json({ error: "서버에 TIKTOK_CREATIVE_CENTER_COOKIES가 설정되지 않았습니다." });
  }

  const dashboardPeriod = asPeriod7or30or180Required(req.query.dashboard_period);
  const dashboardSortBy = asTiktokCreativeCenterTopAdsDashboardSortByRequired(req.query.dashboard_sort_by);
  const dashboardPage = asPositiveInt(req.query.dashboard_page, 1);

  if (!dashboardPeriod) {
    return res.status(400).json({ error: "dashboard_period는 7 | 30 | 180 중 하나로 필수입니다." });
  }
  if (!dashboardSortBy) {
    return res.status(400).json({ error: "dashboard_sort_by는 impression | like | play_6s_rate | play_2s_rate 중 하나로 필수입니다." });
  }

  const dashboardRegion = parseOptionalDashboardRegion(req.query.dashboard_region);
  const dashboardIndustry = parseOptionalDashboardIndustry(req.query.dashboard_industry);

  try {
    const datasetItems = await runTiktokCreativeCenterTopAdsDashboard({
      apifyToken: ENV.APIFY_TOKEN,
      cookies: ENV.TIKTOK_CREATIVE_CENTER_COOKIES,
      dashboardPeriod,
      dashboardSortBy,
      dashboardRegion,
      dashboardIndustry,
      limit: 20,
      page: dashboardPage,
    });

    const materialsRaw = (datasetItems ?? [])
      .flatMap((x) => (Array.isArray(x?.data?.materials) ? x.data!.materials! : []))
      .filter(Boolean);

    const materials = materialsRaw.map((m: any) => {
      const cover =
        typeof m?.video_info?.cover === "string" && m.video_info.cover.trim()
          ? m.video_info.cover
          : null;
      const video_url = pickBestVideoUrl(m?.video_info?.video_url);
      return {
        ad_title: typeof m?.ad_title === "string" ? m.ad_title : null,
        ctr: typeof m?.ctr === "number" ? m.ctr : null,
        like: typeof m?.like === "number" ? m.like : null,
        objective_key: typeof m?.objective_key === "string" ? m.objective_key : null,
        cover,
        video_url,
      };
    });

    const first = (datasetItems ?? []).find((x) => x?.data?.pagination);
    const pagination = first?.data?.pagination ?? null;

    return res.json({
      input: {
        dashboard_period: dashboardPeriod,
        dashboard_sort_by: dashboardSortBy,
        dashboard_region: dashboardRegion ?? null,
        dashboard_industry: dashboardIndustry ?? null,
        dashboard_page: dashboardPage,
      },
      count: materials.length,
      pagination,
      materials,
    });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "Apify fetch failed" });
  }
}
