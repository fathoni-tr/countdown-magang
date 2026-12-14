"use client";

import { useCallback, useEffect, useState } from "react";
import { fire } from "@/lib/confetti";
import { makeHive, type Hive } from "@/lib/spellbee";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";

const BEST_KEY = "spellbee-best";

export default function SpellBee() {
  // null sampai efek pertama: membuat sarang memakai Math.random.
  const [hive, setHive] = useState<Hive | null>(null);
  const [found, setFound] = useState<string[]>([]);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [best, setBest] = useState(0);

  const start = useCallback(() => {
    setHive(makeHive());
    setFound([]);
    setCur("");
    setMsg("");
  }, []);

  useEffect(() => {
    setBest(Number(store.get(BEST_KEY)) || 0);
    start();
  }, [start]);

  const submit = useCallback(() => {
    if (!hive) return;
    const w = cur;
    setCur("");
    if (w.length < 4) return setMsg("Minimal 4 huruf");
    if (!w.includes(hive.center)) return setMsg(`Harus memuat huruf ${hive.center.toUpperCase()}`);
    if (found.includes(w)) return setMsg("Sudah ditemukan");
    if (!hive.words.includes(w)) return setMsg("Tidak ada di daftar kata");
    const next = [...found, w];
    setFound(next);
    setMsg("Bagus!");
    if (next.length > best) {
      setBest(next.length);
      store.set(BEST_KEY, String(next.length));
      reportScore("spellbee", next.length);
    }
    if (next.length === hive.words.length) void fire(false, () => {});
  }, [best, cur, found, hive]);

  const type = useCallback(
    (ch: string) => {
      if (!hive || !hive.letters.includes(ch)) return;
      setMsg("");
      setCur((c) => (c.length < 12 ? c + ch : c));
    },
    [hive],
  );
  const back = useCallback(() => setCur((c) => c.slice(0, -1)), []);
  const [outer, setOuter] = useState<string[]>([]);

  useEffect(() => {
    if (hive) setOuter(hive.letters.filter((l) => l !== hive.center));
  }, [hive]);

  const shuffle = () => setOuter((o) => [...o].sort(() => Math.random() - 0.5));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Enter") return submit();
      if (e.key === "Backspace") return back();
      if (/^[a-zA-Z]$/.test(e.key)) type(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, submit, type]);

  const total = hive?.words.length ?? 0;

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-4">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">SpellBee</div>
          <div className="text-xs text-[var(--dim)]">Susun kata dari 7 huruf</div>
        </div>
        <div className="flex gap-2">
          <Stat label="Ketemu" value={`${found.length}/${total}`} />
          <Stat label="Terbaik" value={String(best)} />
        </div>
      </div>

      <div className="flex h-12 items-center justify-center font-display text-3xl uppercase tracking-widest text-[var(--fg)]">
        {cur || <span className="text-sm normal-case tracking-normal text-[var(--dim)]">{msg || "Ketik atau tekan huruf"}</span>}
      </div>
      {cur && <p className="-mt-2 text-center text-xs text-[var(--dim)]">{msg}</p>}

      {hive && (
        // --hex = lebar satu sel, --d = jarak pusat ke tetangga (tinggi heksagon 0,9 x lebar + celah).
        // Ukuran ikut lebar layar, jadi sarang mengisi kolom game, bukan pulau kecil di tengah.
        <div
          className="relative mx-auto"
          style={
            {
              "--hex": "min(23vw, 104px)",
              "--d": "calc(var(--hex) * 0.9 + 6px)",
              width: "calc(var(--d) * 1.732 + var(--hex))",
              height: "calc(var(--d) * 2 + var(--hex) * 0.9)",
            } as React.CSSProperties
          }
        >
          <Hex letter={hive.center} center x={0} y={0} onPress={type} />
          {outer.map((l, i) => {
            const a = (Math.PI / 3) * i - Math.PI / 2;
            return <Hex key={l} letter={l} x={Math.cos(a)} y={Math.sin(a)} onPress={type} />;
          })}
        </div>
      )}

      <div className="flex justify-center gap-2 text-sm">
        <button type="button" onClick={back} className="rounded-lg border border-[var(--line)] px-5 py-2.5 text-[var(--fg)]">
          Hapus
        </button>
        <button type="button" onClick={shuffle} className="rounded-lg border border-[var(--line)] px-5 py-2.5 text-[var(--fg)]">
          Acak
        </button>
        <button
          type="button"
          onClick={submit}
          className="rounded-lg bg-[var(--accent)] px-5 py-2.5 font-medium text-[var(--bg)]"
        >
          Masuk
        </button>
      </div>

      <div className="max-h-32 overflow-y-auto rounded-lg border border-[var(--line)] p-3 text-sm uppercase text-[var(--fg)]">
        {found.length ? [...found].sort().join(" · ") : <span className="normal-case text-[var(--dim)]">Belum ada kata</span>}
      </div>

      <p className="text-center text-xs text-[var(--dim)]">
        <button onClick={start} className="underline underline-offset-4 hover:text-[var(--fg)]">
          Sarang baru
        </button>
      </p>
    </div>
  );
}

function Hex({
  letter,
  center,
  x,
  y,
  onPress,
}: {
  letter: string;
  center?: boolean;
  x: number;
  y: number;
  onPress: (l: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onPress(letter)}
      style={{
        // x, y = arah satuan; dikali jarak tetangga --d dari wadah.
        left: `calc(50% + var(--d) * ${x.toFixed(4)} - var(--hex) / 2)`,
        top: `calc(50% + var(--d) * ${y.toFixed(4)} - var(--hex) / 2)`,
        width: "var(--hex)",
        height: "var(--hex)",
        clipPath: "polygon(25% 5%,75% 5%,100% 50%,75% 95%,25% 95%,0 50%)",
      }}
      className={
        "absolute font-display text-[length:calc(var(--hex)*0.34)] uppercase transition-transform active:scale-90 " +
        (center ? "bg-[var(--accent)] text-[var(--bg)]" : "bg-[var(--card)] text-[var(--fg)]")
      }
    >
      {letter}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-14 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}
