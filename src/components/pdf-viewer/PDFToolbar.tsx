'use client';
import type { LayoutMode, ViewerState } from '@/types/pdf';
import { IconBack, IconClose, IconOutline } from '../ui/Icons';
import { PDFPageNavigation } from './PDFPageNavigation';
import { PDFZoomControls } from './PDFZoomControls';
import styles from './PDFToolbar.module.scss';

interface Props {
  layout: LayoutMode;
  title: string;
  state: ViewerState;
  outlineOpen: boolean;
  visible: boolean;
  onToggleOutline: () => void;
  onClose: () => void;
  readerMode: 'normal' | 'spread' | 'flipbook';
  theme: 'light' | 'dark';
  onReaderMode: (mode: 'normal' | 'spread' | 'flipbook') => void;
  onTheme: () => void;
  soundEnabled: boolean;
  onSound: () => void;
  flipEffect: 'magazine' | 'book' | 'album' | 'notebook' | 'slider' | 'cards' | 'coverflow' | 'one-page';
  onFlipEffect: (effect: Props['flipEffect']) => void;
  onGoToPage: (n: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onBack: () => void;
  onZoomStep: (dir: 1 | -1) => void;
  onZoomSet: (v: string | number) => void;
}

/**
 * Top bar. Desktop/tablet: everything in one compact row (Acrobat style).
 * Phone: a slim header (title + essentials); page and zoom controls move to the bottom
 * thumb zone (see PDFMobileControls) and the header hides while reading.
 */
export function PDFToolbar(p: Props) {
  const phone = p.layout === 'phone';
  const ready = p.state.status === 'ready';

  return (
    <header className={`${styles.bar} ${phone ? styles.phone : ''} ${p.visible ? '' : styles.hidden}`} aria-hidden={!p.visible}>
      {phone && (
        <button className={styles.btn} onClick={p.onClose} aria-label="Close document" title="Close document"><IconClose /></button>
      )}
      {!phone && (
        <button className={`${styles.btn} ${p.outlineOpen ? styles.on : ''}`} onClick={p.onToggleOutline} aria-pressed={p.outlineOpen}
          aria-label="Bookmarks" title="Bookmarks"><IconOutline /></button>
      )}

      <div className={styles.brand} aria-label="AcroReader">
        <img className={styles.logo} src="https://raw.githubusercontent.com/p3t3rkamau/Acro-Reader/main/src/images/Logo%20Final.jpeg" alt="AcroReader logo" />
        <span className={styles.brandDivider} />
      </div>
      <div className={styles.document}>
        <h1 className={styles.title} title={p.title}>{p.title}</h1>
        <span className={styles.subtitle}>AVIATION DOCUMENT READER</span>
      </div>

      {!phone && (
        <div className={styles.center}>
          <PDFPageNavigation variant="bar" current={p.state.currentPage} total={p.state.numPages}
            onGo={p.onGoToPage} onPrev={p.onPrev} onNext={p.onNext} />
        </div>
      )}

      <div className={styles.right}>
        {!phone && (
          <>
            <button className={styles.btn} onClick={p.onBack} disabled={!p.state.canGoBack} aria-label="Previous view" title="Previous view (Alt ←)"><IconBack /></button>
            <PDFZoomControls variant="inline" scale={p.state.scale} scaleValue={p.state.scaleValue} disabled={!ready}
              onStep={p.onZoomStep} onSet={p.onZoomSet} />
          </>
        )}
        {p.readerMode === 'flipbook' && (
          <select className={styles.effectSelect} value={p.flipEffect} onChange={(e) => p.onFlipEffect(e.target.value as Props['flipEffect'])} aria-label="Flipbook page effect" title="Flipbook page effect">
            <option value="magazine">Magazine</option><option value="book">Book</option><option value="album">Album</option><option value="notebook">Notebook</option><option value="slider">Slider</option><option value="cards">Cards</option><option value="coverflow">Coverflow</option><option value="one-page">One page</option>
          </select>
        )}
        {p.readerMode === 'flipbook' && <button className={`${styles.btn} ${styles.modeButton}`} onClick={p.onSound} aria-pressed={p.soundEnabled} aria-label={`Page flip sound ${p.soundEnabled ? 'on' : 'off'}`} title={`Page flip sound ${p.soundEnabled ? 'on' : 'off'}`}>{p.soundEnabled ? '♫' : '♪'}</button>}
        <button className={`${styles.btn} ${styles.modeButton}`} onClick={p.onTheme} aria-label={`Switch to ${p.theme === 'dark' ? 'light' : 'dark'} mode`} title={`Switch to ${p.theme === 'dark' ? 'light' : 'dark'} mode`}>{p.theme === 'dark' ? '☀' : '☾'}</button>
        <select className={styles.modeSelect} value={p.readerMode} disabled={!ready} onChange={(e) => p.onReaderMode(e.target.value as Props['readerMode'])} aria-label="Reading mode" title="Reading mode">
          <option value="normal">Normal</option><option value="spread">Two pages</option><option value="flipbook">Flipbook</option>
        </select>
        {phone && (
          <button className={`${styles.btn} ${p.outlineOpen ? styles.on : ''}`} onClick={p.onToggleOutline} aria-pressed={p.outlineOpen}
            aria-label="Bookmarks"><IconOutline /></button>
        )}
        {!phone && (
          <button className={styles.btn} onClick={p.onClose} aria-label="Close document" title="Close document"><IconClose /></button>
        )}
      </div>
    </header>
  );
}
