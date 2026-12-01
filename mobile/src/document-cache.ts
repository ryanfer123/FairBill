import { Directory, File, Paths } from 'expo-file-system';

const pickerDirectories = ['DocumentPicker', 'ImagePicker'];

export function releaseDocumentCopy(asset: { uri: string } | null | undefined) {
  if (!asset) return;
  try {
    const owned = pickerDirectories.some((name) => {
      const directory = new Directory(Paths.cache, name).uri.replace(/\/+$/, '') + '/';
      const filename = asset.uri.slice(directory.length);
      return asset.uri.startsWith(directory) && /^[\w.-]+$/.test(filename) && filename !== '.' && filename !== '..';
    });
    if (owned) {
      const original = new File(asset.uri);
      if (original.exists) original.delete();
    }
  } catch { /* Reclaim an interrupted cleanup when the app next starts. */ }
}

export function clearDocumentCache() {
  for (const name of pickerDirectories) {
    try {
      const directory = new Directory(Paths.cache, name);
      if (directory.exists) directory.delete();
    } catch { /* Cleanup is best effort on an unavailable file system. */ }
  }
  try {
    for (const file of Paths.cache.list()) {
      if (file instanceof File && /^fairbill-photo-[\w-]+\.jpg$/.test(file.name)) file.delete();
    }
  } catch { /* Ignore files already removed by the operating system. */ }
}
