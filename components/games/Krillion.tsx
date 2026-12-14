"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_ANSWERS, normalize, PROMPTS, rarity, validKey, type Prompt } from "@/lib/krillion";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";

const BEST_KEY = "krillion-best";

type Item = { key: string; points: number; approved: boolean };
type Top = { display: string; count: number };

const ERR: Record<string, string> = {
  invalid: "Jawaban harus 2–30 huruf.",
  "bad-word": "Jawaban ini tidak diterima.",
  "slow-down": "Pelan-pelan, coba lagi sebentar.",
  unavailable: "Server sedang bermasalah, coba lagi.",
};

export default function Krillion() {
  // null sampai efek pertama jalan: pilihan acak tidak boleh terjadi saat render (hidrasi).
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const [best, setBest] = useState(0);
  const [reveal, setReveal] = useState<Top[] | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const total = items.reduce((s, i) => s + i.points, 0);

  const start = useCallback(() => {
    setPrompt(PROMPTS[Math.floor(Math.random() * PROMPTS.length)]);
    setItems([]);
    setText("");
    setErr("");
    setDone(false);
    setReveal(null);
    setBest(Number(store.get(BEST_KEY)) || 0);
  }, []);

  useEffect(() => {
    start();
  }, [start]);

  const finish = useCallback(
    (list: Item[]) => {
      if (!prompt) return;
      setDone(true);
      const sum = list.reduce((s, i) => s + i.points, 0);
      const prev = Number(store.get(BEST_KEY)) || 0;
      if (sum > prev) {
        store.set(BEST_KEY, String(sum));
        setBest(sum);
        reportScore("krillion", sum);
      }
      fetch(`/api/krillion?prompt=${encodeURIComponent(prompt.id)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: { entries: Top[] }) => setReveal(d.entries))
        .catch(() => setReveal([]));
    },
    [prompt],
  );

  async function add() {
    if (!prompt || busy || done) return;
    const key = normalize(text);
    if (!validKey(key)) return setErr(ERR.invalid);
    if (items.some((i) => i.key === key)) return setErr("Sudah kamu jawab.");
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/krillion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: prompt.id, answer: key }),
      });
      const d = (await res.json()) as { approved?: boolean; points?: number; reason?: string };
      if (!res.ok) return setErr(ERR[d.reason ?? ""] ?? ERR.unavailable);
      const next = [...items, { key, points: d.points ?? 0, approved: !!d.approved }];
      setItems(next);
      setText("");
      if (next.length >= MAX_ANSWERS) finish(next);
    } catch {
      setErr(ERR.unavailable);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  if (!prompt) return <div className="w-[min(94vw,460px)]" />;

  const btn =
    "rounded-lg border border-[var(--line)] px-3 py-1 text-[var(--fg)] transition-colors hover:border-[var(--accent)] disabled:opacity-40";

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Krillion</div>
          <div className="text-xs text-[var(--dim)]">Sebutkan jawaban langka. Menyelam lebih dalam.</div>
        </div>
        <div className="text-right text-xs text-[var(--dim)]">
          <div>Rekor {best}</div>
          <div>
            {items.length}/{MAX_ANSWERS} jawaban
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-3 text-center text-[var(--fg)]">
        {prompt.text}
      </div>

      {!done && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 30))}
            placeholder="Ketik jawaban lalu Enter"
            autoFocus
            maxLength={30}
            disabled={busy}
            className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-[var(--fg)] outline-none focus:border-[var(--accent)]"
          />
          <button type="submit" disabled={busy || !text.trim()} className={btn}>
            Kirim
          </button>
        </form>
      )}
      {err && <div className="text-xs text-[var(--accent)]">{err}</div>}

      <ul className="flex flex-col gap-1">
        {items.map((i) => (
          <li
            key={i.key}
            className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-sm"
          >
            <span className="min-w-0 truncate text-[var(--fg)]">{i.key}</span>
            {i.approved ? (
              <span className="shrink-0 text-xs">
                <span className={rarity(i.points) === "Langka" ? "text-[var(--accent)]" : "text-[var(--dim)]"}>
                  {rarity(i.points)}
                </span>{" "}
                <span className="font-semibold text-[var(--fg)]">+{i.points}</span>
              </span>
            ) : (
              <span className="shrink-0 text-xs text-[var(--dim)]">Dicatat — belum terverifikasi (0)</span>
            )}
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between">
        <div className="text-[var(--fg)]">
          Total: <span className="font-semibold">{total}</span>
        </div>
        {done ? (
          <button onClick={start} className={btn}>
            Ronde baru
          </button>
        ) : (
          <button onClick={() => finish(items)} disabled={!items.length || busy} className={btn}>
            Selesai
          </button>
        )}
      </div>

      {done && (
        <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-3 text-sm">
          <div className="mb-2 text-[var(--fg)]">
            Ronde selesai: <span className="font-semibold">{total}</span> poin
            {total > 0 && total >= best ? " — rekor!" : ""}
          </div>
          <div className="mb-1 text-xs text-[var(--dim)]">Jawaban terpopuler</div>
          {reveal === null ? (
            <div className="text-xs text-[var(--dim)]">Memuat…</div>
          ) : reveal.length === 0 ? (
            <div className="text-xs text-[var(--dim)]">Belum tersedia.</div>
          ) : (
            <ol className="flex flex-col gap-0.5">
              {reveal.map((t, n) => (
                <li key={t.display} className="flex justify-between text-[var(--fg)]">
                  <span>
                    {n + 1}. {t.display}
                  </span>
                  <span className="text-[var(--dim)]">{t.count}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
