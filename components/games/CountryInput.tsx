"use client";

// Input autocomplete nama negara (Worldle, Globle, ...) atau tempat lain (PlaceInput). Bukan game sendiri.
import { useId, useMemo, useRef, useState } from "react";
import type { Country } from "@/lib/geo/countries";
import { findCountry, normalizeName, searchCountries } from "@/lib/geo/map";

type Props<T> = {
  onPick: (c: T) => void;
  /** Kode tempat yang sudah ditebak (tidak disarankan lagi). */
  exclude: Set<string>;
  disabled?: boolean;
  placeholder?: string;
  /** Kembalikan pesan galat untuk ditampilkan (mis. "Nama tidak dikenal"). */
  onError?: (msg: string) => void;
};

// Tampilkan nama Inggris bila yang diketik cocok ke sana, bukan ke nama Indonesia.
const englishName = (c: Country, q: string) => {
  const nq = normalizeName(q);
  return nq && !normalizeName(c.name).includes(nq) && c.en !== c.name ? c.en : "";
};

export default function CountryInput(props: Props<Country>) {
  return <PlaceInput noun="negara" search={searchCountries} find={findCountry} sub={englishName} {...props} />;
}

type PlaceProps<T> = Props<T> & {
  /** Jenis tempat untuk label & pesan: "negara", "provinsi". */
  noun: string;
  /** Harus fungsi tingkat modul (identitas tetap). */
  search: (q: string, limit?: number, exclude?: Set<string>) => T[];
  find: (q: string, exclude?: Set<string>) => T | null;
  /** Keterangan kecil di samping saran. */
  sub?: (c: T, q: string) => string;
};

export function PlaceInput<T extends { code: string; name: string }>({
  onPick,
  exclude,
  disabled,
  noun,
  placeholder = `Ketik nama ${noun}…`,
  onError,
  search,
  find,
  sub,
}: PlaceProps<T>) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const list = useMemo(() => search(q, 6, exclude), [search, q, exclude]);
  const show = open && !disabled && list.length > 0;

  const pick = (c: T) => {
    setQ("");
    setOpen(false);
    setHi(0);
    onPick(c);
    inputRef.current?.focus();
  };

  const submit = () => {
    if (disabled || !q.trim()) return;
    const exact = find(q, exclude);
    if (exact && exclude.has(exact.code)) return onError?.(`${exact.name} sudah ditebak`);
    const c = show ? list[Math.min(hi, list.length - 1)] : exact;
    if (c) return pick(c);
    onError?.(`${noun[0].toUpperCase()}${noun.slice(1)} tidak dikenal`);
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
        aria-label={`Nama ${noun}`}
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
              {sub?.(c, q) && <span className="ml-2 text-xs text-[var(--dim)]">{sub(c, q)}</span>}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
