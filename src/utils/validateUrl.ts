export function validateAdLibraryUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const hostOk = u.hostname === "www.facebook.com" || u.hostname === "facebook.com";
    const pathOk = u.pathname.startsWith("/ads/library/");
    return hostOk && pathOk;
  } catch {
    return false;
  }
}