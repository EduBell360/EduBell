import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, TextField, colors, radius, spacing, typography } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import type { AcademicDocument, Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { uploadDocument } from "../../../src/api/upload-document";
import { EventForm, type EventFormValues } from "../../../src/components/EventForm";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { parseLocalDateTimeInput } from "../../../src/utils/datetime";

/// Add Event (spec §39, screen 7 + §19 upload combined) — a single page,
/// no further navigation required. Camera/Choose a file trigger the upload
/// flow directly from here (was previously its own chooser screen handing
/// off to two separate routes; folded back per explicit feedback that nothing
/// should require "one more click to another screen"). The manual entry
/// form below the OR divider doesn't need a child to exist for the upload
/// path (child-matching for an uploaded document happens later in the
/// AI/business-rules pipeline) — only the manual form itself requires at
/// least one child, since it needs an explicit childId up front.
export default function AddEventScreen() {
  const [children, setChildren] = useState<Child[]>([]);
  const [loadingChildren, setLoadingChildren] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | undefined>();
  const [pasteMode, setPasteMode] = useState(false);
  const [pastedText, setPastedText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | undefined>();

  useEffect(() => {
    apiClient
      .get<Child[]>("/children")
      .then(setChildren)
      .finally(() => setLoadingChildren(false));
  }, []);

  async function handleUploaded(uri: string, name: string, mimeType: string) {
    setUploadError(undefined);
    setUploading(true);
    try {
      const document = await uploadDocument({ uri, name, mimeType });
      router.replace(`/(app)/documents/${document.id}/uploaded`);
    } catch (err) {
      setUploadError(
        err instanceof ApiError && typeof err.body === "object" && err.body && "message" in err.body
          ? String((err.body as { message: unknown }).message)
          : "Couldn't upload this file. Please try again.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleTakePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setUploadError("Camera permission is required to take a photo.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.9 });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await handleUploaded(asset.uri, asset.fileName ?? "photo.jpg", asset.mimeType ?? "image/jpeg");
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

  function handlePhotoOptions() {
    Alert.alert("Add a photo", "Take a new photo or choose one from your gallery.", [
      { text: "Take Photo", onPress: handleTakePhoto },
      { text: "Choose from Gallery", onPress: handlePickFromGallery },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function handlePickFromGallery() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setUploadError("Photo library permission is required to choose a photo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.9 });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await handleUploaded(asset.uri, asset.fileName ?? "photo.jpg", asset.mimeType ?? "image/jpeg");
  }

  async function handlePasteSubmit() {
    setUploadError(undefined);
    setUploading(true);
    try {
      const document = await apiClient.post<AcademicDocument>("/documents/text", { text: pastedText });
      router.replace(`/(app)/documents/${document.id}/uploaded`);
    } catch (err) {
      setUploadError(
        err instanceof ApiError && typeof err.body === "object" && err.body && "message" in err.body
          ? String((err.body as { message: unknown }).message)
          : "Couldn't process this text. Please try again.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleManualSubmit(values: EventFormValues) {
    const startDateTime = parseLocalDateTimeInput(values.startDateTime);
    const deadline = parseLocalDateTimeInput(values.deadline);
    if (startDateTime === null || deadline === null) {
      setFormError("Dates must be in YYYY-MM-DD or YYYY-MM-DD HH:mm format.");
      return;
    }

    setFormError(undefined);
    setSubmitting(true);
    try {
      await apiClient.post("/events", {
        childId: values.childId,
        title: values.title,
        eventType: values.eventType,
        startDateTime,
        deadline,
        description: values.description.trim() || undefined,
        location: values.location.trim() || undefined,
      });
      router.back();
    } catch (err) {
      if (err instanceof ApiError && Array.isArray((err.body as { message?: unknown })?.message)) {
        setFormError(((err.body as { message: string[] }).message)[0]);
      } else {
        setFormError("Couldn't save this event. Please check the details and try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Add Event" mode="back" />
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.subheading}>Upload a circular, notice, or screenshot — we'll pull out the details</Text>

        <View style={styles.uploadRow}>
          <UploadIconButton icon="camera" label="Photo" onPress={handlePhotoOptions} disabled={uploading} />
          <UploadIconButton icon="cloud-upload" label="Upload File" onPress={handlePickFile} disabled={uploading} />
          <UploadIconButton
            icon="clipboard"
            label="Paste Text"
            onPress={() => {
              setUploadError(undefined);
              setPasteMode((mode) => !mode);
            }}
            disabled={uploading}
          />
        </View>

        {pasteMode ? (
          <View style={styles.pasteBox}>
            <TextField
              label="Pasted text"
              multiline
              numberOfLines={6}
              placeholder="Paste the WhatsApp message or notice text here…"
              value={pastedText}
              onChangeText={setPastedText}
              editable={!uploading}
            />
            <Button
              label="Extract Events"
              onPress={handlePasteSubmit}
              loading={uploading}
              disabled={pastedText.trim().length < 10}
            />
          </View>
        ) : null}

        {uploading ? <Text style={styles.uploading}>{pasteMode ? "Processing…" : "Uploading…"}</Text> : null}
        {uploadError ? <Text style={styles.error}>{uploadError}</Text> : null}

        <View style={styles.divider}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerLabel}>OR</Text>
          <View style={styles.dividerLine} />
        </View>

        <Text style={styles.subheading}>Enter the event details yourself</Text>

        {loadingChildren ? (
          <ActivityIndicator color={colors.primary} style={styles.spinner} />
        ) : children.length === 0 ? (
          <View style={styles.emptyChildren}>
            <Text style={styles.emptyTitle}>Add a child first</Text>
            <Text style={styles.emptyNote}>Every manually-added event needs a child to belong to.</Text>
          </View>
        ) : (
          <EventForm
            children={children}
            submitLabel="Save Event"
            submitting={submitting}
            error={formError}
            onSubmit={handleManualSubmit}
            scrollable={false}
          />
        )}
      </ScrollView>
    </View>
  );
}

function UploadIconButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.uploadButton, pressed && !disabled && styles.uploadButtonPressed, disabled && styles.uploadButtonDisabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.uploadIcon}>
        <Ionicons name={icon} size={22} color={colors.primary} />
      </View>
      <Text style={styles.uploadLabel} numberOfLines={2}>
        {label}
      </Text>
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
    paddingBottom: spacing.xxl,
  },
  subheading: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.md,
  },
  uploadRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: spacing.md,
  },
  uploadButton: {
    width: "48%",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  uploadButtonPressed: {
    opacity: 0.85,
  },
  uploadButtonDisabled: {
    opacity: 0.5,
  },
  uploadIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  uploadLabel: {
    ...typography.bodyBold,
    color: colors.text,
    flexShrink: 1,
  },
  pasteBox: {
    marginTop: spacing.md,
  },
  uploading: {
    ...typography.body,
    color: colors.primary,
    marginTop: spacing.md,
    textAlign: "center",
  },
  error: {
    ...typography.caption,
    color: colors.danger,
    marginTop: spacing.md,
    textAlign: "center",
  },
  divider: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: spacing.lg,
    gap: spacing.sm,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  dividerLabel: {
    ...typography.overline,
    color: colors.textMuted,
  },
  spinner: {
    marginTop: spacing.lg,
  },
  emptyChildren: {
    alignItems: "center",
    paddingVertical: spacing.xl,
  },
  emptyTitle: {
    ...typography.heading,
    color: colors.text,
  },
  emptyNote: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: spacing.xs,
    textAlign: "center",
  },
});
