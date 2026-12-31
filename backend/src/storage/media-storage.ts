import { AppError } from "../utils/app-error";

export interface MediaStorage {
  reference(key: string | null | undefined): string | null;
}

export class LocalMediaStorage implements MediaStorage {
  reference(key: string | null | undefined): string | null {
    if (key === undefined || key === null || key.trim() === "") return null;
    const normalized = key.trim().replaceAll("\\", "/").replace(/^\/+/, "");
    const relativeKey = normalized.startsWith("media/") ? normalized.slice("media/".length) : normalized;
    if (!relativeKey || relativeKey.split("/").some((part) => part === ".." || part === ".") || /[\0:]/.test(relativeKey)) {
      throw new AppError(400, "INVALID_MEDIA_REFERENCE", "Media reference is invalid");
    }
    return `/media/${relativeKey.split("/").map(encodeURIComponent).join("/")}`;
  }
}
