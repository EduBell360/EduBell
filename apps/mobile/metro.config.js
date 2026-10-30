// Monorepo-aware Metro config (per Expo's monorepo guide:
// https://docs.expo.dev/guides/monorepos/). Needed because pnpm workspace
// dependencies (@edubell/*, plus hoisted packages like expo-router) live in
// node_modules as symlinks — Metro's default watcher/resolver doesn't follow
// those without this configuration.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// Watch the whole monorepo so changes in packages/* trigger a rebuild, and so
// Metro's file watcher actually walks into symlinked workspace packages.
config.watchFolders = [workspaceRoot];

// pnpm's node_modules structure is symlink-heavy (both for workspace
// packages like @edubell/* AND for every package's own nested dependencies
// under node_modules/.pnpm/*). Enable symlink support but otherwise keep
// Metro's normal hierarchical node_modules resolution — pnpm depends on that
// walk-up-from-the-requiring-file behavior to find each package's own
// dependencies; do NOT set disableHierarchicalLookup or hand-restrict
// nodeModulesPaths here, or nested pnpm deps (e.g. expo-modules-core,
// required by `expo` itself) stop resolving.
config.resolver.unstable_enableSymlinks = true;

module.exports = config;
