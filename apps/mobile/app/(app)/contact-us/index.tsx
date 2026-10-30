import { useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, type TextInputInstance, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { Button, ChipSelect, TextField, colors, radius, spacing, typography, type ChipOption } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { submitSupportRequest, type SupportRequestCategory } from "../../../src/api/submit-support-request";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

const DESCRIPTION_MAX_LENGTH = 600;
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB — mirrors the API's SUPPORT_MAX_ATTACHMENT_SIZE_BYTES default

const CATEGORY_OPTIONS: ChipOption[] = [
  { value: "PROBLEM", label: "Report a problem" },
  { value: "FEEDBACK", label: "Share feedback" },
];

const CATEGORY_COPY: Record<SupportRequestCategory, { subheading: string; descriptionLabel: string; descriptionPlaceholder: string }> = {
  PROBLEM: {
    subheading: "Tell us what's wrong and our team will get back to you shortly.",
    descriptionLabel: "Problem description",
    descriptionPlaceholder: "Describe the issue you're facing…",
  },
  FEEDBACK: {
    subheading: "We'd love to hear your thoughts on EduBell 360.",
    descriptionLabel: "Your feedback",
    descriptionPlaceholder: "Tell us what you liked, or what we could do better…",
  },
};

interface Attachment {
  uri: string;
  name: string;
  mimeType: string;
}

/// Contact Us (drawer item) — a real support form (Part replacing the old
/// "go visit edubell360.com" static screen) that emails support@edubell360.com
/// directly via the new backend Support module. A "Report a problem"/"Share
/// feedback" chip selector (per explicit instruction: the form previously
/// only ever framed itself around problems) swaps the subheading/field
/// copy and tags the email's category, so the single description field
/// never has to awkwardly ask "describe the issue" when what's being typed
/// is a compliment or a suggestion. "Existing or alternate email" is a
/// free-typed field rather than always using the signed-in account's own
/// registered email, since the parent may want a reply sent somewhere
/// else. Attachment is optional, single image/screenshot only, capped
/// client-side at MAX_ATTACHMENT_BYTES to fail fast before ever starting
/// the upload — the server enforces the same cap independently
/// (SUPPORT_MAX_ATTACHMENT_SIZE_BYTES) since a client-side check alone is
/// never trusted (same posture as document upload elsewhere in this app).
export default function ContactUsScreen() {
  const [category, setCategory] = useState<SupportRequestCategory>("PROBLEM");
  const [email, setEmail] = useState("");
  const [description, setDescription] = useState("");
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [submitted, setSubmitted] = useState(false);
  const descriptionRef = useRef<TextInputInstance>(null);
  const copy = CATEGORY_COPY[category];

  async function handlePickFromGallery() {
    setError(undefined);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Photo library permission is required to attach a screenshot.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: false,
      quality: 0.9,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > MAX_ATTACHMENT_BYTES) {
      setError("That image is larger than 5 MB. Please choose a smaller one.");
      return;
    }
    setAttachment({ uri: asset.uri, name: asset.fileName ?? "screenshot.jpg", mimeType: asset.mimeType ?? "image/jpeg" });
  }

  async function handleSubmit() {
    setError(undefined);
    if (!email.trim()) {
      setError("Please enter an email address.");
      return;
    }
    if (!description.trim()) {
      setError(category === "FEEDBACK" ? "Please share your feedback." : "Please describe the problem.");
      return;
    }
    setSubmitting(true);
    try {
      await submitSupportRequest({
        email: email.trim(),
        description: description.trim(),
        category,
        attachment: attachment ?? undefined,
      });
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof ApiError && typeof err.body === "object" && err.body && "message" in err.body
          ? String((err.body as { message: unknown }).message)
          : "Couldn't send your message. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Contact Us" mode="menu" />
        <View style={styles.container}>
          <Ionicons name="checkmark-circle-outline" size={40} color={colors.primary} style={styles.icon} />
          <Text style={styles.message}>Thanks! Your message has been sent to our support team. We'll get back to you shortly.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Contact Us" mode="menu" />
      <ScrollView contentContainerStyle={styles.container}>
        <ChipSelect label="What's this about?" options={CATEGORY_OPTIONS} value={category} onChange={(value) => setCategory(value as SupportRequestCategory)} />

        <Text style={styles.subheading}>{copy.subheading}</Text>

        <TextField
          label="Existing or alternate email"
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          value={email}
          onChangeText={setEmail}
          editable={!submitting}
          returnKeyType="next"
          onSubmitEditing={() => descriptionRef.current?.focus()}
          blurOnSubmit={false}
        />

        <TextField
          ref={descriptionRef}
          label={copy.descriptionLabel}
          placeholder={copy.descriptionPlaceholder}
          multiline
          numberOfLines={6}
          maxLength={DESCRIPTION_MAX_LENGTH}
          value={description}
          onChangeText={setDescription}
          editable={!submitting}
        />
        <Text style={styles.counter}>
          {description.length}/{DESCRIPTION_MAX_LENGTH}
        </Text>

        {attachment ? (
          <View style={styles.attachmentRow}>
            <Image source={{ uri: attachment.uri }} style={styles.attachmentThumb} />
            <Text style={styles.attachmentName} numberOfLines={1}>
              {attachment.name}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Remove attachment"
              hitSlop={8}
              onPress={() => setAttachment(null)}
              disabled={submitting}
            >
              <Ionicons name="close-circle" size={22} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [styles.galleryButton, pressed && styles.galleryButtonPressed]}
            onPress={handlePickFromGallery}
            disabled={submitting}
            accessibilityRole="button"
            accessibilityLabel="Upload from gallery"
          >
            <Ionicons name="image-outline" size={20} color={colors.primary} />
            <Text style={styles.galleryButtonLabel}>Upload from gallery</Text>
          </Pressable>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button label="Submit" onPress={handleSubmit} loading={submitting} disabled={submitting} />
      </ScrollView>
    </View>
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
  icon: {
    marginBottom: spacing.md,
    alignSelf: "center",
  },
  message: {
    ...typography.body,
    color: colors.text,
    textAlign: "center",
    lineHeight: 22,
  },
  subheading: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.md,
  },
  counter: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "right",
    marginTop: -spacing.sm,
    marginBottom: spacing.md,
  },
  galleryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingVertical: spacing.md - 2,
    marginBottom: spacing.md,
  },
  galleryButtonPressed: {
    opacity: 0.85,
  },
  galleryButtonLabel: {
    ...typography.bodyBold,
    color: colors.primary,
  },
  attachmentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  attachmentThumb: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
  },
  attachmentName: {
    ...typography.body,
    color: colors.text,
    flex: 1,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
    marginBottom: spacing.md,
    textAlign: "center",
  },
});
