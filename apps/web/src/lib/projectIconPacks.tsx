import type { ProjectIconOverride } from "@t3tools/contracts/project";
import { PROJECT_ICON_COLORS } from "@t3tools/shared/mobileTheme";
import { FolderCodeIcon } from "lucide-react";
import { use } from "react";

export type PackIcon = Extract<ProjectIconOverride, { kind: "pack" }>;
type Pack = PackIcon["pack"];
type Glyph = { svg: string; original?: string; title?: string };
type Collection = Map<string, Glyph>;
export const packs = {
  ph: ["Phosphor", "rocket-duotone"],
  fluent: ["Fluent Emoji", "rocket"],
  devicon: ["Devicon", "react"],
  simple: ["Simple Icons", "github"],
  lobe: ["Lobe Icons", "claude"],
} as const;
export function isBrand(pack: Pack) {
  return pack === "devicon" || pack === "simple" || pack === "lobe";
}

async function load(pack: Pack): Promise<Collection> {
  const result: Collection = new Map();
  if (pack === "lobe") {
    const { logos } = await import("./lobeIcons");
    for (const [name, svg] of logos) {
      if (name.endsWith("-text") || name.endsWith("-color")) continue;
      result.set(name, { svg, original: logos.get(name + "-color") ?? svg });
    }
  } else if (pack === "simple") {
    const icons = await import("simple-icons");
    for (const icon of Object.values(icons)) {
      if (!("slug" in icon)) continue;
      const { slug, title, svg, hex } = icon;
      result.set(slug, {
        title,
        svg: svg.replace("<svg ", '<svg fill="currentColor" '),
        original: svg.replace("<svg ", `<svg fill="#${hex}" `),
      });
    }
  } else {
    const { default: raw } = await (pack === "ph"
      ? import("@iconify-json/ph/icons.json?raw")
      : pack === "devicon"
        ? import("@iconify-json/devicon/icons.json?raw")
        : import("@iconify-json/fluent-emoji-high-contrast/icons.json?raw"));
    const data: {
      width: number;
      height: number;
      aliases?: Record<string, { parent: string }>;
      icons: Record<string, { body: string; width?: number; height?: number }>;
    } = JSON.parse(raw);
    for (const [name, item] of Object.entries(data.icons)) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${item.width ?? data.width} ${item.height ?? data.height}">${item.body}</svg>`;
      result.set(name, { svg });
    }
    for (const [name, { parent }] of Object.entries(data.aliases ?? {})) {
      const glyph = result.get(parent);
      if (glyph) result.set(name, glyph);
    }
  }
  return result;
}
const loaded = new Map<Pack, Promise<Collection>>();
export function loadPack(pack: Pack) {
  const promise = loaded.get(pack) ?? load(pack);
  loaded.set(pack, promise);
  return promise;
}

export function PackGlyph({ icon }: { icon: PackIcon }) {
  const glyph = use(loadPack(icon.pack)).get(icon.name);
  if (!glyph) return <FolderCodeIcon className="size-full" />;
  const primary = icon.hex ?? PROJECT_ICON_COLORS[icon.color];
  const color = icon.original ? "#888888" : primary;
  let svg = icon.original ? (glyph.original ?? glyph.svg) : glyph.svg;
  if (icon.pack === "ph" && icon.secondary) {
    svg = svg.replaceAll(
      'opacity=".2"',
      `style="fill:${icon.secondary}" opacity="${(icon.opacity ?? 100) / 100}"`,
    );
  }
  const src = "data:image/svg+xml," + encodeURIComponent(svg.replaceAll("currentColor", color));
  if (icon.pack === "devicon" && !icon.original)
    return (
      <span
        className="block size-full"
        style={{ backgroundColor: primary, mask: `url("${src}") center / contain no-repeat` }}
      />
    );
  return <img alt="" className="size-full object-contain" src={src} />;
}
