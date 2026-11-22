import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { meldung } from '../lib/supabase';

/* ---------- Hinweis-Meldungen ---------- */
const ToastCtx = createContext<(text: string, fehler?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ text: string; fehler: boolean } | null>(null);
  const timer = useRef<number>();
  const zeigen = useCallback((text: string, fehler = false) => {
    setT({ text, fehler });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setT(null), fehler ? 6000 : 3000);
  }, []);
  return (
    <ToastCtx.Provider value={zeigen}>
      {children}
      <div className={`toast ${t ? 'on' : ''} ${t?.fehler ? 'err' : ''}`} role="status" aria-live="polite">{t?.text}</div>
    </ToastCtx.Provider>
  );
}

/* ---------- Dialog ---------- */
export function Dialog({ titel, offen, schliessen, children, breit }: {
  titel: string; offen: boolean; schliessen: () => void; children: ReactNode; breit?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (offen && !d.open) d.showModal();
    if (!offen && d.open) d.close();
  }, [offen]);
  return (
    <dialog ref={ref} onClose={schliessen} className={breit ? 'breit' : ''}>
      {offen && (
        <>
          <div className="dkopf"><h3>{titel}</h3><button className="x" onClick={schliessen} aria-label="Schließen">×</button></div>
          {children}
        </>
      )}
    </dialog>
  );
}

/* ---------- Kleinteile ---------- */
export const Pill = ({ ton, children }: { ton?: 'gelb' | 'blau' | 'gruen' | 'rot'; children: ReactNode }) =>
  <span className={`pill ${ton ?? ''}`}>{children}</span>;

export const Leer = ({ children }: { children: ReactNode }) => <div className="leer">{children}</div>;

export const Laden = () => <div className="leer">Lädt …</div>;

export function Kopf({ titel, children, untertitel }: { titel: string; children?: ReactNode; untertitel?: ReactNode }) {
  return (
    <div className="kopf">
      <div><h2>{titel}</h2>{untertitel && <p className="note">{untertitel}</p>}</div>
      {children && <div className="aktionen">{children}</div>}
    </div>
  );
}

export function Feld({ label, children, breit }: { label: string; children: ReactNode; breit?: boolean }) {
  return <label className={`feld ${breit ? 'breit' : ''}`}><span>{label}</span>{children}</label>;
}

/** Wrapper für asynchrone Aktionen mit Lade-Zustand und Fehlermeldung */
export function useAktion() {
  const [laeuft, setLaeuft] = useState(false);
  const toast = useToast();
  const ausfuehren = useCallback(async (fn: () => Promise<unknown>, erfolg?: string) => {
    setLaeuft(true);
    try {
      await fn();
      if (erfolg) toast(erfolg);
      return true;
    } catch (e) {
      toast(meldung(e), true);
      return false;
    } finally {
      setLaeuft(false);
    }
  }, [toast]);
  return { laeuft, ausfuehren };
}
