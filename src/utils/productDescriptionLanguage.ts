/**
 * 제품명·간단 설명 텍스트로 언어 힌트 추론.
 * - 한글 포함 → 한국어로 간주
 * - 한글 없고 라틴 문자 2글자 이상 → 영어로 간주
 * - 그 외 → null (규칙 미적용 / 기본 동작)
 */
export function inferLanguageFromProductDescription(text: string | null | undefined): "ko" | "en" | null {
  const t = typeof text === "string" ? text.trim() : "";
  if (!t) return null;
  if (/[\uAC00-\uD7AF]/.test(t)) return "ko";
  const latinCount = (t.match(/[A-Za-z]/g) || []).length;
  if (latinCount >= 2) return "en";
  return null;
}
