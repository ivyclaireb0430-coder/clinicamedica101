"use client";

/**
 * "I'm interested" on a treatment: fills the form's concern box with the treatment and scrolls to the form.
 * Without JavaScript it is still a plain link to the form.
 */
export function InterestButton({ text, label, className }: { text: string; label: string; className?: string }) {
  return (
    <a
      href="#form"
      className={className}
      onClick={() => {
        const box = document.getElementById("concern") as HTMLTextAreaElement | null;
        if (box && !box.value.includes(text)) box.value = box.value.trim() ? `${text}. ${box.value.trim()}` : text;
      }}
    >
      {label}
    </a>
  );
}
