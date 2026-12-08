'use client';

import {
  useCallback, useEffect, useId, useLayoutEffect, useRef, useState,
  type KeyboardEvent as ReactKeyboardEvent, type ReactNode,
} from 'react';
import { Button, ui } from './primitives';
import { Icon, type IconName } from './icons';

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

// =====================================================================
// Modal — native <dialog>: focus is trapped, Escape closes, page behind is inert.
// =====================================================================
export type ModalTone = 'danger' | 'warning' | 'primary';
const modalIconClass: Record<ModalTone, string> = { danger: ui.modalIconDanger, warning: ui.modalIconWarning, primary: ui.modalIconPrimary };
const modalIconName: Record<ModalTone, IconName> = { danger: 'alert', warning: 'alert', primary: 'info' };

export function Modal({ open, onClose, title, description, tone, icon, wide, busy, children, footer }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; tone?: ModalTone; icon?: IconName;
  wide?: boolean; busy?: boolean; children?: ReactNode; footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={cx(ui.modal, wide && ui.modalWide)}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      onMouseDown={(event) => { if (event.target === ref.current && !busy) onClose(); }}
    >
      {open && (
        <>
          <div className={ui.modalHeader}>
            {(tone || icon) && <span className={cx(ui.modalIcon, tone && modalIconClass[tone])}><Icon name={icon ?? (tone ? modalIconName[tone] : 'info')} /></span>}
            <div>
              <h2 id={titleId} className={ui.modalTitle}>{title}</h2>
              {description && <p id={descId} className={ui.modalDescription}>{description}</p>}
            </div>
            <Button variant="ghost" size="sm" className={ui.modalClose} onClick={onClose} disabled={busy} aria-label="Close dialog"><Icon name="close" /></Button>
          </div>
          {children && <div className={ui.modalBody}>{children}</div>}
          {footer && <div className={ui.modalFooter}>{footer}</div>}
        </>
      )}
    </dialog>
  );
}

// =====================================================================
// Confirmation dialog — destructive actions explain their effect first.
// =====================================================================
export type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  /** What will happen, in plain language. */
  consequences?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  tone?: ModalTone;
  /** When set, the person must type this exact text before the action is enabled. */
  requireText?: { value: string; label: string };
};

export function ConfirmDialog({ open, busy, onConfirm, onCancel, title, description, consequences, confirmLabel, cancelLabel = 'Cancel', tone = 'danger', requireText }: ConfirmOptions & {
  open: boolean; busy?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const [typed, setTyped] = useState('');
  const inputId = useId();
  const matches = !requireText || typed === requireText.value;

  return (
    <Modal
      open={open}
      onClose={onCancel}
      busy={busy}
      tone={tone}
      title={title}
      description={description}
      footer={(
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy} data-autofocus>{cancelLabel}</Button>
          <Button variant={tone === 'primary' ? 'primary' : tone === 'warning' ? 'warning' : 'danger'} onClick={onConfirm} disabled={!matches} loading={busy}>{confirmLabel}</Button>
        </>
      )}
    >
      {consequences && consequences.length > 0 && (
        <ul className={cx(ui.consequences, tone === 'danger' && ui.consequencesDanger)}>
          {consequences.map((item) => <li key={item}>{item}</li>)}
        </ul>
      )}
      {requireText && (
        <div className={ui.field}>
          <label className={ui.label} htmlFor={inputId}>{requireText.label}</label>
          <input
            id={inputId}
            className={ui.input}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-describedby={`${inputId}-hint`}
          />
          <p id={`${inputId}-hint`} className={ui.hint}>Type exactly: <strong>{requireText.value}</strong></p>
        </div>
      )}
    </Modal>
  );
}

/** Promise-based replacement for window.confirm: `if (!(await confirm({...}))) return;` */
export function useConfirm() {
  const [pending, setPending] = useState<{ options: ConfirmOptions; resolve: (value: boolean) => void } | null>(null);
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ options, resolve })), []);
  const settle = (value: boolean) => { pending?.resolve(value); setPending(null); };
  const dialog = pending ? <ConfirmDialog key={pending.options.title} open {...pending.options} onConfirm={() => settle(true)} onCancel={() => settle(false)} /> : null;
  return { confirm, dialog };
}

// =====================================================================
// Action menu — keeps table rows to one visible control.
// =====================================================================
export type MenuAction =
  | { type?: 'item'; label: string; icon?: IconName; onSelect?: () => void; href?: string; external?: boolean; tone?: 'default' | 'danger'; disabled?: boolean; hidden?: boolean }
  | { type: 'divider'; hidden?: boolean };

export function ActionMenu({ label, items, disabled }: { label: string; items: MenuAction[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const visible = items.filter((item) => !item.hidden);

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    setPosition(null);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  // Position against the viewport (fixed) so scrolling tables never clip the menu.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !menuRef.current) return;
    const trigger = triggerRef.current.getBoundingClientRect();
    const menu = menuRef.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(trigger.right - menu.width, window.innerWidth - menu.width - 8));
    const below = trigger.bottom + 4;
    const top = below + menu.height > window.innerHeight - 8 ? Math.max(8, trigger.top - menu.height - 4) : below;
    setPosition({ top, left });
    menuRef.current.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !triggerRef.current?.contains(target)) close();
    };
    const onDismiss = () => close();
    document.addEventListener('pointerdown', onPointer);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('scroll', onDismiss, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('resize', onDismiss);
      window.removeEventListener('scroll', onDismiss, true);
    };
  }, [open, close]);

  function onMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const nodes = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? []);
    const index = nodes.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') { event.preventDefault(); close(true); }
    else if (event.key === 'Tab') close();
    else if (event.key === 'ArrowDown') { event.preventDefault(); nodes[(index + 1) % nodes.length]?.focus(); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); nodes[(index - 1 + nodes.length) % nodes.length]?.focus(); }
    else if (event.key === 'Home') { event.preventDefault(); nodes[0]?.focus(); }
    else if (event.key === 'End') { event.preventDefault(); nodes[nodes.length - 1]?.focus(); }
  }

  if (!visible.some((item) => item.type !== 'divider')) return null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={ui.menuTrigger}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(event) => { if (event.key === 'ArrowDown' && !open) { event.preventDefault(); setOpen(true); } }}
      >
        <Icon name="more" />
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          className={ui.menu}
          style={position ? { top: position.top, left: position.left } : { top: 0, left: 0, visibility: 'hidden' }}
          onKeyDown={onMenuKeyDown}
        >
          {visible.map((item, index) => {
            if (item.type === 'divider') return <div key={`divider-${index}`} className={ui.menuDivider} role="separator" />;
            const className = cx(ui.menuItem, item.tone === 'danger' && ui.menuItemDanger);
            const content = <>{item.icon && <Icon name={item.icon} />}{item.label}</>;
            if (item.href) {
              return <a key={item.label} role="menuitem" tabIndex={-1} className={className} href={item.href} target={item.external ? '_blank' : undefined} rel={item.external ? 'noreferrer' : undefined} aria-disabled={item.disabled || undefined} onClick={() => close()}>{content}</a>;
            }
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={className}
                aria-disabled={item.disabled || undefined}
                onClick={() => { if (item.disabled) return; close(); item.onSelect?.(); }}
              >
                {content}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

// =====================================================================
// Tabs / segmented control / search
// =====================================================================
export function Tabs<T extends string>({ idPrefix, label, tabs, value, onChange }: {
  idPrefix: string; label: string; value: T; onChange: (value: T) => void;
  tabs: Array<{ value: T; label: string; icon?: IconName; count?: number }>;
}) {
  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((tab) => tab.value === value);
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    onChange(tabs[next].value);
    document.getElementById(`${idPrefix}-tab-${tabs[next].value}`)?.focus();
  }
  return (
    <div className={ui.tabs} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((tab) => (
        <button
          key={tab.value}
          id={`${idPrefix}-tab-${tab.value}`}
          type="button"
          role="tab"
          className={ui.tab}
          aria-selected={tab.value === value}
          aria-controls={`${idPrefix}-panel`}
          tabIndex={tab.value === value ? 0 : -1}
          onClick={() => onChange(tab.value)}
        >
          {tab.icon && <Icon name={tab.icon} />}{tab.label}
          {typeof tab.count === 'number' && <span className={ui.tabCount}>{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({ idPrefix, value, children }: { idPrefix: string; value: string; children: ReactNode }) {
  return <div id={`${idPrefix}-panel`} role="tabpanel" aria-labelledby={`${idPrefix}-tab-${value}`}>{children}</div>;
}

export function SegmentedControl<T extends string>({ label, options, value, onChange }: {
  label: string; value: T; onChange: (value: T) => void; options: Array<{ value: T; label: string; count?: number }>;
}) {
  return (
    <div className={ui.segments} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" className={ui.segment} aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}{typeof option.count === 'number' ? ` (${option.count})` : ''}
        </button>
      ))}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder, label }: { value: string; onChange: (value: string) => void; placeholder: string; label: string }) {
  return (
    <div className={ui.searchWrap}>
      <Icon name="search" />
      <input type="search" className={ui.input} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={label} />
    </div>
  );
}
