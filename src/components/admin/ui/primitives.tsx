import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import ui from './ui.module.scss';

export { ui };

export type Tone = 'success' | 'danger' | 'warning' | 'info' | 'neutral' | 'special';

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

// ---------- Buttons ----------
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerOutline' | 'warning';
const variantClass: Record<ButtonVariant, string> = {
  primary: ui.btnPrimary, secondary: ui.btnSecondary, ghost: ui.btnGhost, danger: ui.btnDanger, dangerOutline: ui.btnDangerOutline, warning: ui.btnWarning,
};

export function buttonClass(variant: ButtonVariant = 'secondary', size: 'md' | 'sm' = 'md') {
  return cx(ui.btn, variantClass[variant], size === 'sm' && ui.btnSm);
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant; size?: 'md' | 'sm'; icon?: IconName; loading?: boolean;
};

/** Defaults to type="button" so forms only submit through an explicit type="submit". */
export function Button({ variant = 'secondary', size = 'md', icon, loading, children, className, type = 'button', disabled, ...rest }: ButtonProps) {
  return (
    <button {...rest} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={cx(buttonClass(variant, size), className)}>
      {loading ? <span className={ui.spinner} aria-hidden /> : icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  );
}

export function LinkButton({ href, variant = 'secondary', size = 'md', icon, children, external }: {
  href: string; variant?: ButtonVariant; size?: 'md' | 'sm'; icon?: IconName; children: ReactNode; external?: boolean;
}) {
  const content = <>{icon && <Icon name={icon} />}{children}</>;
  return external
    ? <a href={href} className={buttonClass(variant, size)} target="_blank" rel="noreferrer">{content}</a>
    : <Link href={href} className={buttonClass(variant, size)}>{content}</Link>;
}

// ---------- Cards ----------
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx(ui.card, className)}>{children}</section>;
}
export function CardHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={ui.cardHeader}>
      <div><h2 className={ui.cardTitle}>{title}</h2>{description && <p className={ui.cardDescription}>{description}</p>}</div>
      {actions && <div className={ui.cardHeaderActions}>{actions}</div>}
    </div>
  );
}
export function CardBody({ children, flush }: { children: ReactNode; flush?: boolean }) {
  return <div className={flush ? ui.cardBodyFlush : ui.cardBody}>{children}</div>;
}
export function CardFooter({ children }: { children: ReactNode }) {
  return <div className={ui.cardFooter}>{children}</div>;
}

// ---------- Page header & breadcrumbs ----------
export function Breadcrumbs({ items }: { items: Array<{ label: string; href?: string }> }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className={ui.breadcrumbs}>
        {items.map((item, index) => (
          <li key={`${item.label}-${index}`}>
            {item.href && index < items.length - 1
              ? <Link href={item.href}>{item.label}</Link>
              : <span className={index === items.length - 1 ? ui.breadcrumbCurrent : undefined} aria-current={index === items.length - 1 ? 'page' : undefined}>{item.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={ui.pageHeader}>
      <div>
        <h1 className={ui.pageTitle}>{title}</h1>
        {description && <p className={ui.pageDescription}>{description}</p>}
      </div>
      {actions && <div className={ui.pageActions}>{actions}</div>}
    </div>
  );
}

// ---------- Status badges ----------
const badgeTone: Record<Tone, string> = {
  success: ui.badgeSuccess, danger: ui.badgeDanger, warning: ui.badgeWarning, info: ui.badgeInfo, neutral: ui.badgeNeutral, special: ui.badgeSpecial,
};

/** Colour is never the only signal: every badge carries an icon and a text label. */
export function StatusBadge({ tone, icon, children }: { tone: Tone; icon?: IconName; children: ReactNode }) {
  return <span className={cx(ui.badge, badgeTone[tone])}>{icon && <Icon name={icon} />}{children}</span>;
}

export type StatusDescriptor = { tone: Tone; icon: IconName; label: string };
export function Status({ status }: { status: StatusDescriptor }) {
  return <StatusBadge tone={status.tone} icon={status.icon}>{status.label}</StatusBadge>;
}

// Status vocabulary shared by every page, so a state always looks the same.
export const licenceStatus = (state: string): StatusDescriptor => {
  switch (state) {
    case 'ACTIVE': return { tone: 'success', icon: 'checkCircle', label: 'Active' };
    case 'EXPIRING': return { tone: 'warning', icon: 'clock', label: 'Expiring soon' };
    case 'SCHEDULED': return { tone: 'info', icon: 'clock', label: 'Scheduled' };
    case 'SUSPENDED': return { tone: 'danger', icon: 'pause', label: 'Suspended' };
    case 'REVOKED': return { tone: 'danger', icon: 'xCircle', label: 'Revoked' };
    case 'EXPIRED': return { tone: 'neutral', icon: 'clock', label: 'Expired' };
    default: return { tone: 'neutral', icon: 'info', label: state };
  }
};
export const revisionStatus = (status: string): StatusDescriptor => {
  switch (status) {
    case 'PUBLISHED': return { tone: 'success', icon: 'checkCircle', label: 'Published' };
    case 'DRAFT': return { tone: 'warning', icon: 'edit', label: 'Draft' };
    case 'SUPERSEDED': return { tone: 'neutral', icon: 'layers', label: 'Archived · previous version' };
    case 'WITHDRAWN': return { tone: 'danger', icon: 'xCircle', label: 'Withdrawn' };
    default: return { tone: 'neutral', icon: 'info', label: status };
  }
};
export const accountStatus = (status: string): StatusDescriptor =>
  status === 'ACTIVE' ? { tone: 'success', icon: 'checkCircle', label: 'Active' } : { tone: 'danger', icon: 'pause', label: 'Suspended' };
export const membershipStatus = (status: string): StatusDescriptor => {
  switch (status) {
    case 'ACTIVE': return { tone: 'success', icon: 'checkCircle', label: 'Active' };
    case 'SUSPENDED': return { tone: 'danger', icon: 'pause', label: 'Suspended' };
    case 'REVOKED': return { tone: 'danger', icon: 'xCircle', label: 'Revoked' };
    default: return { tone: 'neutral', icon: 'info', label: status };
  }
};
export const invitationStatus = (status: 'Pending' | 'Accepted' | 'Revoked' | 'Expired'): StatusDescriptor => {
  switch (status) {
    case 'Pending': return { tone: 'warning', icon: 'clock', label: 'Pending' };
    case 'Accepted': return { tone: 'success', icon: 'checkCircle', label: 'Accepted' };
    case 'Revoked': return { tone: 'danger', icon: 'xCircle', label: 'Revoked' };
    default: return { tone: 'neutral', icon: 'clock', label: 'Expired' };
  }
};

// ---------- Alerts ----------
const alertTone: Record<Tone, string> = {
  success: ui.alertSuccess, danger: ui.alertDanger, warning: ui.alertWarning, info: ui.alertInfo, neutral: ui.alertInfo, special: ui.alertInfo,
};
const alertIcon: Record<Tone, IconName> = { success: 'checkCircle', danger: 'alert', warning: 'alert', info: 'info', neutral: 'info', special: 'info' };

export function Alert({ tone = 'info', title, children, onDismiss }: { tone?: Tone; title?: string; children?: ReactNode; onDismiss?: () => void }) {
  return (
    <div className={cx(ui.alert, alertTone[tone])} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon name={alertIcon[tone]} className={ui.alertIcon} />
      <div className={ui.alertBody}>
        {title && <strong className={ui.alertTitle}>{title}</strong>}
        {children && <p>{children}</p>}
      </div>
      {onDismiss && <Button variant="ghost" size="sm" className={ui.alertDismiss} onClick={onDismiss} aria-label="Dismiss message"><Icon name="close" /></Button>}
    </div>
  );
}

// ---------- Stat cards ----------
const statIconTone: Record<Tone, string> = {
  info: ui.statIconInfo, success: ui.statIconSuccess, warning: ui.statIconWarning, danger: ui.statIconDanger, neutral: ui.statIconNeutral, special: ui.statIconSpecial,
};
export function StatCard({ label, value, hint, icon, tone = 'info', href }: {
  label: string; value: number | string; hint?: string; icon: IconName; tone?: Tone; href?: string;
}) {
  const body = (
    <>
      <div className={ui.statTop}>
        <span className={ui.statLabel}>{label}</span>
        <span className={cx(ui.statIcon, statIconTone[tone])}><Icon name={icon} /></span>
      </div>
      <span className={ui.statValue}>{value}</span>
      {hint && <p className={ui.statHint}>{hint}</p>}
    </>
  );
  return href ? <Link href={href} className={ui.stat}>{body}</Link> : <div className={ui.stat}>{body}</div>;
}

// ---------- Empty & loading states ----------
export function EmptyState({ icon = 'info', title, description, action }: { icon?: IconName; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className={ui.empty}>
      <span className={ui.emptyIcon}><Icon name={icon} /></span>
      <h3 className={ui.emptyTitle}>{title}</h3>
      {description && <p className={ui.emptyDescription}>{description}</p>}
      {action && <div className={ui.emptyAction}>{action}</div>}
    </div>
  );
}

export function LoadingState({ label = 'Loading…', rows = 4 }: { label?: string; rows?: number }) {
  return (
    <div className={ui.loading} role="status" aria-live="polite">
      <span className={ui.srOnly}>{label}</span>
      {Array.from({ length: rows }, (_, index) => <div key={index} className={ui.skeleton} style={{ width: `${92 - index * 11}%` }} aria-hidden />)}
    </div>
  );
}

/** Failed-request state with an optional retry. */
export function ErrorState({ title = 'This section could not be loaded', message, onRetry }: { title?: string; message?: string; onRetry?: () => void }) {
  return (
    <EmptyState
      icon="alert"
      title={title}
      description={message ?? 'Check your connection and try again. If the problem continues, review the audit history or server logs.'}
      action={onRetry && <Button onClick={onRetry} icon="restore">Try again</Button>}
    />
  );
}
