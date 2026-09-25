import { Modal, StyleSheet, Text, View } from "react-native";
import { Button, colors, radius, shadow, spacing, typography } from "@edubell/ui";

export interface NotificationPermissionModalProps {
  visible: boolean;
  onAllow: () => void;
  onDismiss: () => void;
}

/// A one-time "soft ask" explainer shown right before the real OS
/// notification permission prompt ever fires (see AppLayoutGate,
/// gated by shouldPromptForNotificationPermission()) — the OS dialog's own
/// title (the app's display name) and body text are both fixed by
/// Apple/Google and can't be customized, so this is the only place
/// EduBell's own wording about *why* it wants notifications can appear.
/// "Allow" triggers the real registerForPushNotificationsAsync() (which is
/// what actually shows the native prompt); "Not now" just closes this and
/// leaves the OS permission undecided for next time.
export function NotificationPermissionModal({ visible, onAllow, onDismiss }: NotificationPermissionModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>EduBell 360</Text>
          <Text style={styles.body}>
            Notifications help you to receive reminders about important dates, events and things to remember. These can
            be changed from Settings.
          </Text>
          <View style={styles.buttonRow}>
            <View style={styles.buttonHalf}>
              <Button label="Not now" variant="secondary" onPress={onDismiss} />
            </View>
            <View style={styles.buttonHalf}>
              <Button label="Allow" onPress={onAllow} />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  card: {
    width: "100%",
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    alignItems: "center",
    ...shadow.raised,
  },
  title: {
    ...typography.title,
    color: colors.text,
    marginBottom: spacing.sm,
    textAlign: "center",
  },
  body: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginBottom: spacing.lg,
  },
  buttonRow: {
    flexDirection: "row",
    gap: spacing.sm,
    width: "100%",
  },
  buttonHalf: {
    flex: 1,
  },
});
