import type {BarcodeFormat} from 'barcode-detector/ponyfill';

export const DEFAULT_BARCODE_FORMATS: BarcodeFormat[] = [
  'ean_13',
  'ean_8',
  'code_128',
  'code_39',
  'qr_code',
  'upc_a',
  'upc_e',
  'itf',
];

export type BarcodeDetectSource =
  | HTMLVideoElement
  | HTMLCanvasElement
  | HTMLImageElement
  | ImageBitmap;

export interface UnifiedBarcodeHit {
  rawValue: string;
}

export interface UnifiedBarcodeDetector {
  detect: (source: BarcodeDetectSource) => Promise<UnifiedBarcodeHit[]>;
}

export interface BarcodeDetectorCreationResult {
  detector: UnifiedBarcodeDetector;
  engine: 'native' | 'wasm';
}

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
}

export interface CameraZoomRange {
  min: number;
  max: number;
  step: number;
}

interface NativeBarcodeDetectorConstructor {
  new (opts?: {formats?: string[]}): UnifiedBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

export async function listVideoInputDevices(): Promise<CameraDeviceOption[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'videoinput' && Boolean(d.deviceId))
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label.trim() || `Kamera ${idx + 1}`,
      }));
  } catch {
    return [];
  }
}

export async function openCameraMediaStream(options?: {
  deviceId?: string;
  facingMode?: 'environment' | 'user';
}): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Browser tidak mendukung akses kamera.');
  }

  const attempts: MediaStreamConstraints[] = [];
  if (options?.deviceId) {
    attempts.push({
      video: {
        deviceId: {exact: options.deviceId},
        width: {ideal: 1280},
        height: {ideal: 720},
      },
      audio: false,
    });
    attempts.push({
      video: {deviceId: {ideal: options.deviceId}},
      audio: false,
    });
  }

  const facing = options?.facingMode || 'environment';
  attempts.push(
    {
      video: {
        facingMode: {ideal: facing},
        width: {ideal: 1280},
        height: {ideal: 720},
      },
      audio: false,
    },
    {
      video: {facingMode: facing},
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  );

  let lastError: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NotFoundError') {
        throw err;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gagal membuka kamera perangkat.');
}

export async function createBarcodeDetector(
  formats: BarcodeFormat[] = DEFAULT_BARCODE_FORMATS,
): Promise<BarcodeDetectorCreationResult> {
  const NativeDetector = (
    window as unknown as {
      BarcodeDetector?: NativeBarcodeDetectorConstructor;
    }
  ).BarcodeDetector;

  if (NativeDetector) {
    try {
      let usableFormats: string[] = [...formats];
      if (typeof NativeDetector.getSupportedFormats === 'function') {
        const supported = await NativeDetector.getSupportedFormats();
        if (Array.isArray(supported) && supported.length > 0) {
          const filtered = formats.filter((f) => supported.includes(f));
          if (filtered.length > 0) {
            usableFormats = filtered;
          }
        }
      }
      const nativeInstance = new NativeDetector({formats: usableFormats});
      return {
        detector: nativeInstance,
        engine: 'native',
      };
    } catch {
      // Fall through to WASM polyfill if native BarcodeDetector fails construction
    }
  }

  const ponyfill = await import('barcode-detector/ponyfill');
  const localWasmUrl = new URL('./wasm/zxing_reader.wasm', document.baseURI).href;

  try {
    await ponyfill.prepareZXingModule({
      overrides: {
        locateFile: (filePath: string, prefix: string) =>
          filePath.endsWith('.wasm') ? localWasmUrl : prefix + filePath,
      },
      fireImmediately: true,
    });
  } catch {
    ponyfill.purgeZXingModule();
    await ponyfill.prepareZXingModule({
      fireImmediately: true,
    });
  }

  const wasmDetector = new ponyfill.BarcodeDetector({formats});
  return {
    detector: wasmDetector,
    engine: 'wasm',
  };
}

export async function detectBarcodeFromImageFile(
  file: File,
  detector?: UnifiedBarcodeDetector | null,
): Promise<string | null> {
  const activeDetector = detector || (await createBarcodeDetector()).detector;

  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const hits = await activeDetector.detect(bitmap);
      const code = hits.find((h) => h.rawValue?.trim())?.rawValue?.trim();
      if (code) return code;
    } catch {
      // Fall back to HTMLImageElement + canvas below
    } finally {
      bitmap?.close?.();
    }
  }

  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return null;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gambar barcode tidak dapat dimuat.'));
      el.src = objectUrl;
    });

    const maxDim = 1600;
    const natW = Math.max(1, img.naturalWidth || img.width || 1);
    const natH = Math.max(1, img.naturalHeight || img.height || 1);
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(natW * scale));
    canvas.height = Math.max(1, Math.round(natH * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const hits = await activeDetector.detect(canvas);
      const code = hits.find((h) => h.rawValue?.trim())?.rawValue?.trim();
      if (code) return code;
    }

    const directHits = await activeDetector.detect(img);
    return directHits.find((h) => h.rawValue?.trim())?.rawValue?.trim() || null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
