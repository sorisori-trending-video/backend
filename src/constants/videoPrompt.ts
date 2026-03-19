/**
 * Kling-v3 등 단편 영상 생성용 고정 프롬프트 템플릿.
 * 참고 TikTok 영상 느낌/포맷을 따르되, 이미지가 있으면 해당 제품 광고 형식으로 구체화한다.
 */

/** 이미지가 있을 때: 제품 이미지를 기준으로 영상 지시 (제품 광고 형식) */
export const VIDEO_REFERENCE_IMAGE_INSTRUCTIONS = `Reference image (제공될 이미지):
- 이미지는 제품 상세 페이지나 참고 구도일 수 있음. 이미지에서 다음만 파악할 것:
  - 제품의 외형, 비율, 소재, 구조, 핵심 시각적 특징
- 다음은 보이거나 재현하지 말 것:
  - 웹페이지 레이아웃, UI 요소, 마케팅 텍스트 블록
  - 가격표, 아이콘, 스크린샷
  - 페이지/스크린샷 스타일의 구도
- 제품 자체가 참고 이미지에 있으면, 그 제품을 현실적인 단일 물건으로 장면에 재현할 것.
- 비율·색상·디자인을 정확히 유지하고, 인쇄된 문구는 선명·정확·왜곡 없이.
- 잘리거나 가려진 부분은 자연스럽고 현실적으로 보완.
- 결과물은 세로형 숏폼 소셜 영상에 최적화하고, 소리 없이도 내용이 전달되도록 할 것.`;

/** 이미지 없을 때: 참고 영상 스타일만 따르는 일반 지시 */
export const VIDEO_REFERENCE_VIDEO_ONLY = `- 참고 영상의 톤, 훅, 편집 리듬, 구도 스타일을 최대한 그대로 따를 것.
- 세로형 숏폼에 맞춰 소리 없이도 전달되도록 구체적으로 서술할 것.`;

/** 스토리보드/썸네일 이미지가 있을 때: 실제 화면을 보고 프롬프트 작성하라는 지시 */
export const VIDEO_REFERENCE_WITH_VISUAL = `You are looking at reference video frame(s) (thumbnail or storyboard keyframes).
- Describe exactly what you see: composition, subject position, lighting, colors, camera angle, mood.
- Write a video prompt that will produce a short-form video matching this visual style, pacing and format.
- Keep the same framing and feel. Be specific and visual.`;

/** 공통 포맷/제약 (Kling-v3 등) */
export const VIDEO_FORMAT_RULES = `Format (공통):
- 세로 숏폼 소셜 미디어용 (9:16 등).
- 소리 없이도 시각만으로 이해 가능하게.
- 짧고 임팩트 있는 스토리텔링.
- Language: English. Any on-screen text, captions, or speech in the video must be in English. The prompt itself must be written in English.
- Kling-v3에 넣을 수 있도록, 장면·동작·분위기를 구체적인 영어 문장으로 작성할 것.`;

/** 기본 스타일: 바이럴/트렌디 TikTok 느낌 (참고 영상이 대부분 이에 가깝다고 가정) */
export const VIDEO_STYLE_VIRAL = `Desired video style (영상 스타일):
- Highly engaging social media viral style, fast-paced editing, trendy transitions, vibrant colors.
- Bright, high-contrast lighting; quick cuts and dynamic framing; immediate visual hook.
- Clear product/benefit demonstration in the first moment; bold, fun, shareable tone.
- Native to modern short-form platforms (TikTok, Reels). Avoid slow cinematic or luxury calmness; avoid long static shots.
- All on-screen text, captions, and speech in the video must be in English.`;

/** 영상 프롬프트 생성 시 LLM에 주는 시스템 지시 (고정) */
export const VIDEO_PROMPT_SYSTEM = `You are an expert video prompt writer for AI video generation (Kling-v3, Sora). Your output will be used directly as the "prompt" parameter.

Rules:
1. Output a single, concrete video prompt in English only (2–6 sentences). No preamble, no "Prompt:", no bullet list—just the prompt text.
2. The prompt must describe: scene, subject, camera movement, lighting, mood, and pacing so that the AI can generate a matching short-form vertical video.
3. The video content must be in English: any on-screen text, captions, titles, or speech described in the prompt should be in English. Default language for the generated video is English.
4. Match the reference TikTok video's feel (tone, hook, editing rhythm) and format. If a product/reference image will be used, the video should advertise that product in the same style.
5. Optimize for the specified duration (seconds) and aspect ratio. Be specific and visual.`;
