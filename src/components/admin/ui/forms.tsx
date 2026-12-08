'use client';

import { Children, cloneElement, useId, type ReactElement, type ReactNode, type InputHTMLAttributes } from 'react';
import { Icon } from './icons';
import { ui } from './primitives';

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

/**
 * Label + control + hint + inline error. The single child control receives the id,
 * aria-describedby and aria-invalid wiring so every field is announced correctly.
 */
export function Field({ label, hint, error, optional, full, children }: {
  label: string; hint?: ReactNode; error?: string; optional?: boolean; full?: boolean; children: ReactElement<Record<string, unknown>>;
}) {
  const id = useId();
  const child = Children.only(children);
  const required = Boolean(child.props.required);
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cx(ui.field, full && ui.fieldFull)}>
      <label className={ui.label} htmlFor={id}>
        {label}
        {required && <span className={ui.required} aria-hidden>*</span>}
        {optional && !required && <span className={ui.optional}>Optional</span>}
      </label>
      {cloneElement(child, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && <p id={`${id}-hint`} className={ui.hint}>{hint}</p>}
      {error && <p id={`${id}-error`} className={ui.fieldError}><Icon name="alert" />{error}</p>}
    </div>
  );
}

export function FormSection({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className={ui.formSection}>
      <div><h3 className={ui.formSectionTitle}>{title}</h3>{description && <p className={ui.formSectionDescription}>{description}</p>}</div>
      {children}
    </section>
  );
}

export function FormGrid({ children, columns = 2 }: { children: ReactNode; columns?: 2 | 3 }) {
  return <div className={cx(ui.formGrid, columns === 3 && ui.formGrid3)}>{children}</div>;
}

export function CheckField({ label, hint, ...input }: { label: ReactNode; hint?: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return (
    <label className={ui.checkRow}>
      <input type="checkbox" {...input} />
      <span><span className={ui.checkTitle}>{label}</span>{hint && <span className={ui.checkHint}>{hint}</span>}</span>
    </label>
  );
}

export function FieldGroup({ legend, hint, error, children }: { legend: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  const id = useId();
  return (
    <fieldset className={cx(ui.fieldset, ui.fieldFull)} aria-describedby={[hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined}>
      <legend className={ui.legend}>{legend}</legend>
      {hint && <p id={`${id}-hint`} className={ui.hint}>{hint}</p>}
      {children}
      {error && <p id={`${id}-error`} className={ui.fieldError} role="alert"><Icon name="alert" />{error}</p>}
    </fieldset>
  );
}
