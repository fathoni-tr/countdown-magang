"use client";

// Input autocomplete nama negara (dipakai Worldle & Globle). Bukan game sendiri.
import { useId, useMemo, useRef, useState } from "react";
import type { Country } from "@/lib/geo/countries";
import { findCountry, normalizeName, searchCountries } from "@/lib/geo/map";

type Props = {
  onPick: (c: Country) => void;
  /** Kode negara yang sudah ditebak (tidak disarankan lagi). */
  exclude: Set<string>;
  disabled?: boolean;
  placeholder?: string;
  /** Kembalikan pesan galat untuk ditampilkan (mis. "Nama tidak dikenal"). */
  onError?: (msg: string) => void;
};

export default function CountryInput({ onPick, exclude, disabled, placeholder = "Ketik nama negara…", onError }: Props) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const list = useMemo(() => searchCountries(q, 6, exclude), [q, exclude]);
  const show = open && !disabled && list.length > 0;

  const pick = (c: Country) => {
    setQ("");
    setOpen(false);
    setHi(0);
    onPick(c);
    inputRef.current?.focus();
  };

  const submit = () => {
    if (disabled || !q.trim()) return;
    const exact = findCountry(q);
    if (exact && exclude.has(exact.code)) return onError?.(`${exact.name} sudah ditebak`);
    const c = show ? list[Math.min(hi, list.length - 1)] : exact;
    if (c) return pick(c);
    onError?.("Negara tidak dikenal");
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!list.length) return;
      e.preventDefault();
      setOpen(true);
      const d = e.key === "ArrowDown" ? 1 : -1;
      setHi((h) => (h + d + list.length) % list.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  // Tampilkan nama Inggris bila yang diketik cocok ke sana, bukan ke nama Indonesia.
  const nq = normalizeName(q);
  const sub = (c: Country) => (nq && !normalizeName(c.name).includes(nq) && c.en !== c.name ? c.en : "");

  return (
    <form
      className="relative flex w-full gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input
        ref={inputRef}
        value={q}
        disabled={disabled}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setHi(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKey}
        placeholder={placeholder}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        role="combobox"
        aria-label="Nama negara"
        aria-expanded={show}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={show ? `${id}-${hi}` : undefined}
        className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 py-2.5 text-base text-[var(--fg)] outline-none placeholder:text-[var(--dim)] focus:border-[var(--accent)] disabled:opacity-50"
      />
      <button
        type="submit"
        disabled={disabled || !q.trim()}
        className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--bg)] disabled:opacity-50"
      >
        Tebak
      </button>
      {show && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-auto rounded-xl border border-[var(--line)] bg-[var(--card)] py-1 text-left shadow-lg"
        >
          {list.map((c, i) => (
            <li
              key={c.code}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === hi}
              // mousedown agar input tidak blur duluan sebelum klik terdaftar.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(c);
              }}
              onMouseEnter={() => setHi(i)}
              className={`cursor-pointer px-3 py-2 text-sm text-[var(--fg)] ${i === hi ? "bg-[color-mix(in_oklab,var(--accent)_16%,transparent)]" : ""}`}
            >
              {c.name}
              {sub(c) && <span className="ml-2 text-xs text-[var(--dim)]">{sub(c)}</span>}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
