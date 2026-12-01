"use client";
import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "./toast";

export function SubmitButton({ children, className, pendingText, confirm, id }: { children: ReactNode; className: string; pendingText?: string; confirm?: string; id?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      id={id}
      type="submit"
      className={className}
      disabled={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? (pendingText ?? "Working…") : children}
    </button>
  );
}

export function CopyButton({ text, className, label = "Copy" }: { text: string; className: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        toast("Copied to clipboard.", { duration: 2500 });
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

/** Copy-paste publishing: copies the post and opens LinkedIn's own composer. The user posts it. */
export function CopyAndOpenLinkedIn({ text, className }: { text: string; className: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        window.open("https://www.linkedin.com/feed/?shareActive=true", "_blank", "noopener,noreferrer");
      }}
    >
      {done ? "Copied. Paste it in LinkedIn" : "Copy and open LinkedIn"}
    </button>
  );
}
