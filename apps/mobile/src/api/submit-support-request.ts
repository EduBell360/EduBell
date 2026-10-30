import { ApiError } from "@edubell/api-client";
import { File, UploadType } from "expo-file-system";
import { apiBaseUrl, apiClient, tokenStorage } from "./client";

export type SupportRequestCategory = "PROBLEM" | "FEEDBACK";

export interface SupportRequestInput {
  email: string;
  description: string;
  category: SupportRequestCategory;
  attachment?: { uri: string; name: string; mimeType: string };
}

/// Contact Us form's submit call. When there's no attachment this is a
/// plain JSON POST via the shared apiClient — no multipart boundary needed.
/// With an attachment, it needs the same expo-file-system upload-task
/// pattern as upload-document.ts (a hand-built FormData part is rejected
/// under RN's New Architecture — see that file's doc comment for why),
/// just with `parameters` added alongside the file field so email/
/// description ride in the same multipart request as the image.
export async function submitSupportRequest(input: SupportRequestInput): Promise<void> {
  if (!input.attachment) {
    await apiClient.post("/support", { email: input.email, description: input.description, category: input.category });
    return;
  }

  const token = await tokenStorage.getAccessToken();
  const task = new File(input.attachment.uri).createUploadTask(`${apiBaseUrl}/api/v1/support`, {
    uploadType: UploadType.MULTIPART,
    fieldName: "file",
    mimeType: input.attachment.mimeType,
    parameters: { email: input.email, description: input.description, category: input.category },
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
}
