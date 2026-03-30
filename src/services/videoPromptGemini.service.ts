/**
 * Gemini로 영상 프롬프트 생성.
 * 원본 영상(또는 키프레임) + 합성 썸네일 이미지를 Gemini에 보내
 * 구도·조명·색·각도·무드에 맞는 숏폼 영상 프롬프트를 생성한다.
 */

import { GoogleGenAI, createPartFromBase64, createPartFromText } from "@google/genai";
import { extractKeyframesFromVideo } from "./storyboard.service";
import { inferLanguageFromProductDescription } from "../utils/productDescriptionLanguage";
import { GEMINI_VIDEO_PROMPT_RETURN_MAX_CHARS } from "../utils/videoPromptClamp";

const MAX_VIDEO_BYTES = 18 * 1024 * 1024; // 18MB (Gemini 인라인 한도 여유)

export type GenerateVideoPromptFromGeminiParams = {
  /** 원본 참고 영상 URL (있으면 영상 또는 키프레임 전달) */
  videoUrl?: string | null;
  /** 합성된 썸네일 이미지 base64 (1단계에서 생성한 이미지) */
  compositeImageBase64: string;
  compositeImageMimeType?: string;
  /** 영상 총 길이(초). 샷 길이 분배에 사용 */
  seconds?: number;
  /** 사용자 입력: 제품명·간단한 설명. 원본 영상과 비슷하게 만들고 이 설명을 바탕으로 대본 작성 */
  productDescription?: string | null;
  apiKey: string;
};

/**
 * Gemini에 원본 영상(또는 키프레임) + 합성 썸네일을 보내 영상 프롬프트 한 개 생성.
 */
export async function generateVideoPromptFromGemini(
  params: GenerateVideoPromptFromGeminiParams
): Promise<string> {
  const {
    videoUrl,
    compositeImageBase64,
    compositeImageMimeType = "image/png",
    seconds = 5,
    productDescription,
    apiKey,
  } = params;

  if (!apiKey.trim()) {
    throw new Error("GOOGLE_GENAI_API_KEY가 필요합니다.");
  }
  if (!compositeImageBase64?.trim()) {
    throw new Error("합성 썸네일 이미지(compositeImageBase64)가 필요합니다.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const parts: Array<ReturnType<typeof createPartFromBase64> | ReturnType<typeof createPartFromText>> = [];

  // 1) 원본 영상 또는 키프레임
  const videoUrlStr = typeof videoUrl === "string" ? videoUrl.trim() : "";
  if (videoUrlStr && videoUrlStr.startsWith("http")) {
    try {
      const res = await fetch(videoUrlStr, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "*/*",
        },
        redirect: "follow",
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length <= MAX_VIDEO_BYTES) {
          parts.push(createPartFromBase64(buf.toString("base64"), "video/mp4"));
        } else {
          const { framesBase64 } = await extractKeyframesFromVideo({
            videoUrl: videoUrlStr,
            maxFrames: 5,
            intervalSeconds: 2,
          });
          for (const data of framesBase64) {
            parts.push(createPartFromBase64(data, "image/jpeg"));
          }
        }
      }
    } catch {
      try {
        const { framesBase64 } = await extractKeyframesFromVideo({
          videoUrl: videoUrlStr,
          maxFrames: 5,
          intervalSeconds: 2,
        });
        for (const data of framesBase64) {
          parts.push(createPartFromBase64(data, "image/jpeg"));
        }
      } catch {
        // 영상/키프레임 없이 합성 이미지만으로 진행
      }
    }
  }

  // 2) 합성 썸네일 이미지
  const imgMime = compositeImageMimeType.includes("png")
    ? "image/png"
    : compositeImageMimeType.includes("webp")
      ? "image/webp"
      : "image/jpeg";
  parts.push(createPartFromBase64(compositeImageBase64, imgMime));

  // 3) 지시문 — [SUBJECT]/[ACTION]/[MOTION]/[CAMERA]/[ENVIRONMENT]/[LIGHTING]/[AUDIO] 구조 + Shot N (Xs): 형식
  const totalSeconds = Math.max(3, Math.min(60, Number(seconds) || 5));
  const endingHoldSeconds = totalSeconds <= 5 ? "0.5 to 0.8 seconds" : "0.8 to 1.2 seconds";
  const dialogueFinishWindow = totalSeconds <= 8 ? "60% to 75%" : "65% to 80%";
  const descriptionBlock = productDescription?.trim()
    ? `\n\nProduct description (use for subject and script/dialogue):\n${productDescription.trim()}`
    : "";

  const scriptLangFromDescription = inferLanguageFromProductDescription(productDescription);
  const scriptLanguageOverrideBlock =
    scriptLangFromDescription === "ko"
      ? `\n\nCRITICAL — Dialogue language from product description: The product description above is in Korean. Write ALL spoken dialogue and script lines in Korean only. Use the label "Dialogue (Korean):" for every dialogue shot. Do not use English dialogue. This rule overrides detecting the reference video's spoken language. The "Speaking style: ..." line should describe Korean delivery (e.g. 톤, 속도, 분위기) in English or Korean as needed, but quoted dialogue must be Korean.`
      : scriptLangFromDescription === "en"
        ? `\n\nCRITICAL — Dialogue language from product description: The product description above is in English (or Latin script). Write ALL spoken dialogue and script lines in English only. Use the label "Dialogue (English):" for every dialogue shot. Do not use Korean dialogue. This rule overrides detecting the reference video's spoken language.`
        : "";

  const instruction = `You are given (1) the original reference video (or keyframe images from it) and (2) a composite thumbnail image for the product. The reference may be longer (e.g. 30s) but the OUTPUT video must be exactly ${totalSeconds} seconds. Distribute shots so the sum of shot durations equals ${totalSeconds}. Make the result as close to the reference as possible in composition, lighting, color, angle, mood, style, and pacing.

IMPORTANT — Product / garment is the SOURCE OF TRUTH (highest priority): The composite thumbnail image (last still image in your input) shows the EXACT product or garment to feature — including apparel (tops, bottoms, dresses, outerwear, shoes, bags). Describe every shot so the video model reproduces THAT exact item only: same colors, patterns, prints, cut, silhouette, neckline, sleeve length, hem, fabric texture, buttons/zippers, and any visible logos or labels. If the product is worn clothing, the presenter must wear THIS garment only — not a similar outfit, not a generic "nice shirt," not the outfit from the reference TikTok if it differs. If the reference video shows a different product or different clothes, IGNORE the reference for product appearance; follow the composite image only. In shot descriptions, name concrete visible details from the composite (e.g. "navy cropped hoodie with white drawstrings", "beige trench with double-breasted buttons") so the video model cannot drift to a different SKU.

IMPORTANT — One continuous on-screen person (identity lock): If a human appears on camera (talking head, half-body, full-body, or mirror), it must be the SAME individual in every such shot — same face shape and features, same hair color/length/style, same skin tone, same apparent age and body type, same makeup level. Do not introduce a second model, a different face, or an implied "new presenter" after a cut. Hands-only or product-only shots are fine without describing a face, but when the face returns it must match earlier shots. Explicitly avoid language that suggests a different person ("another creator," "different host"). In Shot 1, briefly anchor the presenter's look from the composite; echo that same person in any later shot that shows them.

IMPORTANT — Single-prompt multi-shot optimization: This prompt will be used as ONE prompt in a video model, not a true multi-shot API. Therefore, write the shots in a way that makes shot boundaries extremely clear. Each "Shot N" line must represent one distinct shot with one main composition, one main action, and at most one camera move. Do not mix multiple camera setups, multiple locations, or multiple actions inside one shot. Each new shot line should imply a clear cut to the next shot.

IMPORTANT — Review format: If the reference video is in REVIEW format (e.g. product review, unboxing, testimonial, creator talking to camera about a product, showing product close-ups while speaking), you MUST output a prompt in the SAME review format: include a presenter/host or hands demonstrating the product, and shots that match review-style pacing (e.g. wide intro, product close-ups, talking head). If the reference has spoken dialogue/voiceover, include dialogue that introduces or explains the product (using the product description when provided). If the reference has NO spoken dialogue/voiceover, keep the review format but keep the generated prompt fully silent (no dialogue lines). Do not turn a review-style reference into a silent product-only clip.${descriptionBlock}${scriptLanguageOverrideBlock}

IMPORTANT — Natural ending for short videos: The generated video must feel complete and resolved, never abruptly cut off. Match the reference pacing and shot density as closely as possible while keeping the OUTPUT exactly ${totalSeconds} seconds long. In the final shot, all motion and dialogue must finish naturally before the end of the video. Reserve the final ${endingHoldSeconds} for a stable hold on the finished composition. Do not end during an ongoing gesture, camera move, sentence, turn, pickup, or transition. End on a clean final frame with settled camera, completed pose/action, and no unfinished motion.

IMPORTANT — Dialogue timing: Every line of dialogue must be short enough to be spoken comfortably within its shot duration. Write concise, natural spoken lines, not long copy. Match the reference speaker's speaking speed as closely as possible. If the reference delivery is fast, the generated dialogue should also be fast and compact, not slow or over-enunciated. Treat the speaking rate of the reference as the primary target. As a fallback rule of thumb, keep dialogue to about 2.5 to 4 spoken words per second for Korean and about 2.5 to 3.5 spoken words per second for English, unless the reference is clearly slower or faster. If a shot is very short, use a very short line or no dialogue. The final spoken line must finish before the final hold begins, and no dialogue may continue into the cut.

IMPORTANT — Dialogue must finish before the video ends: Plan the spoken script so that ALL dialogue is completed by about ${dialogueFinishWindow} of the total video runtime. After the final spoken line ends, leave a clearly silent visual finishing segment for the remaining time. For short-form outputs, the final shot must be completely silent by default. The safest structure is: all speaking happens before the last shot, and the final shot is visual-only with no dialogue at all. Only use dialogue in the final shot if absolutely unavoidable, and even then it must finish in the first quarter of that shot, followed by silence only.

CRITICAL — Silence lock from reference audio: First determine whether the reference contains intelligible human speech/voiceover. If the reference has no intelligible speech (music-only, ambient-only, text-only, silent, or unclear/muffled non-speech), generate a fully silent prompt: do not add any spoken lines, do not add "Dialogue (...):" lines, and do not add "Speaking style: ..." lines. Keep all shots visual-only and use optional SFX/ambient only if needed. Never invent dialogue when the reference has no speech.

IMPORTANT — Logo / watermark preservation: If the reference video contains any on-screen brand logo, watermark, creator tag, or end-card logo (often appears near the end), you MUST include the same kind of logo in the generated video. Do not invent a new brand/logo. Keep it consistent with the reference in: (1) graphic type (logo/watermark/end-card), (2) screen position (top-left/top-right/bottom-left/bottom-right), (3) approximate size relative to the frame, (4) opacity/transparency (fully visible vs semi-transparent), and (5) whether it fades in/out or is static. If the reference shows the logo only at the very end, include the logo only in the last 0.5–2 seconds (final shot) and keep it static during that segment.

IMPORTANT — Continuity and anchor frame: Shot 1 must begin from the composite thumbnail image or the closest live-action recreation of it. Maintain continuity of the same hero product (appearance locked to the composite image), label visibility, and product color across all shots. For environment, lighting, and camera style, follow the reference. The on-screen human subject must remain one consistent person (see identity lock above). If the hero product is apparel worn on body, wardrobe must match the composite garment exactly — do NOT carry over a different outfit from the reference video. The hero product must remain the same exact item throughout the full video.

IMPORTANT — Dialogue language matching: ${scriptLangFromDescription ? "A product description was provided; if (and only if) the reference contains speech, follow the CRITICAL dialogue language rule above (Korean vs English from the description). If the reference has no speech, generate no dialogue regardless of product description language." : 'Detect whether the reference contains speech first. If there is no speech, generate no dialogue. If speech exists, detect its language: English reference speech must produce English dialogue only with "Dialogue (English):"; Korean reference speech must produce Korean dialogue only with "Dialogue (Korean):". Do not translate an English-speaking reference into Korean dialogue, and do not translate a Korean-speaking reference into English dialogue, unless the reference itself is mixed-language.'}

IMPORTANT — Voice tone matching: If the reference includes speech or voiceover, match the speaker style as closely as possible in tone, cadence, pacing, speaking speed, emotional energy, confidence level, softness/brightness, intensity, pause pattern, conversational rhythm, sentence endings, intonation contour, and breath pattern. Match the same speaker persona from the reference as closely as possible: presenter type, apparent age range, gender presentation, attitude, polish level, creator-like vs announcer-like delivery, and casualness/formality. If the reference sounds calm, fast, excited, reassuring, casual, luxurious, playful, expert-like, persuasive, or slightly teasing, carry that same vocal feel into the generated dialogue style. ${scriptLangFromDescription ? "Use the dialogue language required by the product description (see CRITICAL rule above), while still matching the reference delivery style." : "Keep the language the same as the reference."} Do not describe a completely different speaker persona from the reference. Do not slow the delivery down compared with the reference unless the reference itself is slow.

For each shot, structure your thinking with (you may keep these inline in the shot line where natural):
- [SUBJECT] Who/what: appearance, material, state. Be specific.
- [ACTION + TIMELINE] What happens in what order.
- [MOTION] Movement intensity/speed/rhythm; use numbers or stages if possible.
- [CAMERA] Shot type + camera move: dolly, pan, tracking, orbit, handheld, etc.
- [ENVIRONMENT] Place, time, background elements and their relation.
- [LIGHTING + STYLE] Lighting, tone, color, look; e.g. "ad-style", "product demo".
- [OPTIONAL AUDIO] Dialogue, ambient, or SFX — only when needed.

Output format (English). Use exactly this style — each line starts with "Shot N (Xs):" then the description. For any shot that includes dialogue, add a short "Speaking style: ..." line immediately before the dialogue line.

Shot 1 (2s): Wide establishing shot of a modern bathroom counter. The product sits center frame, label facing camera. Camera slowly pushes in.
Shot 2 (3s): Macro close-up of the product texture: condensation droplets and glossy reflections. Camera does a slow right-to-left orbit, steady.
Shot 3 (3s): Hand picks up the product and sets it back down gently, perfectly aligned. Camera stays in medium close-up with subtle handheld realism.

Keep the product label, shape, and colors identical in every shot. Smooth transitions, realistic physics, crisp focus.

- If the reference is in REVIEW format (product review, unboxing, testimonial, creator explaining a product): output MUST stay in review format (presenter/host or hands + review-style shot flow). Add dialogue only when the reference itself contains spoken audio.
- ${scriptLangFromDescription ? "If (and only if) dialogue is allowed by reference speech, dialogue language is fixed by the product description (CRITICAL block above)." : "First detect whether the reference has speech. No speech => no dialogue. If speech exists, keep the same spoken language in the output (English->English, Korean->Korean)."}
- If the reference includes spoken audio, match the voice tone and speaking style as closely as possible: tone, cadence, pace, speaking speed, emotional energy, confidence, pause timing, conversational rhythm, sentence endings, intonation, and breath pattern. If the reference has no speech, omit voice-style instructions.
- If the reference speech is English, the "Speaking style: ..." line should describe the English-speaking delivery itself, for example: "fast casual English creator tone, upbeat and persuasive, short punchy pauses" or "soft polished English voice, calm expert cadence, gentle sentence endings".
- The "Speaking style: ..." line should explicitly describe the reference-like delivery in compact terms, for example: "fast casual Korean creator tone, bright and persuasive, short punchy pauses" or "soft luxurious voice, calm expert cadence, gentle sentence endings".
- Keep the same speaker persona as the reference whenever possible. Do not shift from a casual creator voice to an announcer voice, or from a youthful social tone to a formal commercial narrator tone, unless the reference itself does that.
- Total duration of all shots must equal ${totalSeconds} seconds. If the original is e.g. 30s and target is 10s, condense into fewer shots with the same style.
- Do not impose an artificial shot-count limit. Use as many shots as needed to best preserve the reference video's pacing, format, and cut structure within ${totalSeconds} seconds.
- Each shot must describe only one main composition, one main action, and at most one camera move.
- Use clear cut-based progression between shots. Do not write montage-like or blended instructions inside a single shot.
- Shot 1 should start from the composite thumbnail composition or its closest live-action match.
- Keep the same product label, shape, color, and exact garment/product appearance as the composite image in every shot. Do not switch to a different clothing item or product variant. Environment continuity may follow the reference; product appearance may NOT follow the reference if it conflicts with the composite.
- If a person is visible on camera in multiple shots, state explicitly that it is the same individual throughout (same face/hair as the composite); never describe a new or different presenter after a cut.
- Prefer simple, concrete shot language that a video model can execute reliably over abstract or overly cinematic wording.
- Every dialogue line must fit comfortably inside its shot duration. Keep spoken lines short and finish them early enough for natural breathing and shot completion, while preserving the reference speaker's speed.
- Match the reference speaking rate as closely as possible. Do not make the delivery slower than the original reference.
- As a fallback when speed is unclear, target about 2.5 to 4 spoken words per second for Korean and about 2.5 to 3.5 spoken words per second for English.
- If a shot is 2 seconds or shorter, prefer a very short phrase or no dialogue.
- Plan the script so that all dialogue is fully completed by about ${dialogueFinishWindow} of the full video runtime.
- Prioritize finishing all dialogue over matching long verbatim wording. If needed, shorten the line aggressively but keep the same meaning and tone.
- Put all essential dialogue before the final shot whenever possible.
- Do not put essential dialogue in the final shot unless the shot is long enough to finish very early and still hold in silence.
- After the final spoken line, leave a silent finishing segment with no more speech.
- Prefer the final shot to be silent. In short-form outputs, make the final shot silent by default.
- Final shot rule: no Dialogue line in the final shot unless absolutely unavoidable.
- If the final shot has dialogue, it must end in the first quarter of that shot.
- The final shot must fully resolve the action early enough to leave ${endingHoldSeconds} of steady end hold.
- The last line of dialogue, if any, must finish before the final hold begins.
- Avoid endings where the subject is still moving, the hand is still placing/picking up the product, the camera is still accelerating, the presenter is mid-sentence, or speech continues into the final frames.
- CRITICAL ending rule: the viewer must have enough silent visual time after the last spoken word to feel that the sentence is fully complete before the cut.
- Output only the shot list and the closing line(s). No preamble or extra labels.
- CRITICAL: Output the COMPLETE prompt. Do not stop mid-sentence or mid-shot. Include every shot and the final "Keep the product label..." line. Never truncate.

CRITICAL — Output length: Your entire response (the shot list only, no preamble) MUST be at most ${GEMINI_VIDEO_PROMPT_RETURN_MAX_CHARS} characters. If you are approaching the limit, shorten shot descriptions while keeping every shot line and the closing line; prefer concise wording over dropping shots.`;

  parts.push(createPartFromText(instruction));

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: parts,
    config: {
      maxOutputTokens: 8192,
      temperature: 0.6,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini가 빈 응답을 반환했습니다.");
  }
  return text;
}
