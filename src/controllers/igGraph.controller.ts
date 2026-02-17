import { ENV } from "../config/env";
import {
  fetchTopMediaByHashtag,
  findHashtagId,
  rankIgTopMedia,
} from "../services/igGraph.service";

export async function getTopHashtagMedia(req: any, res: any) {
  const hashtagRaw = String(req.query.hashtag || req.query.q || "").trim();
  const hashtag = hashtagRaw.replace(/^#/, "");
  const limitRaw = Number(req.query.limit ?? 20);
  const limit = Number.isFinite(limitRaw) ? Math.min(50, Math.max(1, Math.floor(limitRaw))) : 20;

  if (!hashtag) {
    return res.status(400).json({ error: "해시태그를 ?hashtag= 또는 ?q= 로 넣어주세요." });
  }

  if (!ENV.IG_GRAPH_ACCESS_TOKEN || !ENV.IG_USER_ID) {
    return res.status(500).json({
      error: "서버에 IG_GRAPH_ACCESS_TOKEN 또는 IG_USER_ID가 설정되지 않았습니다.",
    });
  }

  // NOTE:
  // IG Hashtag API(top_media)는 graph.facebook.com 기반 Instagram Platform(=Facebook Login) 토큰이 필요합니다.
  // 만약 IG_GRAPH_ACCESS_TOKEN이 IG/IGQVJ로 시작하는 Basic Display 계열 토큰이면
  // "Cannot parse access token"이 자주 발생합니다. (graph.instagram.com 토큰을 graph.facebook.com에 넣은 케이스)
  const tokenPrefix = ENV.IG_GRAPH_ACCESS_TOKEN.slice(0, 8);
  const tokenLooksLikeBasicDisplay = /^IG/i.test(ENV.IG_GRAPH_ACCESS_TOKEN);

  try {
    const hashtagId = await findHashtagId({
      accessToken: ENV.IG_GRAPH_ACCESS_TOKEN,
      igUserId: ENV.IG_USER_ID,
      hashtagQuery: hashtag,
    });

    const topMedia = await fetchTopMediaByHashtag({
      accessToken: ENV.IG_GRAPH_ACCESS_TOKEN,
      igUserId: ENV.IG_USER_ID,
      hashtagId,
      limit,
    });

    const ranked = rankIgTopMedia(topMedia).slice(0, limit);

    return res.json({
      hashtag,
      hashtagId,
      count: ranked.length,
      items: ranked,
    });
  } catch (e: any) {
    const msg = e?.message || "Instagram Graph fetch failed";
    const hint =
      tokenLooksLikeBasicDisplay &&
      (msg.includes("Cannot parse access token") || msg.includes("Invalid OAuth access token"))
        ? "힌트: IG_GRAPH_ACCESS_TOKEN이 Basic Display(IG/IGQVJ...) 토큰처럼 보입니다. 이 엔드포인트는 graph.facebook.com용 Facebook User/Page access token(보통 EAAG... 형태)이 필요합니다."
        : undefined;

    return res.status(500).json({
      error: msg,
      ...(hint ? { hint, tokenPrefix } : {}),
    });
  }
}
