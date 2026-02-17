export function sanitizeUrl(raw: string): string {
  const u = new URL(raw);
  // 빈 값 제거
  for (const [k, v] of u.searchParams.entries()) {
    if (v === "") u.searchParams.delete(k);
  }
  return u.toString();
}