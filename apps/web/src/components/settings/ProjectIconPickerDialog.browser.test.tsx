import "~/index.css";

import { nearestIconColor } from "@t3tools/client-runtime/icon-search";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { useIconColors } from "../../iconColorStore";
import { ProjectIconPickerDialog } from "./ProjectIconPickerDialog";

function resetIconColors(): Disposable {
  useIconColors.setState({ shades: {} });
  return { [Symbol.dispose]: () => useIconColors.setState({ shades: {} }) };
}

describe("ProjectIconPickerDialog", () => {
  it("filters by category, searches icons, selects a custom shade, and saves", async () => {
    using _shades = resetIconColors();
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    await using _screen = await render(
      <ProjectIconPickerDialog
        current={{ kind: "lucide", name: "folder-code", color: "blue" }}
        colorKey="env:repo"
        projectName="DAL Code"
        open
        onOpenChange={onOpenChange}
        onSelect={onSelect}
      />,
    );

    await userEvent.click(page.getByRole("button", { name: "Code", exact: true }));
    await expect.element(page.getByRole("button", { name: "Bug", exact: true })).toBeVisible();

    const search = page.getByRole("searchbox", { name: "Search icons" });
    await userEvent.fill(search, "rocket");
    const rocket = page.getByRole("button", { name: "Rocket", exact: true });
    await expect.element(rocket).toBeVisible();
    await userEvent.click(rocket);

    await userEvent.click(page.getByRole("button", { name: "Icon color" }));
    const hexInput = page.getByRole("textbox", { name: "Custom hex accent color" });
    await userEvent.fill(hexInput, "#12ab34");
    await userEvent.keyboard("{Enter}");

    await userEvent.click(page.getByRole("button", { name: "Save icon", exact: true }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith({
      kind: "lucide",
      name: "rocket",
      color: nearestIconColor("#12ab34"),
      hex: "#12ab34",
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("supports renaming a group and removing its icon", async () => {
    using _shades = resetIconColors();
    const onSelect = vi.fn();
    await using _screen = await render(
      <ProjectIconPickerDialog
        group
        busy={false}
        memberLabel="3 threads"
        current={{ kind: "lucide", name: "rocket", color: "blue" }}
        colorKey="group-1"
        projectName="Opening night"
        open
        onOpenChange={vi.fn()}
        onSelect={onSelect}
      />,
    );

    const nameInput = page.getByRole("textbox", { name: "Name" });
    await userEvent.fill(nameInput, "Closing night");
    await userEvent.click(page.getByRole("button", { name: "Remove icon", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Save", exact: true }));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith("Closing night", undefined);
  });

  it("switches to monogram and emoji modes", async () => {
    using _shades = resetIconColors();
    const onSelect = vi.fn();
    await using _screen = await render(
      <ProjectIconPickerDialog
        current={null}
        colorKey="env:repo"
        projectName="Alpha"
        open
        onOpenChange={vi.fn()}
        onSelect={onSelect}
      />,
    );

    await userEvent.click(page.getByRole("button", { name: "Monogram", exact: true }));
    const letters = page.getByRole("textbox", { name: "Letters" });
    await userEvent.fill(letters, "da");
    await expect.element(letters).toHaveValue("da");

    await userEvent.click(page.getByRole("button", { name: "Emoji", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "System", exact: true }));
    const emojiSearch = page.getByRole("searchbox", { name: "Search or paste emoji" });
    await userEvent.fill(emojiSearch, "🚀");
    await userEvent.click(page.getByRole("button", { name: "Save icon", exact: true }));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith({ kind: "emoji", emoji: "🚀" });
  });
});

it("renders local packs and saves independent duotone colors", async () => {
  const onSelect = vi.fn();
  await using _screen = await render(
    <ProjectIconPickerDialog
      current={{ kind: "lucide", name: "rocket", color: "blue", hex: "#123456" }}
      colorKey="repo"
      projectName="Launch"
      open
      onOpenChange={vi.fn()}
      onSelect={onSelect}
    />,
  );
  const click = (name: string) => userEvent.click(page.getByRole("button", { name, exact: true }));
  for (const [tab, icon] of [
    ["Brands", "React"],
    ["Simple Icons", "GitHub"],
    ["Lobe Icons", "Claude"],
    ["Emoji", "Rocket"],
    ["Icons", "Rocket"],
    ["Phosphor", "Rocket Duotone"],
  ] as const) {
    await click(tab);
    await userEvent.fill(page.getByRole("searchbox"), icon);
    await click(icon);
    if (tab !== "Icons")
      await expect
        .poll(() => document.querySelector<HTMLImageElement>('[role="dialog"] img')?.naturalWidth)
        .toBeGreaterThan(0);
  }
  await click("Linked colors");
  await click("Secondary color");
  await userEvent.fill(page.getByRole("textbox", { name: "Custom hex accent color" }), "#abcd01");
  await userEvent.keyboard("{Enter}");
  await click("Swap colors");
  await click("Save icon");
  expect(onSelect).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: "pack",
      pack: "ph",
      name: "rocket-duotone",
      hex: "#abcd01",
      secondary: "#123456",
      opacity: 100,
    }),
  );
});

it("saves uploaded artwork as a bounded PNG", async () => {
  const onSelect = vi.fn();
  await using _screen = await render(
    <ProjectIconPickerDialog
      current={null}
      colorKey="repo"
      projectName="Launch"
      open
      onOpenChange={vi.fn()}
      onSelect={onSelect}
    />,
  );
  await userEvent.click(page.getByRole("button", { name: "Custom", exact: true }));
  await userEvent.upload(
    page.getByLabelText("Upload icon"),
    new File(
      [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><rect width="40" height="20" fill="red"/></svg>',
      ],
      "logo.svg",
      { type: "image/svg+xml" },
    ),
  );
  await userEvent.click(page.getByRole("button", { name: "Save icon" }));
  expect(onSelect).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: "upload",
      png: expect.stringMatching(/^data:image\/png;base64,iVBORw0KGgo/),
    }),
  );
});
