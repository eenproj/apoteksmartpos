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

export interface UnifiedBarcodeHit {
  rawValue: string;
}

export interface UnifiedBarcodeDetector {
  detect: (source: HTMLVideoElement) => Promise<UnifiedBarcodeHit[]>;
}

export interface BarcodeDetectorCreationResult {
  detector: UnifiedBarcodeDetector;
  engine: 'native' | 'wasm';
}

interface NativeBarcodeDetectorConstructor {
  new (opts?: {formats?: string[]}): UnifiedBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

export async function openCameraMediaStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Browser tidak mendukung akses kamera.');
  }

  const attempts: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: {ideal: 'environment'},
        width: {ideal: 1280},
        height: {ideal: 720},
      },
      audio: false,
    },
    {
      video: {facingMode: 'environment'},
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  ];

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
