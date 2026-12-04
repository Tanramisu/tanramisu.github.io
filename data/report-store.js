function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('tanramisu-report-history', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('reports', { keyPath: ['owner', 'id'] });
      store.createIndex('owner', 'owner');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveLocalReport(owner, report) {
  const db = await database();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('reports', 'readwrite');
      tx.objectStore('reports').put({ ...report, owner });
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function localReports(owner) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('reports').objectStore('reports').index('owner').getAll(owner);
      request.onsuccess = () => resolve(request.result.sort((a, b) => b.createdAt - a.createdAt));
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
