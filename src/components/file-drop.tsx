"use client";
import { FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { cx } from "./ui";

/** Drag-and-drop file zone that wraps a normal <input type="file"> (so forms and server actions work unchanged). */
export function FileDrop({ name, accept, multiple, hint }: { name: string; accept: string; multiple?: boolean; hint: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [files, setFiles] = useState<{ name: string; size: number }[]>([]);
  const sync = () => setFiles(Array.from(ref.current?.files ?? []).map((f) => ({ name: f.name, size: f.size })));
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (ref.current && e.dataTransfer.files.length) {
          ref.current.files = e.dataTransfer.files;
          sync();
        }
      }}
      className={cx(
        "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-6 text-center transition",
        over ? "border-accent bg-accent-soft" : "border-line-strong bg-paper hover:border-accent/60",
      )}
    >
      <FileUp aria-hidden className={cx("h-6 w-6 transition", over ? "text-accent" : "text-muted")} />
      <span className="text-sm font-semibold text-ink">{files.length ? `${files.length} file${files.length === 1 ? "" : "s"} ready` : "Drop files here or click to choose"}</span>
      <span className="text-xs text-muted">{files.length ? files.map((f) => `${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`).join(" · ") : hint}</span>
      <input ref={ref} type="file" name={name} accept={accept} multiple={multiple} onChange={sync} className="sr-only" />
    </label>
  );
}
