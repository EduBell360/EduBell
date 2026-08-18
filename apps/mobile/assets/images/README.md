# Mobile images

In-app content images (illustrations, empty-state graphics, logos used inside screens,
etc.) — anything referenced from a component with `require("../../assets/images/...")`.

Not for the Expo-config icons (`icon.png`, `splash-icon.png`, `adaptive-icon.png`) —
those must stay at `apps/mobile/assets/` exactly as `app.json` references them; don't
move them in here.
