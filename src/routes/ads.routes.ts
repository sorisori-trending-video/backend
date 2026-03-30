import { Router } from "express";
import {
  getVideoGenerationById,
  getVideoGenerationContent,
  getImageProxy,
  getTopAds,
  postInstagramReelsScraper,
  getTiktokCreativeCenterTopAdsDashboard,
  getTiktokCreativeCenterTrendingVideos,
  postVideoGeneration,
  postTiktokScraper,
  postTiktokTrending,
  postGenerateVideoPrompt,
  postGenerateCompositeImage,
} from "../controllers/ads.controller";

const router = Router();
router.get("/top", getTopAds);
router.get("/image-proxy", getImageProxy);
router.post("/tiktok", postTiktokTrending);
router.post("/tiktok-scraper", postTiktokScraper);
router.post("/instagram-reels-scraper", postInstagramReelsScraper);
router.post("/generate-composite-image", postGenerateCompositeImage);
router.post("/generate-video-prompt", postGenerateVideoPrompt);
router.post("/video-generations", postVideoGeneration);
router.get("/video-generations/:videoGenerationId", getVideoGenerationById);
router.get("/video-generations/:videoGenerationId/content", getVideoGenerationContent);
router.get("/tiktok-creative-center/trending-videos", getTiktokCreativeCenterTrendingVideos);
router.get("/tiktok-creative-center/top-ads-dashboard", getTiktokCreativeCenterTopAdsDashboard);

export default router;
