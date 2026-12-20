import { startUpload } from "./uploadProgress";

/** `fetch` for a request that carries files. XMLHttpRequest is used because `fetch` cannot say how much has been sent. */
export async function xhrFetch(request: Request): Promise<Response> {
  const body = await request.blob();
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const upload = startUpload();
    const failed = () => {
      upload.finish(false);
      reject(new TypeError("Failed to fetch"));
    };

    xhr.open(request.method, request.url);
    request.headers.forEach((value, name) => xhr.setRequestHeader(name, value));
    xhr.responseType = "blob";
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) upload.sent(event.loaded / event.total);
    };
    xhr.upload.onload = () => upload.sent(1);
    xhr.onload = () => {
      upload.finish(xhr.status >= 200 && xhr.status < 300);
      const headers = { "Content-Type": xhr.getResponseHeader("Content-Type") ?? "" };
      resolve(new Response(xhr.status === 204 ? null : xhr.response, { status: xhr.status, headers }));
    };
    xhr.onerror = failed;
    xhr.onabort = failed;
    request.signal.addEventListener("abort", () => xhr.abort());
    xhr.send(body);
  });
}
