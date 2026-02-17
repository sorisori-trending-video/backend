import { Router } from "express";
import { getTopHashtagMedia } from "../controllers/igGraph.controller";

const router = Router();

router.get("/top", getTopHashtagMedia);

export default router;
