export function pickTrendingTopN(items: any[], topN: number) {
  const now = new Date();

  function parseKstDatetime(s?: string | null): Date | null {
    if (!s) return null;
    const iso = s.replace(" ", "T") + "+09:00";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function daysBetween(a: Date, b: Date) {
    return (a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24);
  }

  function expDecay(days: number, halfLifeDays: number) {
    return Math.exp(-Math.max(0, days) / halfLifeDays);
  }

  // ⭐ 캠페인 중복 제거
  const byCollation = new Map<string, any>();

  for (const it of items) {
    const key = String(it?.collation_id ?? it?.ad_archive_id ?? Math.random());
    const prev = byCollation.get(key);

    if (!prev || (it?.position ?? 9999) < (prev?.position ?? 9999)) {
      byCollation.set(key, it);
    }
  }

  const uniq = Array.from(byCollation.values());
  const N = Math.max(uniq.length, 1);

  const scored = uniq.map((it) => {
    const position = Number(it?.position ?? 9999);

    const baseRank =
      1 - Math.min(1, Math.max(0, (position - 1) / Math.max(1, N - 1)));

    const endD = parseKstDatetime(it?.end_date_formatted);
    const daysSinceEnd = endD
      ? Math.max(0, daysBetween(now, endD))
      : 999;

    const recency = expDecay(daysSinceEnd, 2);

    const collationCount = Number(it?.collation_count ?? 0);
    const adsCount = Number(it?.ads_count ?? 0);
    const platformCount = Array.isArray(it?.publisher_platform)
      ? it.publisher_platform.length
      : 0;

    const scale =
      Math.log1p(collationCount) +
      Math.log1p(adsCount) +
      0.3 * platformCount;

    const pageInfo =
      it?.advertiser?.ad_library_page_info?.page_info ?? {};

    const likes = Number(pageInfo?.likes ?? 0);
    const igFollowers = Number(pageInfo?.ig_followers ?? 0);

    const verifiedBonus = pageInfo?.page_verification ? 0.15 : 0;

    const brand =
      0.5 * Math.log1p(igFollowers) +
      0.5 * Math.log1p(likes) +
      verifiedBonus;

    const snap = it?.snapshot ?? {};
    const branded = snap?.branded_content ?? null;

    // 협찬(branded content)인 경우 감점 적용
    const brandedPenalty =
      branded?.page_name &&
      snap?.page_name &&
      branded.page_name !== snap.page_name
        ? -0.15
        : 0;

    const score =
      0.55 * baseRank +
      0.25 * recency +
      0.12 * scale +
      0.08 * brand +
      brandedPenalty;

    return { it, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const n = Math.max(0, Math.floor(topN));
  return scored.slice(0, n).map((x) => x.it);
}

export function pickTrendingOne(items: any[]) {
  return pickTrendingTopN(items, 1)[0] ?? null;
}
