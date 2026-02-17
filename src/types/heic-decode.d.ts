declare module "heic-decode" {
  import type { Buffer } from "node:buffer";

  export type HeicDecodeInput = {
    buffer: Buffer | Uint8Array | ArrayBuffer;
  };

  export type HeicDecodeResult = {
    width: number;
    height: number;
    data: Uint8ClampedArray;
  };

  export default function decode(input: HeicDecodeInput): Promise<HeicDecodeResult>;
}

