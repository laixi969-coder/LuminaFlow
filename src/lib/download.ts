export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadLocal(
  content: string,
  name: string,
  mime = "application/json",
) {
  saveBlob(new Blob([content], { type: mime }), name);
}
