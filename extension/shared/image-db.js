import { computeVisualFingerprint } from './visual-search.js';

const DB_NAME = 'VelaBookmarksMediaDB';
const DB_VERSION = 1;
const STORE_NAME = 'thumbnails';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'bookmarkId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putThumbnail(bookmarkId, payload) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({
      bookmarkId: String(bookmarkId),
      dataUrl: payload.dataUrl,
      width: payload.width,
      height: payload.height,
      fingerprint: payload.fingerprint,
      updatedAt: Date.now()
    });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getThumbnail(bookmarkId) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(String(bookmarkId));
    req.onsuccess = () => {
      db.close();
      resolve(req.result || null);
    };
    req.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getAllThumbnailsMap() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      const map = new Map();
      for (const row of req.result || []) {
        map.set(String(row.bookmarkId), row);
      }
      resolve(map);
    };
    req.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function deleteThumbnail(bookmarkId) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(String(bookmarkId));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function processImageSource(source, maxWidth = 320, maxHeight = 200) {
  let srcUrl = '';
  if (typeof source === 'string') {
    srcUrl = source;
  } else if (source instanceof Blob) {
    srcUrl = await blobToDataUrl(source);
  } else {
    throw new Error('Unsupported image input.');
  }

  const img = await loadImageElement(srcUrl);
  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;

  // Preserve aspect ratio while fitting inside maxWidth x maxHeight.
  const scale = Math.min(1, maxWidth / natW, maxHeight / natH);
  const width = Math.max(16, Math.round(natW * scale));
  const height = Math.max(16, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, width, height);

  const imageData = ctx.getImageData(0, 0, width, height);
  const fingerprint = computeVisualFingerprint({
    data: imageData.data,
    width,
    height
  });

  // Compact JPEG data URL keeps IndexedDB fast and lightweight.
  const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
  return { dataUrl, width, height, fingerprint };
}

export async function fingerprintFaviconUrl(faviconUrl) {
  try {
    const img = await loadImageElement(faviconUrl);
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    const imageData = ctx.getImageData(0, 0, size, size);
    return computeVisualFingerprint({
      data: imageData.data,
      width: size,
      height: size
    });
  } catch {
    return null;
  }
}
