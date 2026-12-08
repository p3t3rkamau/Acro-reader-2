'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import AdminLogoutButton from './AdminLogoutButton';
import { findActiveItem, navGroups } from './navigation';
import { Breadcrumbs, Button, Icon, ui } from './ui';
import shell from './shell.module.scss';

const STORAGE_KEY = 'acroreader.admin.nav-collapsed';
const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

/** Client frame: collapsible navigation, mobile drawer and location-aware breadcrumbs. */
export default function AdminFrame({ email, children }: { email?: string; children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = searchParams.get('tab');
  const active = findActiveItem(pathname, tab);
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    try { setCollapsed(window.localStorage.getItem(STORAGE_KEY) === '1'); } catch { /* storage unavailable: keep default */ }
  }, []);

  // Close the mobile drawer after navigating, and on Escape.
  useEffect(() => { setDrawerOpen(false); }, [pathname, tab]);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setDrawerOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  function toggleCollapsed() {
    setCollapsed((current) => {
      const next = !current;
      try { window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  }

  const crumbs = [
    { label: 'Administration', href: '/admin' },
    ...(active && active.group.label !== 'Overview' ? [{ label: active.group.label }] : []),
    ...(active ? [{ label: active.item.label }] : []),
  ];

  return (
    <div className={cx(ui.tokens, shell.app, collapsed && shell.appCollapsed)}>
      <a className={shell.skipLink} href="#admin-main">Skip to main content</a>

      <aside id="admin-sidebar" className={cx(shell.sidebar, drawerOpen && shell.sidebarOpen)} aria-label="Administration sidebar">
        <Link href="/admin" className={shell.brand}>
          <span className={shell.brandMark} aria-hidden>A</span>
          <span className={shell.brandText}><strong>AcroReader</strong><small>Administration</small></span>
        </Link>

        <nav className={shell.navScroll} aria-label="Administration">
          {navGroups.map((group) => (
            <div className={shell.navGroup} key={group.label}>
              <p className={shell.navHeading}>{group.label}</p>
              <ul className={shell.navList}>
                {group.items.map((item) => {
                  const isActive = active?.item.key === item.key;
                  return (
                    <li key={item.key}>
                      <Link
                        href={item.href}
                        className={cx(shell.navLink, isActive && shell.navActive)}
                        aria-current={isActive ? 'page' : undefined}
                        title={collapsed ? item.label : undefined}
                      >
                        <Icon name={item.icon} />
                        <span className={shell.navText}>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className={shell.sidebarFooter}>
          <button type="button" className={shell.collapseButton} onClick={toggleCollapsed} aria-pressed={collapsed} title={collapsed ? 'Expand navigation' : undefined}>
            <Icon name={collapsed ? 'chevronsRight' : 'chevronsLeft'} />
            <span className={shell.collapseLabel}>{collapsed ? 'Expand navigation' : 'Collapse navigation'}</span>
          </button>
        </div>
      </aside>

      {drawerOpen && <button type="button" className={shell.scrim} aria-label="Close navigation" onClick={() => setDrawerOpen(false)} />}

      <div className={shell.content}>
        <header className={shell.topbar}>
          <div className={shell.topbarLeft}>
            <Button className={shell.menuButton} variant="secondary" size="sm" onClick={() => setDrawerOpen(true)} aria-label="Open navigation" aria-expanded={drawerOpen} aria-controls="admin-sidebar"><Icon name="menu" /></Button>
            <div className={shell.crumbs}><Breadcrumbs items={crumbs} /></div>
          </div>
          <div className={shell.topbarRight}>
            <Link href="/" className={cx(ui.btn, ui.btnGhost, ui.btnSm, shell.viewLibrary)}><Icon name="external" />View public library</Link>
            {email && <span className={shell.account} title={email}><span className={shell.avatar} aria-hidden>{email.charAt(0).toUpperCase()}</span><span className={shell.accountEmail}>{email}</span></span>}
            <AdminLogoutButton />
          </div>
        </header>
        <main id="admin-main" className={shell.main} tabIndex={-1}>{children}</main>
        <footer className={shell.footer}>AcroReader aviation document management</footer>
      </div>
    </div>
  );
}
