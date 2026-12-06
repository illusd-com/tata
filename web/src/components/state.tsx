"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ApiError, api } from "@/lib/client";
import type { Me } from "@/lib/types";

type State = {
  me: Me | null;
  loading: boolean;
  bootError: string;
  refresh: () => Promise<void>;
};

const Ctx = createContext<State>({ me: null, loading: true, bootError: "", refresh: async () => {} });

export function useMe() {
  return useContext(Ctx);
}

export function AppState({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const res = await api<{ user: Me }>("/api/me");
      setMe(res.user);
      setBootError("");
      document.documentElement.dataset.accent = res.user.accent;
    } catch (err) {
      setMe(null);
      if (err instanceof ApiError && err.status >= 500) setBootError(err.message);
      else setBootError("");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return <Ctx.Provider value={{ me, loading, bootError, refresh }}>{children}</Ctx.Provider>;
}

export function BlurImg({ src, alt }: { src: string; alt: string }) {
  const [ready, setReady] = useState(false);
  return <img className={ready ? "blur-img ready" : "blur-img"} src={src} alt={alt} onLoad={() => setReady(true)} />;
}

export function Swatches({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const colors = [
    { id: "mist", hex: "#A5BDC9", name: "霧藍" },
    { id: "sand", hex: "#E6D5BB", name: "沙色" },
    { id: "earth", hex: "#6E6258", name: "土褐" },
    { id: "paper", hex: "#FAF6EB", name: "紙白" },
  ];
  return (
    <div className={open ? "swatches open" : "swatches"}>
      <button className="btn ghost" type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        色調 · {colors.find((c) => c.id === value)?.name ?? "霧藍"}
      </button>
      <div className="swatch-panel">
        <div>
          <div className="swatch-row">
            {colors.map((color) => (
              <button
                key={color.id}
                type="button"
                className={value === color.id ? "swatch picked" : "swatch"}
                style={{ background: color.hex }}
                aria-label={color.name}
                onClick={() => onChange(color.id)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
