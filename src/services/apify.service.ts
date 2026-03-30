import { ApifyClient } from "apify-client";

export async function runFacebookAdsLibraryScraper(params: {
  apifyToken: string;
  adLibraryUrl: string;
  limit: number;
  scrapeAdDetails?: boolean; // 더 깊은 디테일(EU reach 등) 필요할 때만 true
}) {
  const { apifyToken, adLibraryUrl, limit, scrapeAdDetails = false } = params;

  const client = new ApifyClient({ token: apifyToken });

  // curious_coder actor는 input이 "urls" (필수) 형태야. :contentReference[oaicite:1]{index=1}
  const input = {
    urls: [{ url: adLibraryUrl }],     // ✅ required :contentReference[oaicite:2]{index=2}
    limitPerSource: limit,             // ✅ URL당 제한 :contentReference[oaicite:3]{index=3}
    scrapeAdDetails,                   // optional :contentReference[oaicite:4]{index=4}
  };

  // Actor ID: curious_coder/facebook-ads-library-scraper
  const run = await client.actor("curious_coder/facebook-ads-library-scraper").call(input);

  // Actor 문서에 따르면 limitPerSource는 실제 결과가 최대 +30까지 초과할 수 있음.
  // 따라서 dataset fetch도 +30 정도를 확보해두면 충분하다.
  const fetchLimit = Math.min(200, limit + 30);

  const { items } = await client.dataset(run.defaultDatasetId).listItems({ limit: fetchLimit });
  return items as any[];
}

export async function runBestTiktokScraper(params: {
  apifyToken: string;
  getTranscripts: boolean;
  hashtags: string[];
  region: string;
  scrapeTrending: boolean;
  sortBy: string;
}) {
  const { apifyToken, getTranscripts, hashtags, region, scrapeTrending, sortBy } = params;
  const client = new ApifyClient({ token: apifyToken });

  const maxItems = 10;
  const input = {
    getTranscripts,
    hashtags,
    maxItems,
    region,
    scrapeTrending,
    sortBy,
  };

  // Actor ID: scrape-creators/best-tiktok-scraper
  const run = await client.actor("scrape-creators/best-tiktok-scraper").call(input);
  const fetchLimit = Math.min(200, Math.max(1, maxItems) + 50);
  const { items } = await client.dataset(run.defaultDatasetId).listItems({ limit: fetchLimit });
  return items as any[];
}

export async function runApidojoTiktokScraper(params: {
  apifyToken: string;
  startUrls: string[];
  dateRange?: string; // DEFAULT | ALL_TIME | ...
  location?: string; // ISO2
  sortType?: string; // RELEVANCE | MOST_LIKED | DATE_POSTED
  maxItems?: number;
}) {
  const { apifyToken, startUrls, dateRange, location, sortType, maxItems = 30 } = params;
  const client = new ApifyClient({ token: apifyToken });

  const input: Record<string, unknown> = {
    customMapFunction: "(object) => { return {...object} }",
    includeSearchKeywords: false,
    maxItems,
    startUrls,
    ...(typeof dateRange === "string" && dateRange.trim() ? { dateRange: dateRange.trim() } : {}),
    ...(typeof location === "string" && location.trim() ? { location: location.trim().toUpperCase() } : {}),
    ...(typeof sortType === "string" && sortType.trim() ? { sortType: sortType.trim().toUpperCase() } : {}),
  };

  // Actor ID: apidojo/tiktok-scraper
  const run = await client.actor("apidojo/tiktok-scraper").call(input);
  const fetchLimit = Math.min(200, Math.max(1, maxItems) + 50);
  const { items } = await client.dataset(run.defaultDatasetId).listItems({ limit: fetchLimit });
  return items as any[];
}

export async function runApidojoInstagramHashtagScraper(params: {
  apifyToken: string;
  startUrls: string[];
  maxItems?: number;
}) {
  const { apifyToken, startUrls, maxItems = 100 } = params;
  const client = new ApifyClient({ token: apifyToken });

  const input: Record<string, unknown> = {
    customMapFunction: "(object) => { return {...object} }",
    getPosts: false,
    getReels: true,
    maxItems,
    startUrls,
  };

  // Actor ID: apidojo/instagram-hashtag-scraper
  const run = await client.actor("apidojo/instagram-hashtag-scraper").call(input);
  const fetchLimit = Math.min(250, Math.max(1, maxItems) + 50);
  const { items } = await client.dataset(run.defaultDatasetId).listItems({ limit: fetchLimit });
  return items as any[];
}

export type TiktokCreativeCenterTrendingVideo = {
  item_url?: string;
  title?: string;
  cover?: string;
};

export type TiktokCreativeCenterTrendingVideosDatasetItem = {
  code?: number;
  msg?: string;
  request_id?: string;
  data?: {
    pagination?: {
      has_more?: boolean;
      limit?: number;
      page?: number;
      total_count?: number;
    };
    videos?: TiktokCreativeCenterTrendingVideo[];
  };
};

export type TiktokCreativeCenterTrendingVideosSortBy = "vv" | "like" | "comment" | "repost";

export async function runTiktokCreativeCenterTrendingVideos(params: {
  apifyToken: string;
  cookies: string;
  videosCountry: string; // e.g. "KR"
  videosPeriod: "7" | "30"; // actor input: "7" | "30"
  videosSortBy: TiktokCreativeCenterTrendingVideosSortBy;
  limit?: number; // page size
  page?: number;
}) {
  const { apifyToken, cookies, videosCountry, videosPeriod, videosSortBy, limit = 20, page = 1 } = params;
  const client = new ApifyClient({ token: apifyToken });

  // Actor ID: doliz/tiktok-creative-center-scraper
  // target: user input 기준으로 "trending_videos" 사용
  const input: Record<string, unknown> = {
    cookies,
    target: "trending_videos",
    // actor input에 종종 포함되는 공통 플래그들(고정값)
    hashtags_new_to_top_100: false,
    popular_approved_for_business_use: false,
    popular_new_to_top_100: false,
    videos_country: videosCountry,
    videos_period: videosPeriod,
    videos_page: page,
    videos_limit: limit,
    // 문서/버전 차이 대비: sort_by / order_by 둘 다 세팅
    videos_sort_by: videosSortBy,
    videos_order_by: videosSortBy,
  };

  const run = await client.actor("doliz/tiktok-creative-center-scraper").call(input);
  const { items } = await client.dataset(run.defaultDatasetId).listItems({ limit: 50 });
  return items as TiktokCreativeCenterTrendingVideosDatasetItem[];
}

export type TiktokCreativeCenterTopAdsDashboardSortBy =
  | "impression"
  | "like"
  | "play_6s_rate"
  | "play_2s_rate";

export type TiktokCreativeCenterTopAdsDashboardMaterial = {
  ad_title?: string;
  ctr?: number;
  like?: number;
  objective_key?: string;
  video_info?: {
    cover?: string;
    video_url?: Record<string, string>;
  };
};

export type TiktokCreativeCenterTopAdsDashboardDatasetItem = {
  code?: number;
  msg?: string;
  request_id?: string;
  data?: {
    materials?: TiktokCreativeCenterTopAdsDashboardMaterial[];
    pagination?: {
      has_more?: boolean;
      page?: number;
      size?: number;
      total_count?: number;
    };
  };
};

export async function runTiktokCreativeCenterTopAdsDashboard(params: {
  apifyToken: string;
  cookies: string;
  dashboardPeriod: "7" | "30" | "180";
  dashboardSortBy: TiktokCreativeCenterTopAdsDashboardSortBy;
  dashboardRegion?: string[]; // e.g. ["KR"]
  dashboardIndustry?: string[]; // e.g. ["14103000000"]
  limit?: number;
  page?: number;
}) {
  const {
    apifyToken,
    cookies,
    dashboardPeriod,
    dashboardSortBy,
    dashboardRegion,
    dashboardIndustry,
    limit = 20,
    page = 1,
  } = params;

  const client = new ApifyClient({ token: apifyToken });

  // Actor ID: doliz/tiktok-creative-center-scraper
  const input: Record<string, unknown> = {
    cookies,
    target: "top_ads_dashboard",
    hashtags_new_to_top_100: false,
    popular_approved_for_business_use: false,
    popular_new_to_top_100: false,

    dashboard_period: dashboardPeriod,
    dashboard_sort_by: dashboardSortBy,
    dashboard_page: page,
    dashboard_limit: limit,

    ...(Array.isArray(dashboardRegion) && dashboardRegion.length ? { dashboard_region: dashboardRegion } : {}),
    ...(Array.isArray(dashboardIndustry) && dashboardIndustry.length ? { dashboard_industry: dashboardIndustry } : {}),
  };

  const run = await client.actor("doliz/tiktok-creative-center-scraper").call(input);
  const { items } = await client.dataset(run.defaultDatasetId).listItems({ limit: 50 });
  return items as TiktokCreativeCenterTopAdsDashboardDatasetItem[];
}
