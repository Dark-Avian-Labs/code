import { threadGroupName } from "@t3tools/client-runtime/state/thread-groups";
import type { ProjectIconColor, ProjectIconOverride } from "@t3tools/contracts/project";
import { T, useGT } from "gt-react";
import { nearestIconColor } from "@t3tools/client-runtime/icon-search";
import { PROJECT_ICON_COLORS } from "@t3tools/shared/mobileTheme";
import { isBrand, packs, type PackIcon } from "../../lib/projectIconPacks";
import { LayersIcon, ArrowLeftRightIcon } from "lucide-react";
import { Suspense, useState } from "react";
import { iconShade, useIconColors } from "../../iconColorStore";
import { firstEmoji, isValidProjectMonogram } from "../../projectIconOptions";
import { deriveProjectIdentity } from "../../projectIdentity";
import { ProjectIconGlyph } from "../ProjectFavicon";
import { Button } from "../ui/button";
import {
  CommandDialog,
  CommandDialogPopup,
  CommandFooter,
  CommandFooterAction,
} from "../ui/command";
import { Input } from "../ui/input";
import { SharedTooltipProvider } from "../ui/shared-tooltip";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { IconBrowser, packFromDraft } from "./IconBrowser";
import { IconColorPicker } from "./IconColorPicker";

export interface ProjectIconDraft {
  readonly mode: ProjectIconOverride["kind"];
  readonly pack: PackIcon["pack"];
  readonly packName: string;
  readonly original: boolean;
  readonly secondary: string | undefined;
  readonly opacity: number;
  readonly png: string;
  readonly iconName: string;
  readonly color: ProjectIconColor;
  readonly hex: string | undefined;
  readonly letters: string;
  readonly emoji: string;
}

function projectIconFromDraft(draft: ProjectIconDraft): ProjectIconOverride | null {
  if (draft.mode === "pack") return packFromDraft(draft, draft.packName);
  if (draft.mode === "upload")
    return draft.png ? { kind: "upload", png: draft.png, color: draft.color } : null;
  if (draft.mode === "lucide")
    return { kind: "lucide", name: draft.iconName, color: draft.color, hex: draft.hex ?? null };
  if (draft.mode === "emoji") {
    const emoji = firstEmoji(draft.emoji);
    return emoji && emoji.length <= 32 ? { kind: "emoji", emoji } : null;
  }
  const text = draft.letters.normalize("NFKC").trim().toUpperCase();
  return isValidProjectMonogram(text)
    ? { kind: "monogram", text, color: draft.color, hex: draft.hex ?? null }
    : null;
}

type PickerProps = {
  current: ProjectIconOverride | null | undefined;
  colorKey: string;
  projectName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
} & (
  | {
      group?: false;
      onSelect: (icon: ProjectIconOverride) => void;
    }
  | {
      group: true;
      busy: boolean;
      memberLabel: string;
      onSelect: (name: string, icon: ProjectIconOverride | undefined) => void;
    }
);

export function ProjectIconPickerDialog(props: PickerProps) {
  const gt = useGT();
  const label = props.group ? gt`Edit group` : gt`Choose project icon`;
  return (
    <CommandDialog open={props.open} onOpenChange={props.onOpenChange}>
      <CommandDialogPopup
        className="max-h-[min(90dvh,36rem)] max-w-xl overflow-hidden"
        aria-label={label}
        onBackdropPointerDown={() => props.onOpenChange(false)}
      >
        <SharedTooltipProvider>
          <IconEditor {...props} label={label} />
        </SharedTooltipProvider>
      </CommandDialogPopup>
    </CommandDialog>
  );
}

function IconEditor(props: PickerProps & { label: string }) {
  const gt = useGT();
  const { current, projectName, group } = props;
  const [name, setName] = useState(projectName);
  const [hasIcon, setHasIcon] = useState(!group || !!current);
  const [draft, setDraft] = useState<ProjectIconDraft>(() => {
    const saved = current?.kind === "pack" ? current : undefined;
    const automatic = deriveProjectIdentity(projectName);
    return {
      mode: current?.kind ?? "lucide",
      pack: saved?.pack ?? "ph",
      packName: saved?.name ?? packs.ph[1],
      original: saved?.original ?? true,
      secondary: saved?.secondary,
      opacity: saved?.opacity ?? 100,
      png: current?.kind === "upload" ? current.png : "",
      iconName: current?.kind === "lucide" ? current.name : group ? "layers" : "folder-code",
      color: current && current.kind !== "emoji" ? current.color : group ? "gray" : automatic.color,
      hex: iconShade(useIconColors.getState().shades, props.colorKey, current),
      letters: current?.kind === "monogram" ? current.text : automatic.monogram,
      emoji: current?.kind === "emoji" ? current.emoji : "💻",
    };
  });
  const change = (next: ProjectIconDraft) => {
    setDraft(next);
    setHasIcon(true);
  };
  const busy = group && props.busy;
  const icon = hasIcon ? projectIconFromDraft(draft) : undefined;
  const validName = threadGroupName(name);
  const disabled = busy || icon === null || (group && validName === null);
  const brand = draft.mode === "pack" && isBrand(draft.pack);
  const duotone =
    draft.mode === "pack" && draft.pack === "ph" && draft.packName.endsWith("-duotone");
  const tab =
    draft.mode === "pack"
      ? brand
        ? "brands"
        : draft.pack === "fluent"
          ? "emoji"
          : "icons"
      : draft.mode === "lucide"
        ? "icons"
        : draft.mode;
  const choosePack = (pack: PackIcon["pack"]) =>
    change({
      ...draft,
      mode: "pack",
      pack,
      packName: pack === draft.pack ? draft.packName : packs[pack][1],
      original: true,
    });
  const tabs = (
    <>
      <ToggleGroup
        className="max-w-full flex-wrap"
        aria-label={gt`Icon type`}
        value={[tab]}
        onValueChange={([next]) => {
          if (!next || next === tab) return;
          if (next === "brands") choosePack("devicon");
          if (next === "emoji") choosePack("fluent");
          if (next === "icons") change({ ...draft, mode: "lucide" });
          if (next === "monogram" || next === "upload") change({ ...draft, mode: next });
        }}
      >
        <Toggle value="icons">
          <T>Icons</T>
        </Toggle>
        <Toggle value="brands">
          <T>Brands</T>
        </Toggle>
        <Toggle value="emoji">
          <T>Emoji</T>
        </Toggle>
        <Toggle value="monogram">
          <T>Monogram</T>
        </Toggle>
        <Toggle value="upload">
          <T>Custom</T>
        </Toggle>
      </ToggleGroup>
      {tab !== "monogram" && tab !== "upload" ? (
        <div className="flex w-full flex-wrap items-center gap-2">
          <ToggleGroup
            className="max-w-full flex-wrap"
            aria-label={gt`Icon collection`}
            value={[draft.mode === "pack" ? draft.pack : draft.mode]}
            onValueChange={([next]) => {
              if (next === "lucide" || next === "emoji") change({ ...draft, mode: next });
              if (next && Object.hasOwn(packs, next)) choosePack(next as PackIcon["pack"]);
            }}
          >
            {tab === "icons" && (
              <Toggle value="lucide">
                <T>Lucide</T>
              </Toggle>
            )}
            {(Object.keys(packs) as PackIcon["pack"][])
              .filter((pack) =>
                tab === "brands"
                  ? isBrand(pack)
                  : tab === "emoji"
                    ? pack === "fluent"
                    : pack === "ph",
              )
              .map((pack) => (
                <Toggle key={pack} value={pack}>
                  {packs[pack][0]}
                </Toggle>
              ))}
            {tab === "emoji" && (
              <Toggle value="emoji">
                <T>System</T>
              </Toggle>
            )}
          </ToggleGroup>
          {brand && (
            <Button
              size="compact"
              variant="outline"
              type="button"
              aria-pressed={draft.original}
              onClick={() => change({ ...draft, original: !draft.original })}
            >
              {draft.original ? gt`Original colors` : gt`Custom color`}
            </Button>
          )}
        </div>
      ) : null}
    </>
  );
  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (disabled) return;
        if (props.group) {
          if (validName) props.onSelect(validName, icon ?? undefined);
        } else if (icon) {
          props.onSelect(icon);
          props.onOpenChange(false);
        }
      }}
    >
      <div className="flex min-h-0 flex-col overflow-y-auto">
        <div className="flex shrink-0 items-center gap-3 p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-foreground/5 ring-1 ring-foreground/5 ring-inset">
            {icon ? (
              <ProjectIconGlyph
                icon={icon}
                hex={draft.hex}
                className={icon.kind === "lucide" ? "size-5.5" : "size-8"}
              />
            ) : (
              <LayersIcon className="size-5 text-secondary-label" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs text-muted-foreground">
              {props.label}
              {group ? <span> · {props.memberLabel}</span> : null}
            </div>
            {group ? (
              <input
                aria-label={gt`Name`}
                autoComplete="off"
                maxLength={80}
                className="w-full min-w-0 rounded-sm text-base font-semibold tracking-tight outline-none placeholder:text-muted-foreground focus-visible:underline focus-visible:decoration-foreground/25 focus-visible:underline-offset-4"
                dir="auto"
                placeholder={projectName}
                value={name}
                onChange={(event) => setName(event.currentTarget.value)}
                aria-invalid={!validName}
              />
            ) : (
              <div className="truncate text-base font-semibold tracking-tight" dir="auto">
                {projectName}
              </div>
            )}
          </div>
          {draft.mode !== "emoji" && draft.mode !== "upload" && !(brand && draft.original) ? (
            <IconColorPicker
              color={draft.color}
              hex={draft.hex}
              onChange={(color, hex) => change({ ...draft, color, hex })}
            />
          ) : null}
        </div>
        {duotone && (
          <div className="flex flex-wrap items-center gap-2 px-4 pb-3 text-xs">
            <Button
              type="button"
              variant="outline"
              size="compact"
              aria-pressed={!draft.secondary}
              onClick={() =>
                change({ ...draft, secondary: draft.secondary ? undefined : "#38bdf8" })
              }
            >
              {draft.secondary ? gt`Unlinked` : gt`Linked colors`}
            </Button>
            {draft.secondary && (
              <>
                <IconColorPicker
                  label={gt`Secondary color`}
                  color={nearestIconColor(draft.secondary)}
                  hex={draft.secondary}
                  onChange={(color, hex) =>
                    change({ ...draft, secondary: hex ?? PROJECT_ICON_COLORS[color] })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={gt`Swap colors`}
                  onClick={() => {
                    const hex = draft.secondary!;
                    change({
                      ...draft,
                      secondary: draft.hex ?? PROJECT_ICON_COLORS[draft.color],
                      color: nearestIconColor(hex),
                      hex,
                    });
                  }}
                >
                  <ArrowLeftRightIcon />
                </Button>
                <span className="flex min-w-24 flex-1 items-center gap-2 tabular-nums">
                  <input
                    type="range"
                    className="min-w-0 flex-1"
                    aria-label={gt`Secondary opacity`}
                    min="0"
                    max="100"
                    value={draft.opacity}
                    onChange={(event) =>
                      change({ ...draft, opacity: event.currentTarget.valueAsNumber })
                    }
                  />
                  {draft.opacity}%
                </span>
              </>
            )}
          </div>
        )}
        <Suspense fallback={<div className="h-71" />}>
          <IconBrowser
            draft={draft}
            savedIcon={current?.kind === "lucide" ? current.name : undefined}
            hasIcon={hasIcon}
            change={change}
          >
            {tabs}
          </IconBrowser>
        </Suspense>
        {draft.mode === "upload" && <UploadIcon onChange={(png) => change({ ...draft, png })} />}
        {draft.mode === "monogram" ? (
          <div className="flex h-60 min-h-28 items-center justify-center gap-4 border-t border-border/60 px-4">
            <span className="size-16 shrink-0">
              {icon ? <ProjectIconGlyph icon={icon} hex={draft.hex} className="size-16" /> : null}
            </span>
            <div className="flex flex-col gap-1.5">
              <Input
                value={draft.letters}
                aria-label={gt`Letters`}
                autoComplete="off"
                aria-invalid={icon === null}
                onChange={(event) => change({ ...draft, letters: event.currentTarget.value })}
                aria-describedby="project-monogram-hint"
              />
              <p
                id="project-monogram-hint"
                className={
                  icon === null ? "text-xs text-destructive" : "text-xs text-muted-foreground"
                }
              >
                <T>One or two letters or numbers.</T>
              </p>
            </div>
          </div>
        ) : null}
      </div>
      <CommandFooter className="shrink-0 flex-wrap">
        {group && hasIcon ? (
          <CommandFooterAction
            type="button"
            className="-ms-2"
            disabled={busy}
            onClick={() => {
              setHasIcon(false);
              setDraft({
                ...draft,
                mode: "lucide",
                hex: undefined,
                color: "gray",
                iconName: "layers",
              });
            }}
          >
            <T>Remove icon</T>
          </CommandFooterAction>
        ) : null}
        <div className="ms-auto flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => props.onOpenChange(false)}
          >
            <T>Cancel</T>
          </Button>
          <Button type="submit" size="sm" disabled={disabled}>
            {group ? gt`Save` : <T>Save icon</T>}
          </Button>
        </div>
      </CommandFooter>
    </form>
  );
}

async function projectIconPng(file: File) {
  if (
    file.size > 5 * 1024 * 1024 ||
    !["image/svg+xml", "image/png", "image/webp"].includes(file.type)
  ) {
    throw new Error("Unsupported image");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 80;
    const scale = 80 / Math.max(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * scale,
      height = image.naturalHeight * scale;
    canvas.getContext("2d")!.drawImage(image, (80 - width) / 2, (80 - height) / 2, width, height);
    return canvas.toDataURL();
  } finally {
    URL.revokeObjectURL(url);
  }
}

function UploadIcon({ onChange }: { onChange: (png: string) => void }) {
  const gt = useGT();
  const [status, setStatus] = useState<"busy" | "error" | "idle">("idle");
  async function upload(file: File) {
    onChange("");
    setStatus("busy");
    try {
      onChange(await projectIconPng(file));
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  }
  return (
    <div className="grid h-60 place-content-center gap-3 border-t px-4 text-sm">
      <Input
        type="file"
        aria-label={gt`Upload icon`}
        disabled={status === "busy"}
        accept="image/png,image/webp,image/svg+xml"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <p className="text-xs text-muted-foreground">
        <T>PNG, SVG or WebP up to 5 MB</T>
      </p>
      {status === "error" && (
        <p role="alert">
          <T>Could not load this image.</T>
        </p>
      )}
    </div>
  );
}
