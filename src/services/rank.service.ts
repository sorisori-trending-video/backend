import { parseImpressionsText } from "../utils/parseImpressions";

export type RankedAd = {
  rank: number;
  pageName: string | null;
  brandedContentPageName: string | null;

  startDate: string | null;
  endDate: string | null;

  impressionsText: string | null;
  impressionsMid: number | null;

  publisherPlatform: string[] | null;

  videoSdUrl: string | null;
  videoPreviewImageUrl: string | null;

  pageLikeCount: number | null;
  pageCategories: string[] | null;
  bodyText: string | null;
  adLibraryUrl: string | null;
};

function normalizeOne(it: any, rank: number): RankedAd {
  // ✅ snake_case / camelCase 둘 다 대응
  const snap = it?.snapshot ?? it?.adSnapshot ?? it?.snapshotData ?? {};

  // page name
  const branded = snap?.branded_content ?? snap?.brandedContent ?? null;

  const brandedContentPageName: string | null =
    branded != null ? (branded?.page_name ?? branded?.pageName ?? null) : null;

  const pageName: string | null = snap?.page_name ?? snap?.pageName ?? null;

  // dates
  const startDate: string | null =
    it?.start_date_formatted ??
    it?.startDateFormatted ??
    (typeof it?.startDate === "string" ? it.startDate : null) ??
    null;

  const endDate: string | null =
    it?.end_date_formatted ??
    it?.endDateFormatted ??
    (typeof it?.endDate === "string" ? it.endDate : null) ??
    null;

  // impressions
  const impressionsText: string | null =
    it?.impressions_with_index?.impressions_text ??
    it?.impressionsWithIndex?.impressionsText ??
    null;

  const impressionsMid = parseImpressionsText(impressionsText);

  // platforms
  const publisherPlatform: string[] | null = Array.isArray(it?.publisher_platform)
    ? it.publisher_platform
    : Array.isArray(it?.publisherPlatform)
      ? it.publisherPlatform
      : null;

  // videos
  const videos = Array.isArray(snap?.videos) ? snap.videos : [];
  const cards = Array.isArray(snap?.cards) ? snap.cards : [];

  const firstVideoCandidate =
    // 1) 일반 케이스: snapshot.videos[0]
    videos.find((v: any) => {
      const url =
        (typeof v?.video_sd_url === "string" && v.video_sd_url) ||
        (typeof v?.videoSdUrl === "string" && v.videoSdUrl) ||
        (typeof v?.video_hd_url === "string" && v.video_hd_url) ||
        (typeof v?.videoHdUrl === "string" && v.videoHdUrl) ||
        (typeof v?.watermarked_video_sd_url === "string" && v.watermarked_video_sd_url) ||
        (typeof v?.watermarkedVideoSdUrl === "string" && v.watermarkedVideoSdUrl) ||
        (typeof v?.watermarked_video_hd_url === "string" && v.watermarked_video_hd_url) ||
        (typeof v?.watermarkedVideoHdUrl === "string" && v.watermarkedVideoHdUrl) ||
        "";
      return Boolean(url);
    }) ??
    // 2) DPA 케이스: snapshot.cards[] 내부에 video_* 필드가 들어오는 경우가 있음
    cards.find((c: any) => {
      const url =
        (typeof c?.video_sd_url === "string" && c.video_sd_url) ||
        (typeof c?.videoSdUrl === "string" && c.videoSdUrl) ||
        (typeof c?.video_hd_url === "string" && c.video_hd_url) ||
        (typeof c?.videoHdUrl === "string" && c.videoHdUrl) ||
        (typeof c?.watermarked_video_sd_url === "string" && c.watermarked_video_sd_url) ||
        (typeof c?.watermarkedVideoSdUrl === "string" && c.watermarkedVideoSdUrl) ||
        (typeof c?.watermarked_video_hd_url === "string" && c.watermarked_video_hd_url) ||
        (typeof c?.watermarkedVideoHdUrl === "string" && c.watermarkedVideoHdUrl) ||
        "";
      return Boolean(url);
    }) ??
    // 3) 혹시 snapshot 최상위에 video_*가 직접 들어오는 변형 케이스
    (typeof snap?.video_sd_url === "string" ||
    typeof snap?.videoSdUrl === "string" ||
    typeof snap?.video_hd_url === "string" ||
    typeof snap?.videoHdUrl === "string" ||
    typeof snap?.watermarked_video_sd_url === "string" ||
    typeof snap?.watermarkedVideoSdUrl === "string" ||
    typeof snap?.watermarked_video_hd_url === "string" ||
    typeof snap?.watermarkedVideoHdUrl === "string"
      ? snap
      : null);

  const videoSdUrl: string | null = firstVideoCandidate
    ? ((typeof firstVideoCandidate?.video_sd_url === "string" && firstVideoCandidate.video_sd_url) ||
        (typeof firstVideoCandidate?.videoSdUrl === "string" && firstVideoCandidate.videoSdUrl) ||
        (typeof firstVideoCandidate?.video_hd_url === "string" && firstVideoCandidate.video_hd_url) ||
        (typeof firstVideoCandidate?.videoHdUrl === "string" && firstVideoCandidate.videoHdUrl) ||
        (typeof firstVideoCandidate?.watermarked_video_sd_url === "string" && firstVideoCandidate.watermarked_video_sd_url) ||
        (typeof firstVideoCandidate?.watermarkedVideoSdUrl === "string" && firstVideoCandidate.watermarkedVideoSdUrl) ||
        (typeof firstVideoCandidate?.watermarked_video_hd_url === "string" && firstVideoCandidate.watermarked_video_hd_url) ||
        (typeof firstVideoCandidate?.watermarkedVideoHdUrl === "string" && firstVideoCandidate.watermarkedVideoHdUrl) ||
        null)
    : null;

  const videoPreviewImageUrl: string | null = firstVideoCandidate
    ? ((typeof firstVideoCandidate?.video_preview_image_url === "string" && firstVideoCandidate.video_preview_image_url) ||
        (typeof firstVideoCandidate?.videoPreviewImageUrl === "string" && firstVideoCandidate.videoPreviewImageUrl) ||
        null)
    : null;

  // snapshot fields
  const pageLikeCount: number | null =
    typeof snap?.page_like_count === "number"
      ? snap.page_like_count
      : typeof snap?.pageLikeCount === "number"
        ? snap.pageLikeCount
        : null;

  const pageCategories: string[] | null = Array.isArray(snap?.page_categories)
    ? snap.page_categories
    : Array.isArray(snap?.pageCategories)
      ? snap.pageCategories
      : null;

  const bodyText: string | null = typeof snap?.body?.text === "string" ? snap.body.text : null;

  const adLibraryUrl: string | null = it?.ad_library_url ?? it?.adLibraryUrl ?? null;

  return {
    rank,
    pageName,
    brandedContentPageName,
    startDate,
    endDate,
    impressionsText,
    impressionsMid,
    publisherPlatform,
    videoSdUrl,
    videoPreviewImageUrl,
    pageLikeCount,
    pageCategories,
    bodyText,
    adLibraryUrl,
  };
}

export function normalizeInOrder(items: any[], limit: number): RankedAd[] {
  const arr = Array.isArray(items) ? items : [];
  return arr.slice(0, limit).map((it: any, idx: number) => normalizeOne(it, idx + 1));
}

export function normalizeAndRank(items: any[], limit: number): RankedAd[] {
  const mapped: RankedAd[] = items.map((it: any, idx: number) => normalizeOne(it, idx + 1));

  // impressionsMid 있는 것 우선 정렬 (없으면 원래 순서 유지)
  mapped.sort((a, b) => {
    if (a.impressionsMid != null && b.impressionsMid != null) return b.impressionsMid - a.impressionsMid;
    if (a.impressionsMid != null) return -1;
    if (b.impressionsMid != null) return 1;
    return a.rank - b.rank;
  });

  mapped.forEach((x, i) => (x.rank = i + 1));
  return mapped.slice(0, limit);
}