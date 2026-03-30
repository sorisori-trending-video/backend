/**
 * 썸네일 + 제품 이미지를 Sorisori Image Generations로 합성합니다.
 * 첫 번째 이미지 = 원본 썸네일, 그 이후 이미지들 = 제품 참고 이미지들.
 */

import { inferLanguageFromProductDescription } from "../utils/productDescriptionLanguage";

export type CompositeResult = { compositeBase64: string; mimeType: string; isComposite: boolean } | null;

/**
 * 썸네일 이미지 URL과 제품 이미지(base64)를 받아, 동일 구도·스타일로 제품이 들어간 합성 이미지를 생성합니다.
 * Sorisori API 키가 없으면 null을 반환합니다.
 * API 실패 시 썸네일을 그대로 반환해 레퍼런스 프레임으로 사용할 수 있게 합니다.
 */
export async function compositeThumbnailWithProduct(params: {
  thumbnailImageUrl: string;
  productImages: Array<{
    base64: string;
    mimeType?: string;
    fileName?: string;
  }>;
  /** 브랜드 로고 이미지 (선택, 1장). 원본 썸네일의 기존 로고를 제거/교체하는 레퍼런스 */
  brandLogoImage?: {
    base64: string;
    mimeType?: string | null;
    fileName?: string | null;
  } | null;
  apiKey?: string;
  baseUrl?: string;
  aspectRatio?: string;
  /** 제품명·간단 설명. 한국어 → 합성 인물 동양인 힌트, 영어 → 서양인 힌트 (비우면 썸네일 기준 유지) */
  productDescription?: string | null;
}): Promise<CompositeResult> {
  const {
    thumbnailImageUrl,
    productImages,
    brandLogoImage,
    apiKey,
    baseUrl,
    aspectRatio = "9:16",
    productDescription,
  } = params;

  const normalizedAspectRatio =
    aspectRatio === "16:9" || aspectRatio === "1:1" || aspectRatio === "3:4" || aspectRatio === "4:3" ? aspectRatio : "9:16";
  const key = apiKey || (typeof process !== "undefined" && process.env?.SORISORI_API_KEY) || "";
  const apiBase = (baseUrl || (typeof process !== "undefined" && process.env?.SORISORI_API_BASE) || "https://api2.sorisori.ai").replace(
    /\/+$/,
    ""
  );

  if (!key.trim()) {
    return null;
  }

  if (!thumbnailImageUrl?.trim() || !Array.isArray(productImages) || productImages.length === 0) {
    return null;
  }

  let thumbnailBase64: string;
  let thumbnailMime = "image/jpeg";
  try {
    const res = await fetch(thumbnailImageUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "image/*",
      },
      redirect: "follow",
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    thumbnailBase64 = buf.toString("base64");
    const ct = res.headers.get("content-type") || "";
    if (ct.includes("png")) thumbnailMime = "image/png";
    else if (ct.includes("webp")) thumbnailMime = "image/webp";
  } catch {
    return null;
  }

  const validProductImages = productImages.filter((it) => typeof it?.base64 === "string" && it.base64.trim());
  if (validProductImages.length === 0) {
    return null;
  }

  const validBrandLogoImage =
    brandLogoImage && typeof brandLogoImage.base64 === "string" && brandLogoImage.base64.trim()
      ? {
          base64: brandLogoImage.base64.trim(),
          mimeType: brandLogoImage.mimeType ?? undefined,
          fileName: brandLogoImage.fileName ?? undefined,
        }
      : undefined;

  const descLang = inferLanguageFromProductDescription(productDescription);
  const presenterEthnicityLines =
    descLang === "ko"
      ? [
          "PRESENTER ETHNICITY (user product description is in Korean): The regenerated person must clearly read as East Asian — natural East Asian facial structure, features, and skin tone typical of Korean / East Asian beauty and advertising. Do not output a Western- or Caucasian-presenting model.",
        ]
      : descLang === "en"
        ? [
            "PRESENTER ETHNICITY (user product description is in English): The regenerated person must clearly read as Western — European, North American, or other typically Western-market facial features and skin tone. Do not default to East Asian appearance.",
          ]
        : [
            "PRESENTER ETHNICITY (no language hint from user): Keep a similar broad age and gender presentation as the base scene. The face must still be a new individual; approximate the base image's apparent ethnicity at a coarse level if appropriate.",
          ];

  // Nano Banana 2는 "이미지 편집 + 참조"에 맞춰 역할을 나눠 쓰는 편이 안정적입니다.
  // 주의: "같은 표정/각도 유지"를 얼굴 픽셀 보존으로 해석하면 정체성이 고정되기 쉬워,
  // 포즈·구도는 유지하되 얼굴은 "완전 재생성"으로만 서술합니다.
  const hasBrandLogo = Boolean(validBrandLogoImage);
  const productDescriptionBlock = productDescription?.trim()
    ? `\n\nUSER PRODUCT DESCRIPTION (use for subject understanding only):\n${productDescription.trim()}`
    : "";

  const promptText = [
    "Image editing with multiple references (Sorisori / Nano Banana 2).",
    "",
    "INPUT ROLES:",
    "- The FIRST uploaded image is the BASE SCENE to edit. Keep its layout, background, lighting direction, camera angle, crop, and overall composition.",
    "- The uploaded product reference images (all images except FIRST and the optional brand logo image) are PRODUCT OBJECT REFERENCES ONLY. Use them for product shape, color, material, label, packaging, and branding. Do NOT copy any face, skin, or hair from those product images into the person.",
    ...(hasBrandLogo
      ? [
          "- The LAST uploaded image is a BRAND LOGO REFERENCE ONLY. Use it ONLY to reproduce the exact brand wordmark/graphic. Do NOT invent new logos or add extra text beyond the logo reference.",
        ]
      : []),
    ...(productDescriptionBlock ? [productDescriptionBlock.trim()] : []),
    "",
    "TASK 1 — REPLACE PRODUCT:",
    "Replace only the product held or shown in the base scene with the product from the object reference images. Match the product accurately to the references.",
    "",
    ...(hasBrandLogo
      ? [
          "TASK 2 — REPLACE BRAND LOGO:",
          "Remove any existing brand logos / wordmarks / watermarks that are visible on the product area in the base scene.",
          "Then place the uploaded brand logo (LAST image) to replace the old one.",
          "Match the uploaded brand logo exactly in shape, typography, colors, and aspect ratio.",
          "Keep the logo positioned and scaled to visually match the original logo location on the product.",
          "Do not invent additional logos or extra brand text that is not present in the uploaded brand logo reference.",
        ]
      : [
          "TASK 2 — DO NOT MODIFY LOGOS (no brand logo reference provided):",
          "Keep all existing logos/wordmarks/watermarks in the base scene unchanged.",
        ]),
    "",
    "TASK 3 — REPLACE FACE (only if a person is visible in the base image):",
    ...presenterEthnicityLines,
    "Redraw the entire face region from scratch as a NEW fictional person.",
    "The new person must not be recognizable as the same individual as in the base image (different bone structure, eyes, nose, mouth, brows, cheeks, jaw, hairline, and hairstyle).",
    "The facial identity must be clearly different from the base image while following the presenter ethnicity rule above.",
    "Keep the head pose (yaw/tilt) and general mood (e.g. still smiling vs neutral) similar to the base image, but all facial features must be newly generated, not copied or matched to the base face.",
    "Do not perform identity-preserving retouching on the face. No face clone, no 'same model' result.",
    "",
    "TASK 4 — DO NOT CHANGE:",
    "Hands (unless needed to hold the new product naturally), body pose, clothing, background, props (except the product), lighting style, and aspect ratio of the scene — except the face, product, and (when provided) brand logo as specified above.",
    "",
    "OUTPUT: One photorealistic edited image that looks like the same shoot and set, with the new product, the brand logo replaced (when provided), and a clearly different person's face.",
  ].filter(Boolean).join("\n");

  try {
    const thumbnailBuf = Buffer.from(thumbnailBase64, "base64");
    const thumbnailExt = thumbnailMime.includes("png") ? "png" : thumbnailMime.includes("webp") ? "webp" : "jpg";

    const form = new FormData();
    form.append("prompt", promptText);
    form.append("label", "");
    form.append("aspectRatio", normalizedAspectRatio);
    form.append("numImages", "1");
    form.append("imageFiles", new Blob([thumbnailBuf], { type: thumbnailMime }), `thumbnail.${thumbnailExt}`);
    validProductImages.forEach((productImage, idx) => {
      const mimeType = productImage.mimeType?.trim() || "image/jpeg";
      const productBuf = Buffer.from(productImage.base64, "base64");
      const productExt = mimeType.includes("png") ? "png" : mimeType.includes("webp") ? "webp" : "jpg";
      const fileName = productImage.fileName?.trim() || `product-${idx + 1}.${productExt}`;
      form.append("imageFiles", new Blob([productBuf], { type: mimeType }), fileName);
    });

    if (validBrandLogoImage?.base64) {
      const logoMimeType = validBrandLogoImage.mimeType?.trim() || "image/png";
      const logoBuf = Buffer.from(validBrandLogoImage.base64, "base64");
      const logoExt = logoMimeType.includes("png") ? "png" : logoMimeType.includes("webp") ? "webp" : "jpg";
      const fileName = validBrandLogoImage.fileName?.trim() || `brand-logo.${logoExt}`;
      form.append("imageFiles", new Blob([logoBuf], { type: logoMimeType }), fileName);
    }

    const upstream = await fetch(`${apiBase}/api/v1/image/generations`, {
      method: "POST",
      headers: {
        accept: "*/*",
        "X-API-KEY": key,
      },
      body: form,
    });

    if (!upstream.ok) {
      return {
        compositeBase64: thumbnailBase64,
        mimeType: thumbnailMime,
        isComposite: false,
      };
    }

    const payload = (await upstream.json().catch(() => null)) as
      | {
          data?: {
            outputUrl?: string | null;
          };
        }
      | null;
    const outputUrl = typeof payload?.data?.outputUrl === "string" ? payload.data.outputUrl.trim() : "";
    if (!outputUrl) {
      return {
        compositeBase64: thumbnailBase64,
        mimeType: thumbnailMime,
        isComposite: false,
      };
    }

    const imageRes = await fetch(outputUrl, {
      headers: {
        Accept: "image/*",
      },
      redirect: "follow",
    });
    if (!imageRes.ok) {
      return {
        compositeBase64: thumbnailBase64,
        mimeType: thumbnailMime,
        isComposite: false,
      };
    }

    const imageBuf = Buffer.from(await imageRes.arrayBuffer());
    const outputMime = imageRes.headers.get("content-type") || "image/png";
    const mimeType = outputMime.includes("png") ? "image/png" : outputMime.includes("webp") ? "image/webp" : "image/jpeg";

    return {
      compositeBase64: imageBuf.toString("base64"),
      mimeType,
      isComposite: true,
    };
  } catch {
    return {
      compositeBase64: thumbnailBase64,
      mimeType: thumbnailMime,
      isComposite: false,
    };
  }
}
