import type { AcademicDocument } from "@edubell/shared-types";
import { ApiError } from "@edubell/api-client";
import { apiBaseUrl, tokenStorage } from "./client";

/// The one deliberate exception to "ApiClient is the only way to talk to
/// the API" (client.ts): ApiClient always sends application/json, and a
/// file upload needs multipart/form-data with a browser/RN-generated
/// boundary — something `fetch` only does correctly when FormData is the
/// body and Content-Type is left unset. Kept separate rather than
/// generalizing ApiClient for a body shape every other endpoint doesn't use.
export async function uploadDocument(file: { uri: string; name: string; mimeType: string }): Promise<AcademicDocument> {
  const token = await tokenStorage.getAccessToken();
  const formData = new FormData();
  // React Native's FormData accepts this {uri,name,type} shape directly —
  // it is not a real Blob, but RN's fetch polyfill knows how to stream it.
  formData.append("file", { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);

  const response = await fetch(`${apiBaseUrl}/api/v1/documents`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: formData,
  });

  const isJson = response.headers.get("content-type")?.includes("application/json");
  const body = isJson ? await response.json().catch(() => undefined) : undefined;
  if (!response.ok) {
    throw new ApiError(response.status, body);
  }
  return body as AcademicDocument;
}
