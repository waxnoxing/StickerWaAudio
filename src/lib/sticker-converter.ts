export async function studioApi(action: string, body?: FormData | string) {
  const response = await fetch(`/api/${action}`, {
    method: "POST",
    headers: {
      "X-Sticker-Studio": "1",
      ...(typeof body === "string" && { "Content-Type": "application/json" }),
    },
    body,
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(data.error || "Server gagal memproses permintaan.");
  return data;
}

export interface ConversionResult {
  id: string;
  visual: string;
  audio: string;
  name: string;
}

export function mediaUrl(base64: string, type: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type }));
}
