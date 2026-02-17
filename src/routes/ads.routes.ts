import { Router } from "express";
import {
  getImageProxy,
  getTopAds,
  getTiktokCreativeCenterTopAdsDashboard,
  getTiktokCreativeCenterTrendingVideos,
  postTiktokScraper,
  postTiktokTrending,
} from "../controllers/ads.controller";

const router = Router();
router.get("/top", getTopAds);
router.get("/image-proxy", getImageProxy);
router.post("/tiktok", postTiktokTrending);
router.post("/tiktok-scraper", postTiktokScraper);
router.get("/tiktok-creative-center/trending-videos", getTiktokCreativeCenterTrendingVideos);
router.get("/tiktok-creative-center/top-ads-dashboard", getTiktokCreativeCenterTopAdsDashboard);

export default router;
