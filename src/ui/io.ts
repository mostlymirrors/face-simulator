/** Browser file plumbing: downloads, the JSON file picker, and PNG capture of the canvas. */

function download(filename: string, url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
}

export function downloadText(filename: string, text: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  download(filename, url);
  // Give the browser a moment to start the download before the URL is released.
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Ask the user for a .json file and resolve with its text (null if they cancel). */
export function pickTextFile(maxBytes: number): Promise<{ text: string } | { error: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      if (file.size > maxBytes) return resolve({ error: 'That file is too large to be a face.' });
      file.text().then(
        (text) => resolve({ text }),
        () => resolve({ error: 'That file could not be read.' }),
      );
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/**
 * Save the canvas as a PNG. `renderNow` must draw the current frame synchronously first:
 * a WebGL canvas is only guaranteed to hold its picture until the browser next composites.
 */
export function savePng(canvas: HTMLCanvasElement, renderNow: () => void, filename: string): Promise<boolean> {
  return new Promise((resolve) => {
    renderNow();
    canvas.toBlob((blob) => {
      if (!blob) return resolve(false);
      const url = URL.createObjectURL(blob);
      download(filename, url);
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      resolve(true);
    }, 'image/png');
  });
}

/** A filesystem-friendly name such as "face-goblin-k3x9-2026-11-30". */
export function fileStem(kind: string, seed: string, now = new Date()): string {
  const date = now.toISOString().slice(0, 10);
  return ['face', kind, seed, date].filter((part) => part !== '').join('-');
}
