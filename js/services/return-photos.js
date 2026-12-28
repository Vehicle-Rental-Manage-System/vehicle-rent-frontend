const DATABASE_NAME = "ridewise-return-photos-demo-v1";
const STORE_NAME = "return-photos";

function openDatabase() {
  if (!window.indexedDB) {
    return Promise.reject(new Error("This browser does not support local return-photo storage."));
  }

  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME, { keyPath: "bookingId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Return-photo storage could not be opened."));
    request.onblocked = () => reject(new Error("Return-photo storage is blocked by another browser tab."));
  });
}

export async function saveReturnPhotos(bookingId, files) {
  if (!files.length) {
    return [];
  }

  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    let transaction;
    try {
      transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put({
        bookingId,
        photos: files.map((file) => ({
          name: file.name,
          type: file.type,
          blob: file,
        })),
      });
    } catch (error) {
      database.close();
      reject(error);
      return;
    }

    transaction.oncomplete = () => {
      database.close();
      resolve(files.map((file) => file.name));
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error || new Error("Return photos could not be saved."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error("Saving return photos was cancelled."));
    };
  });
}
