import { DATABASE_URL } from "./firebase-config.v15.js";

function baseUrl() {
  return String(DATABASE_URL || "").trim().replace(/\/$/, "");
}

async function dbFetch(path, options = {}) {
  const response = await fetch(`${baseUrl()}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Speicherfehler (${response.status})`);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text || text === "null") return null;
  return JSON.parse(text);
}

const DEFAULT_PIN = "4812";

export async function getUploadPin() {
  const pin = await dbFetch("/rounds/_menu_upload_pin.json");
  const value = String(pin || "").trim();
  return value || DEFAULT_PIN;
}

export async function setUploadPin(pin) {
  const clean = String(pin || "").trim().slice(0, 12);
  if (clean.length < 4) throw new Error("PIN mindestens 4 Zeichen");
  await dbFetch("/rounds/_menu_upload_pin.json", {
    method: "PUT",
    body: JSON.stringify(clean)
  });
  return clean;
}

export async function listMenuUploads() {
  const data = await dbFetch("/rounds/_menu_uploads.json");
  if (!data || typeof data !== "object") return [];
  return Object.entries(data)
    .filter(([key, value]) => key !== "_probe" && value)
    .map(([key, value]) => ({ id: key, ...value }))
    .sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
}

export async function saveMenuUpload(entry) {
  const payload = {
    at: entry.at || new Date().toISOString(),
    fileName: String(entry.fileName || "menu.jpg").slice(0, 120),
    mime: entry.mime || "image/jpeg",
    bytes: Number(entry.bytes) || 0,
    width: Number(entry.width) || 0,
    height: Number(entry.height) || 0,
    note: String(entry.note || "").trim().slice(0, 200),
    status: entry.status || "neu",
    data: String(entry.data || "")
  };
  if (!payload.data) throw new Error("Bild fehlt");
  if (payload.data.length > 1_400_000) {
    throw new Error("Bild zu groß – bitte näher fotografieren oder stärker komprimieren");
  }
  const created = await dbFetch("/rounds/_menu_uploads.json", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  return { id: created?.name || "", ...payload };
}

export async function deleteMenuUpload(id) {
  const key = String(id || "");
  if (!key) return;
  await dbFetch(`/rounds/_menu_uploads/${encodeURIComponent(key)}.json`, {
    method: "DELETE"
  });
}

/** JPEG stark verkleinern, damit Firebase RTDB genug Platz hat. */
export function compressImageFile(file, maxEdge = 1280, quality = 0.68) {
  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || "").startsWith("image/")) {
      reject(new Error("Nur Bilddateien (JPEG/PNG)"));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        URL.revokeObjectURL(url);
        const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
        resolve({
          data: base64,
          mime: "image/jpeg",
          width,
          height,
          bytes: Math.round((base64.length * 3) / 4),
          fileName: String(file.name || "menu.jpg").replace(/\.[^.]+$/, "") + ".jpg"
        });
      } catch (error) {
        URL.revokeObjectURL(url);
        reject(error);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Bild konnte nicht gelesen werden"));
    };
    img.src = url;
  });
}
