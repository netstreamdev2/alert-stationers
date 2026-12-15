/**
 * Builds an Android APK on this machine: node scripts/build-android.mjs <shop|picker> <debug|release>
 *
 *   shop debug       the shop app for development; loads its code from Metro on port 8081
 *   picker release   Alert Picker for the store's handhelds; runs on its own, no computer needed
 *
 * The APK lands in dist/. The android/ folder is generated and rebuilt whenever the app changes.
 *
 * Release APKs made here are signed with the debug key: fine for trying on our own devices, never for
 * a store listing or for handing to a customer to keep.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [variant = "shop", type = "debug"] = process.argv.slice(2);
if (!["shop", "picker"].includes(variant) || !["debug", "release"].includes(type)) {
  console.error("Usage: node scripts/build-android.mjs <shop|picker> <debug|release>");
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const android = join(root, "android");
const windows = process.platform === "win32";
const env = { ...process.env, APP_VARIANT: variant, CI: "1", NODE_ENV: type === "release" ? "production" : "development" };
// A release build has no development machine to fall back on: it must know the store's address.
if (type === "release") env.EXPO_PUBLIC_API_URL ||= "https://alert-stationers.vercel.app";

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit", shell: windows });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// The native project is generated from these; make it again when they, or the variant, change.
const inputs = createHash("sha256").update(variant);
for (const file of ["app.json", "app.config.ts", "package.json"]) inputs.update(readFileSync(join(root, file)));
const wanted = inputs.digest("hex");
const stamp = join(android, ".made-from");
const current = existsSync(stamp) ? readFileSync(stamp, "utf8").trim() : null;
if (current !== wanted) {
  run("npx", ["expo", "prebuild", "--platform", "android", "--no-install", "--clean"], root);
  writeFileSync(stamp, wanted);
}

// Windows: the default CMake's ninja can't open paths over 260 characters, and pnpm's folders push
// React Native's generated files past that ("build.ninja still dirty"). Ninja 1.12+ can.
const sdk = process.env.ANDROID_HOME;
if (!sdk) throw new Error("ANDROID_HOME isn't set");
const cmake = readdirSync(join(sdk, "cmake"))
  .filter((v) => /^(3\.(3[0-9])|[4-9])\./.test(v))
  .sort()
  .at(-1);
if (windows && !cmake) throw new Error("Install CMake 3.31 or newer in Android Studio's SDK Manager");
const slash = (path) => path.replaceAll("\\", "/").replace(":", "\\:");
writeFileSync(
  join(android, "local.properties"),
  `sdk.dir=${slash(sdk)}\n${cmake ? `cmake.dir=${slash(join(sdk, "cmake", cmake))}\n` : ""}`,
);

const task = type === "release" ? "assembleRelease" : "assembleDebug";
run(
  windows ? ".\\gradlew.bat" : "./gradlew",
  [
    `:app:${task}`,
    // Both our phone and the Urovo handheld are arm64.
    "-PreactNativeArchitectures=arm64-v8a",
    // Easy on memory: one compiler process, few workers, and nothing left running afterwards.
    "-Pkotlin.compiler.execution.strategy=in-process",
    '"-Dorg.gradle.jvmargs=-Xmx3072m -XX:MaxMetaspaceSize=1g"',
    "--max-workers=3",
    "--build-cache",
    "--no-daemon",
    "--console=plain",
  ],
  android,
);

const out = join(root, "dist");
mkdirSync(out, { recursive: true });
const apk = join(out, `alert-${variant}-${type}.apk`);
copyFileSync(join(android, "app", "build", "outputs", "apk", type, `app-${type}.apk`), apk);
console.log(`Built ${apk}`);
