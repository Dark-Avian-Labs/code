const files = import.meta.glob<string>("/node_modules/@lobehub/icons-static-svg/icons/*.svg", {
  query: "?raw",
  import: "default",
  eager: true,
});
export const logos = new Map(
  Object.entries(files).map(([path, svg]) => [path.slice(path.lastIndexOf("/") + 1, -4), svg]),
);
