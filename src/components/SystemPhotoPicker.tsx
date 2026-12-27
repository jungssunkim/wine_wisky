import { useEffect, useRef } from "react";

// An actual, directly tappable input: no synthetic click or Capacitor Camera
// promise is needed. Keep the hit target available even if either bridge fails.
export function SystemPhotoPicker({ label, inputLabel, capture, multiple, disabled, onFiles, onDismiss }: {
  label: string;
  inputLabel: string;
  capture?: boolean;
  multiple?: boolean;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  onDismiss?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const current = input.current;
    if (!current || !onDismiss) return;
    current.addEventListener("cancel", onDismiss);
    return () => current.removeEventListener("cancel", onDismiss);
  }, [onDismiss]);
  return <label className="secondary-button system-photo-picker" aria-disabled={disabled || undefined}>
    {label}
    <input ref={input} type="file" aria-label={inputLabel} disabled={disabled}
      accept="image/*,.jpg,.jpeg,.png,.webp,.heic,.heif"
      capture={capture ? "environment" : undefined} multiple={multiple}
      onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (files.length) onFiles(files);
        else onDismiss?.();
      }} />
  </label>;
}
