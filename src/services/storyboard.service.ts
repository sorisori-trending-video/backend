import { exec } from "child_process";
import fs from "fs";
import path from "path";
import os from "os";
import { promisify } from "util";

const execAsync = promisify(exec);

const DEFAULT_MAX_FRAMES = 5;
const DEFAULT_INTERVAL_SECONDS = 2;

/**
 * 영상 URL에서 키프레임을 추출합니다 (FFmpeg 사용).
 * 스토리보드 기반 프롬프트 생성용.
 */
export async function extractKeyframesFromVideo(params: {
  videoUrl: string;
  maxFrames?: number;
  intervalSeconds?: number;
}): Promise<{ framesBase64: string[] }> {
  const { videoUrl, maxFrames = DEFAULT_MAX_FRAMES, intervalSeconds = DEFAULT_INTERVAL_SECONDS } = params;

  if (!videoUrl || typeof videoUrl !== "string" || !videoUrl.startsWith("http")) {
    return { framesBase64: [] };
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "storyboard-"));
  const videoPath = path.join(tempDir, "video.mp4");

  try {
    const res = await fetch(videoUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "*/*",
      },
      redirect: "follow",
    });

    if (!res.ok) {
      return { framesBase64: [] };
    }

    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(videoPath, buf);

    const outPattern = path.join(tempDir, "frame_%04d.jpg");
    const ffmpegCmd = `ffmpeg -i "${videoPath}" -vf "fps=1/${intervalSeconds}" -vframes ${maxFrames} "${outPattern}" -y`;
    await execAsync(ffmpegCmd, { timeout: 60000 });

    const framesBase64: string[] = [];
    const files = fs.readdirSync(tempDir).filter((f) => f.startsWith("frame_") && f.endsWith(".jpg"));
    files.sort();
    for (const f of files) {
      const fullPath = path.join(tempDir, f);
      const data = fs.readFileSync(fullPath);
      framesBase64.push(data.toString("base64"));
    }
    return { framesBase64 };
  } catch {
    return { framesBase64: [] };
  } finally {
    try {
      if (fs.existsSync(tempDir)) {
        const files = fs.readdirSync(tempDir);
        for (const f of files) {
          fs.unlinkSync(path.join(tempDir, f));
        }
        fs.rmdirSync(tempDir);
      }
    } catch {
      // ignore cleanup errors
    }
  }
}
