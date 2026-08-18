import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadow, spacing, typography } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { uploadDocument } from "../../../src/api/upload-document";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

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
    <View style={styles.screen}>
      <ScreenHeader title="Upload Document" mode="menu" />
      <View style={styles.container}>
        <Text style={styles.subheading}>A circular, notice, or screenshot from school</Text>

        <UploadOption
          icon="document-attach"
          label="Choose a file"
          note="PDF or photo from your device"
          onPress={handlePickFile}
          disabled={uploading}
        />
        <UploadOption icon="camera" label="Take a photo" note="Snap a circular right now" onPress={handleTakePhoto} disabled={uploading} />
        <UploadOption
          icon="images"
          label="Choose from gallery"
          note="A screenshot you already have"
          onPress={handleChooseFromGallery}
          disabled={uploading}
        />

        {uploading ? <Text style={styles.uploading}>Uploading…</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    </View>
  );
}

function UploadOption({
  icon,
  label,
  note,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  note: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.option, pressed && !disabled && styles.optionPressed, disabled && styles.optionDisabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
    >
      <View style={styles.optionIcon}>
        <Ionicons name={icon} size={22} color={colors.primary} />
      </View>
      <View style={styles.optionBody}>
        <Text style={styles.optionLabel}>{label}</Text>
        <Text style={styles.optionNote}>{note}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    padding: spacing.lg,
  },
  subheading: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.lg,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    ...shadow.card,
  },
  optionPressed: {
    opacity: 0.85,
  },
  optionDisabled: {
    opacity: 0.5,
  },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm + 2,
  },
  optionBody: {
    flex: 1,
  },
  optionLabel: {
    ...typography.bodyBold,
    color: colors.text,
  },
  optionNote: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  uploading: {
    ...typography.body,
    color: colors.primary,
    marginTop: spacing.sm,
    textAlign: "center",
  },
  error: {
    ...typography.caption,
    color: colors.danger,
    marginTop: spacing.md,
    textAlign: "center",
  },
});
