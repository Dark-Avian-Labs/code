// Windows 11 22H2 (build 22621) added DWMWA_SYSTEMBACKDROP_TYPE for Mica/Tabbed/Acrylic.
const MIN_WINDOWS_11_BACKDROP_BUILD = 22_621;

export function isWindows11BackdropSupported(platform: string, osVersion: string): boolean {
  if (platform !== "win32") return false;
  const parts = osVersion.trim().split(".");
  const major = Number.parseInt(parts[0] ?? "", 10);
  const minor = Number.parseInt(parts[1] ?? "", 10);
  const build = Number.parseInt(parts[2] ?? "", 10);
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(build)) {
    return false;
  }
  return major > 10 || (major === 10 && (minor > 0 || build >= MIN_WINDOWS_11_BACKDROP_BUILD));
}
