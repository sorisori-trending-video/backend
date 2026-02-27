import express from "express";
import cors from "cors";
import adsRoutes from "./routes/ads.routes";
import igGraphRoutes from "./routes/igGraph.routes";
import { ENV } from "./config/env";

const app = express();

app.use(cors());
app.use(express.json({ limit: "12mb" })); // 이미지 base64 업로드용 (sorisori image-to-video 최대 10MB)

app.get("/health", (_, res) => res.json({ ok: true }));
app.get("/api/health", (_, res) => res.json({ ok: true })); // CloudFront api/* 테스트용
app.use("/api/ads", adsRoutes);
app.use("/api/ig-graph", igGraphRoutes);

app.listen(ENV.PORT, () => {
  console.log(`Backend listening on http://localhost:${ENV.PORT}`);
});
