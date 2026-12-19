import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

type Handler = { priority: number; handle: () => boolean };
type Register = (handler: Handler) => () => void;
const BackContext = createContext<Register>(() => () => {});

// The native Activity dispatches this cancelable event. A consumed back
// action must never also exit/background the app.
export function AndroidBackProvider({ children }: { children: ReactNode }) {
  const handlers = useRef(new Set<Handler>());
  const register = useCallback<Register>(handler => {
    handlers.current.add(handler);
    return () => { handlers.current.delete(handler); };
  }, []);
  useEffect(() => {
    const listener = (event: Event) => {
      if (!event.cancelable || event.defaultPrevented) return;
      try {
        const ordered = [...handlers.current].sort((a, b) => b.priority - a.priority);
        for (const handler of ordered) {
          if (handler.handle()) { event.preventDefault(); return; }
        }
      } catch (error) {
        // Fail safe: a broken screen handler must not unexpectedly exit.
        event.preventDefault();
        console.error("Android back handling failed", error);
      }
    };
    window.addEventListener("cabinet:android-back", listener);
    return () => window.removeEventListener("cabinet:android-back", listener);
  }, []);
  return <BackContext.Provider value={register}>{children}</BackContext.Provider>;
}

export function useAndroidBack(priority: number, handle: () => boolean) {
  const register = useContext(BackContext);
  const latest = useRef(handle);
  useLayoutEffect(() => { latest.current = handle; }, [handle]);
  useLayoutEffect(() => register({ priority, handle: () => latest.current() }), [priority, register]);
}
