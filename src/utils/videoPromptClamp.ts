/** Sorisori POST /api/v1/video/generations — prompt 길이 제한 */
export const SORISORI_VIDEO_PROMPT_MAX_CHARS = 2500;

/**
 * Gemini가 반환하는 프롬프트 상한 (클라이언트에서 접미사 붙일 여유).
 * Sorisori 2500자 제한을 넘기지 않도록 본문만 생성할 때 사용.
 */
export const GEMINI_VIDEO_PROMPT_RETURN_MAX_CHARS = 2200;

/**
 * 영상 생성 API에 넣을 프롬프트를 Sorisori 제한(문자 수) 이하로 맞춥니다.
 * 가능하면 문장/줄 경계에서 자릅니다.
 */
export function clampVideoPromptToSorisoriLimit(raw: string, max: number = SORISORI_VIDEO_PROMPT_MAX_CHARS): string {
  const compact = raw
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (compact.length <= max) return compact;

  const sliced = compact.slice(0, max);
  const minCut = Math.max(0, max - 600);
  const cutCandidates = [sliced.lastIndexOf("\n"), sliced.lastIndexOf(". "), sliced.lastIndexOf("! "), sliced.lastIndexOf("? ")];
  const cutIndex = Math.max(...cutCandidates);
  const safe = cutIndex >= minCut ? sliced.slice(0, cutIndex + 1).trim() : sliced.trim();
  return safe.slice(0, max).trim();
}
