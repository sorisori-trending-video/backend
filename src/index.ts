import express from "express";
import cors from "cors";
import adsRoutes from "./routes/ads.routes";
import igGraphRoutes from "./routes/igGraph.routes";
import { ENV } from "./config/env";

const app = express();

app.use(cors());
app.use(express.json());

app.get("/health", (_, res) => res.json({ ok: true }));
app.use("/api/ads", adsRoutes);
app.use("/api/ig-graph", igGraphRoutes);

app.listen(ENV.PORT, () => {
  console.log(`Backend listening on http://localhost:${ENV.PORT}`);
});
