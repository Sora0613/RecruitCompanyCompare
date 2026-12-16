import { useCallback, useEffect, useRef, useState } from "react";
import { HOME_HASH, parseHash } from "./route";
import type { Route } from "./route";

/** location.hash を画面状態として扱う。遷移は履歴に積まれ、ブラウザの戻るが効く */
export function useRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  // アプリ内で遷移したか（false なら直リンクなので、もどるはトップへ）
  const navigated = useRef(false);

  useEffect(() => {
    const onChange = () => {
      navigated.current = true;
      setHash(window.location.hash);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  /** 履歴を積まずに hash を置き換える（絞り込みの変更用） */
  const replace = useCallback((next: string) => {
    history.replaceState(history.state, "", next);
    setHash(next);
  }, []);

  const back = useCallback(() => {
    if (navigated.current) history.back();
    else window.location.hash = HOME_HASH;
  }, []);

  const route: Route = parseHash(hash);
  return { route, replace, back };
}
