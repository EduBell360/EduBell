import { ScreenPlaceholder } from "@edubell/ui";

/// Upload Document (spec §19, §39, screen 11). File/camera picker (incl.
/// HEIC) wired to POST /api/v1/documents in Part 16.
export default function UploadDocumentScreen() {
  return <ScreenPlaceholder title="Upload Document" note="PDF/photo upload — wired in Part 16." />;
}
