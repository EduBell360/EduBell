import type { AcademicDocument } from "@edubell/shared-types";
import { ApiError } from "@edubell/api-client";
import { File, UploadType } from "expo-file-system";
import { apiBaseUrl, tokenStorage } from "./client";

/// The one deliberate exception to "ApiClient is the only way to talk to the
/// API" (client.ts) — a file upload needs multipart/form-data. This used to
/// be a raw `fetch` with a hand-built `FormData` part (`{uri, name, type}`),
/// which is the classic RN pattern — but React Native's New Architecture
/// (default since this app's Expo SDK 54->57 upgrade) rejects that object
/// shape outright with "Unsupported FormData part implementation" the moment
/// it's serialized, before any network call happens. expo-file-system's
/// upload task encodes multipart natively instead, sidestepping RN's bridge
/// entirely.
export async function uploadDocument(file: { uri: string; name: string; mimeType: string }): Promise<AcademicDocument> {
  const token = await tokenStorage.getAccessToken();
  const task = new File(file.uri).createUploadTask(`${apiBaseUrl}/api/v1/documents`, {
    uploadType: UploadType.MULTIPART,
    fieldName: "file",
    mimeType: file.mimeType,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  const response = await task.uploadAsync();

  const contentType = Object.entries(response.headers).find(([key]) => key.toLowerCase() === "content-type")?.[1];
  let body: unknown;
  if (contentType?.includes("application/json")) {
    try {
      body = JSON.parse(response.body);
    } catch {
      body = undefined;
    }
  }
  if (response.status < 200 || response.status >= 300) {
    throw new ApiError(response.status, body);
  }
  return body as AcademicDocument;
}
