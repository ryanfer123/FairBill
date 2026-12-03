import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { File, Paths } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { chooseDeviceTool } from './device-orchestrator';
import type { Kind } from './api';
import { chooseInvoiceText, needsDetailedInvoiceRead, preserveInvoiceColumns } from './invoice-ocr-choice';

export type CaptureMethod = 'file' | 'photo' | 'camera' | 'image-file';

export async function pickDocument(method: CaptureMethod) {
  if (method === 'file' || method === 'image-file') {
    const result = await DocumentPicker.getDocumentAsync({
      type: method === 'image-file' ? ['image/png', 'image/jpeg'] : ['application/pdf', 'image/png', 'image/jpeg'],
      copyToCacheDirectory: true,
    });
    const asset = result.assets?.[0];
    return asset && { uri: asset.uri, name: asset.name, type: asset.mimeType ?? 'application/octet-stream' };
  }

  if (method === 'camera' && Platform.OS === 'android') {
    const { default: scanner } = await import('react-native-document-scanner-plugin');
    const result = await scanner.scanDocument({ maxNumDocuments: 1 });
    if (result.status === 'cancel') return undefined;
    const uri = result.scannedImages?.[0];
    if (!uri) throw new Error('No page was captured. Try again or choose an existing photo.');
    return { uri, name: 'scan.jpg', type: 'image/jpeg' };
  }

  if (method === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    throw new Error('Allow camera access in device Settings or choose an existing file.');
  }

  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.85, exif: false };
  const result = method === 'camera'
    ? await ImagePicker.launchCameraAsync(options)
    : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.assets?.[0];
  return asset && { uri: asset.uri, name: asset.fileName ?? 'scan.jpg', type: asset.mimeType ?? 'image/jpeg' };
}

export type PickedDocument = NonNullable<Awaited<ReturnType<typeof pickDocument>>>;

const deviceReader = Platform.OS === 'android'
  ? requireOptionalNativeModule<{
      readImage(uri: string, skew: number): Promise<{ text: string | null; skew: number } | null>;
      readDetailedImage?(uri: string, skew: number): Promise<string | null>;
      prepareUpload(uri: string): Promise<string | null>;
    }>('FairBillOcr')
  : null;

export type PhotoReadStage = 'reading' | 'choosing-reader' | 'checking';

export const supportsLocalPhotoRead = !!deviceReader;

export async function readInvoicePhoto(uri: string, onRead?: (stage: PhotoReadStage) => void) {
  if (!deviceReader) return null;
  onRead?.('reading');
  const scan = await deviceReader.readImage(uri, 0).catch(() => null);
  const standard = scan?.text ?? null;
  let text = standard;
  if (needsDetailedInvoiceRead(standard)) {
    const skew = scan?.skew ?? 0;
    const offAxis = Math.abs(skew) >= 5 && Math.abs(skew) <= 22;
    const deepRead = deviceReader.readDetailedImage && Number(Platform.Version) >= 26;
    if (offAxis && deepRead) onRead?.('choosing-reader');
    const first = offAxis && deepRead ? await chooseDeviceTool(['deskew', 'detailed_ocr'], 4000) : undefined;
    if (offAxis || deepRead) onRead?.('checking');
    if (first === 'detailed_ocr') {
      const detailed = await deviceReader.readDetailedImage?.(uri, skew).catch(() => null);
      text = chooseInvoiceText(standard, detailed ?? null);
    }
    if (offAxis && needsDetailedInvoiceRead(text)) {
      const aligned = await deviceReader.readImage(uri, skew).catch(() => null);
      text = chooseInvoiceText(text, aligned?.text ?? null);
    }
    if (deepRead && first !== 'detailed_ocr' && needsDetailedInvoiceRead(text)) {
      const detailed = await deviceReader.readDetailedImage?.(uri, skew).catch(() => null);
      text = chooseInvoiceText(text, detailed ?? null);
    }
  }
  return text;
}

export function removePhotoCache(asset: PickedDocument) {
  if (!asset.uri.startsWith(Paths.cache.uri.replace(/\/?$/, '/'))) return;
  try { new File(asset.uri).delete(); } catch { /* The file may already have been cleared. */ }
}

export async function documentForm(kind: Kind, revision: number, asset: PickedDocument, onRead?: (stage: PhotoReadStage) => void) {
  const form = new FormData();
  form.append('kind', kind);
  form.append('revision', String(revision));
  const photo = ['image/jpeg', 'image/png'].includes(asset.type);
  const resized = photo && deviceReader?.prepareUpload ? await deviceReader.prepareUpload(asset.uri) : null;
  const file = new File(resized ?? asset.uri);
  function release() {
    if (resized) {
      try { file.delete(); } catch { /* The file is in the app's private cache. */ }
    }
  }
  try {
    form.append('file', file);
    if (kind === 'invoice' && deviceReader && photo && file.size <= 10 * 1024 * 1024) {
      const text = await readInvoicePhoto(file.uri, onRead);
      if (text) {
        const table = preserveInvoiceColumns(text);
        form.append('device_ocr_text', table.length <= 16_000 ? table : text);
      }
    }
    return { form, release };
  } catch (cause) {
    release();
    throw cause;
  }
}
