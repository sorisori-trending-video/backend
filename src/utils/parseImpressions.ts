export function parseImpressionsText(text: unknown): number | null {
  if (!text) return null;
  const norm = String(text).replaceAll(",", "").trim();

  const parseOne = (s: string): number | null => {
    const t = s.trim().toUpperCase();
    const m = t.match(/^(\d+(\.\d+)?)([KM])?$/);
    if (!m) return null;
    let v = Number(m[1]);
    if (m[3] === "K") v *= 1_000;
    if (m[3] === "M") v *= 1_000_000;
    return v;
  };

  const parts = norm.split(/[-–—]/).map(x => x.trim()).filter(Boolean);
  if (parts.length === 1) return parseOne(parts[0]);

  const a = parseOne(parts[0]);
  const b = parseOne(parts[1]);
  if (a == null || b == null) return null;
  return (a + b) / 2;
}
