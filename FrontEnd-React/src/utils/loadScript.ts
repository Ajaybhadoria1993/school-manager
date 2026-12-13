const loading = new Map<string, Promise<void>>();

/** Adds a third-party script to the page once, however many ask for it. A failed load can be tried again. */
export function loadScript(src: string): Promise<void> {
  let ready = loading.get(src);
  if (!ready) {
    ready = new Promise<void>((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = src;
      tag.async = true;
      tag.onload = () => resolve();
      tag.onerror = () => {
        loading.delete(src);
        tag.remove();
        reject(new Error(`Could not load ${src}`));
      };
      document.head.appendChild(tag);
    });
    loading.set(src, ready);
  }
  return ready;
}
