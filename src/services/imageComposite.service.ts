/**
 * 썸네일 + 제품 이미지를 Sorisori Image Generations로 합성합니다.
 * 첫 번째 이미지 = 원본 썸네일, 그 이후 이미지들 = 제품 참고 이미지들.
 */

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
  apiKey?: string;
  baseUrl?: string;
  aspectRatio?: string;
}): Promise<CompositeResult> {
  const {
    thumbnailImageUrl,
    productImages,
    apiKey,
    baseUrl,
    aspectRatio = "9:16",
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

  const promptText =
    "Use the first image as the base thumbnail. Replace the product shown in the first image with the product from the additional reference images. Preserve the original composition, scene, framing, lighting, and camera angle from the first image, and use the additional images as product references for appearance, color, material, label, and details.";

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
