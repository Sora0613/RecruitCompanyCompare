import { useEffect, useState } from "react";
import type { Dataset } from "../core";
import { DATA_URL } from "./constants";

export type Load = { state: "loading" } | { state: "error" } | { state: "ready"; data: Dataset };

function isDataset(v: unknown): v is Dataset {
  return typeof v === "object" && v !== null && Array.isArray((v as { companies?: unknown }).companies);
}

export function useDataset(): Load {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  useEffect(() => {
    let alive = true;
    fetch(DATA_URL)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<unknown>;
      })
      .then((data) => {
        if (!isDataset(data)) throw new Error("invalid dataset");
        if (alive) setLoad({ state: "ready", data });
      })
      .catch(() => alive && setLoad({ state: "error" }));
    return () => {
      alive = false;
    };
  }, []);
  return load;
}
