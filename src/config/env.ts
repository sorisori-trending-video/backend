import dotenv from "dotenv";
dotenv.config();

function cleanEnvString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function cleanAccessToken(value: unknown): string {
  const raw = cleanEnvString(value);
  // 종종 환경변수에 "Bearer ..." 형태로 넣는 경우가 있어 방어적으로 제거합니다.
  return raw.replace(/^Bearer\s+/i, "");
}

export const ENV = {
  PORT: Number(process.env.PORT || 3001),
  APIFY_TOKEN: cleanEnvString(process.env.APIFY_TOKEN),
  TIKTOK_CREATIVE_CENTER_COOKIES: cleanEnvString(process.env.TIKTOK_CREATIVE_CENTER_COOKIES),
  IG_GRAPH_ACCESS_TOKEN: cleanAccessToken(process.env.IG_GRAPH_ACCESS_TOKEN),
  IG_USER_ID: cleanEnvString(process.env.IG_USER_ID),
  CACHE_TTL_SECONDS: Number(process.env.CACHE_TTL_SECONDS || 300),
  OPENAI_API_KEY: cleanEnvString(process.env.OPENAI_API_KEY),
  /** Google GenAI (Gemini) - 영상 프롬프트 생성용 (원본 영상 + 합성 썸네일 → 프롬프트) */
  GOOGLE_GENAI_API_KEY: cleanEnvString(process.env.GOOGLE_GENAI_API_KEY),
  SORISORI_API_BASE: cleanEnvString(process.env.SORISORI_API_BASE || "https://api2.sorisori.ai"),
  SORISORI_API_KEY: cleanEnvString(process.env.SORISORI_API_KEY),
};