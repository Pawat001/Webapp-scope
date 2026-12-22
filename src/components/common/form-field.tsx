import { useId, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FormFieldProps {
  label: string;
  required?: boolean;
  description?: string | undefined;
  help?: string | undefined;
  error?: string | null | undefined;
  className?: string;
  /** Receives the id and aria attributes to put on the control. */
  children: (control: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode;
}

/** Label, optional guidance and error text wired to one control. */
export function FormField({ label, required, description, help, error, className, children }: FormFieldProps) {
  const id = useId();
  const describedBy = [description && `${id}-d`, help && `${id}-h`, error && `${id}-e`].filter(Boolean).join(" ");
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id} className="text-sm font-medium">
        {label}
        {required && (
          <span className="ml-0.5 text-destructive" aria-hidden>
            *
          </span>
        )}
        {required && <span className="sr-only"> (จำเป็น)</span>}
      </Label>
      {description && (
        <p id={`${id}-d`} className="text-xs text-muted-foreground">
          {description}
        </p>
      )}
      {children({
        id,
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        ...(error ? { "aria-invalid": true } : {}),
      })}
      {help && !error && (
        <p id={`${id}-h`} className="text-xs text-muted-foreground">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-e`} className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

interface NumberInputProps {
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number | undefined;
  max?: number | undefined;
  step?: number | "any";
  disabled?: boolean;
  placeholder?: string | undefined;
  className?: string;
  id?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

export function NumberInput({ value, onChange, step = "any", className, ...rest }: NumberInputProps) {
  return (
    <Input
      type="number"
      inputMode="decimal"
      step={step}
      value={value ?? ""}
      onChange={(event) => {
        const raw = event.target.value;
        onChange(raw === "" || Number.isNaN(Number(raw)) ? null : Number(raw));
      }}
      className={cn("tabular", className)}
      {...rest}
    />
  );
}
