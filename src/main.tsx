import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { AppProvider } from './lib/kontext';
import { ToastProvider } from './components/ui';
import './styles.css';

// Auf schmalen Bildschirmen werden Tabellen gestapelt; jede Zelle bekommt
// dafür die Spaltenüberschrift als Beschriftung.
new MutationObserver(() => {
  for (const c of document.querySelectorAll<HTMLTableCellElement>('.stack td:not([data-l])')) {
    let i = 0, p: Element | null = c;
    while ((p = p.previousElementSibling)) i += (p as HTMLTableCellElement).colSpan;
    c.dataset.l = c.closest('table')?.querySelector('thead tr')?.children[i]?.textContent ?? '';
  }
}).observe(document, { childList: true, subtree: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <ToastProvider>
        <AppProvider>
          <App />
        </AppProvider>
      </ToastProvider>
    </HashRouter>
  </StrictMode>,
);
