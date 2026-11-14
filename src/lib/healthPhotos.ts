/** Progress photos live in IndexedDB because they are far too large for localStorage. */

const DB_NAME = 'jvm-path-health';
const STORE = 'photos';
const MAX_SIDE = 1000;

export interface Photo {
  id: number;
  date: string;
  blob: Blob;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

/** Shrinks the image so a year of weekly photos stays small. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the photo'))), 'image/jpeg', 0.82);
  });
}

export async function listPhotos(): Promise<Photo[]> {
  const photos = await run<Photo[]>('readonly', (store) => store.getAll());
  return photos.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
}

export async function addPhoto(date: string, file: File): Promise<void> {
  const blob = await shrink(file);
  await run('readwrite', (store) => store.add({ date, blob }));
}

export async function removePhoto(id: number): Promise<void> {
  await run('readwrite', (store) => store.delete(id));
}
