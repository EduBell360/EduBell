import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { Button, colors, spacing, typography } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { uploadDocument } from "../../../src/api/upload-document";

/// Upload Document (spec §19, §39, screen 11). Three entry points cover
/// every "how a parent actually gets a circular onto their phone" case:
/// a saved PDF/photo, a fresh camera shot, or a photo already in the
/// gallery (the "screenshot from a WhatsApp forward" case, spec §1/§19).
/// The file itself is never inspected here — DocumentValidationService
/// (Part 15) is the one place that decides whether it's acceptable.
export default function UploadDocumentScreen() {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function handleUploaded(uri: string, name: string, mimeType: string) {
    setError(undefined);
    setUploading(true);
    try {
      const document = await uploadDocument({ uri, name, mimeType });
      router.replace(`/(app)/documents/${document.id}/status`);
    } catch (err) {
      setError(err instanceof ApiError && typeof err.body === "object" && err.body && "message" in err.body
        ? String((err.body as { message: unknown }).message)
        : "Couldn't upload this file. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  async function handlePickFile() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/*"],
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await handleUploaded(asset.uri, asset.name, asset.mimeType ?? "application/octet-stream");
  }

  async function handleTakePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError("Camera permission is required to take a photo.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.9 });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await handleUploaded(asset.uri, asset.fileName ?? "photo.jpg", asset.mimeType ?? "image/jpeg");
  }

  async function handleChooseFromGallery() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Photo library permission is required.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.9 });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await handleUploaded(asset.uri, asset.fileName ?? "photo.jpg", asset.mimeType ?? "image/jpeg");
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Upload a document</Text>
      <Text style={styles.subheading}>A circular, notice, or screenshot from school</Text>

      <View style={styles.actions}>
        <Button label="Choose a file (PDF or photo)" onPress={handlePickFile} loading={uploading} />
        <Button label="Take a photo" variant="secondary" onPress={handleTakePhoto} loading={uploading} />
        <Button label="Choose from gallery" variant="secondary" onPress={handleChooseFromGallery} loading={uploading} />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.lg,
  },
  heading: {
    ...typography.title,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  subheading: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.lg,
  },
  actions: {
    gap: spacing.sm,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
    marginTop: spacing.md,
  },
});
