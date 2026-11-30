import 'server-only';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import gatunkiJson from '../../content/gatunki.json';
import mokradlaJson from '../../content/ptaki-mokradel.json';
import europyJson from '../../content/ptaki-europy.json';
import modulyJson from '../../content/moduly.json';
import ciekawostkiJson from '../../content/ciekawostki.json';
import zdjeciaJson from '../../content/zdjecia.json';
import punktyJson from '../../content/punkty-obserwacji.json';
import miarkaJson from '../../content/miarka.json';
import nagraniaJson from '../../content/nagrania.json';
import budowaJson from '../../content/budowa-ptaka.json';
import punktJson from '../../content/punkt-obserwacyjny.json';
import type { PtakPunktu, Sesja } from './punkt';
import kartaRewirowJson from '../../content/karta-rewirow.json';
import { problemySesji, type SesjaKarty } from './rewiry';
import kalendarzJson from '../../content/kalendarz-siewkowcow.json';
import { SCENY, wszystkieCzesci, type DaneSceny } from './budowa/sceny';
import { oryginalZAtrybutu, polozenie, srcSetCommons } from './zdjecia';
import { nagraniaFiszek, problemyNagrania, sciezkaSonogramu } from './nagrania';
import { odkoduj, problemyTagow } from './tagi';
import type { Fiszki, ZapisFiszki } from './fiszki';
import { GWIAZDOZBIORY, MIEJSCA_NA_MAPIE, type Gwiazdozbior } from './gwiazdozbiory';
import { kartyGatunku, NASZYWKI, stanNieba, zdobyteWStanie, type StrukturaNieba } from './odznaki';
import { opcjeGatunku, srodek, type Miara } from './cwiczenia';
import { MIEJSCA_PLANERA } from './planer';
import { KOLORY, ZACHOWANIA } from './rozpoznawanie';
import { OKOLICE, WIATRY, type PunktObserwacji } from './punkty';
import { problemyKalendarza, type KalendarzSiewkowcow } from './kalendarz';
import { GATUNKI_RYSUNKOW } from './rysunki';
import { gwiazdy, obrys, POZA_SZYBOWANIE } from './sylwetka';
import { POZY, STYL_LOTU, SYLWETKI } from './sylwetki';
import {
  GRUPY_MOKRADEL,
  GRUPY_SYLWETEK,
  idFiszki,
  KIERUNKI_NAZW,
  KLUCZE_DZIENNE,
  KLUCZE_NOCNE,
  KLUCZE_SIEWKOWE,
  MIEJSCA,
  NAZWY_GRUP_MOKRADEL,
  REGIONY,
  STAN_KARTY,
  STATUS_LABEL,
} from './types';
import type {
  Ciekawostka,
  CiekawostkaDoPokazania,
  Fiszka,
  FiszkaBudowy,
  GatunekDzienny,
  GatunekFiszki,
  GrupaSylwetki,
  SylwetkaGatunku,
  Gatunek,
  GrupaListyMiejsca,
  GrupaSylwetkiKlucz,
  PtakMiarki,
  PtakMokradel,
  Miejsce,
  Modul,
  Nagranie,
  PtakEuropy,
  PtakNaLiscie,
  PytanieQuizu,
  PytanieTestu,
  Quiz,
  Region,
  Sciezka,
  ZdjeciaGatunku,
  NagranieLekcji,
  RozpoznawanieMokradel,
  Zdjecie,
} from './types';
import { idNaglowkow } from './naglowki';

const CONTENT_DIR = path.join(process.cwd(), 'content');
const wielkaLitera = (s: string) => s[0].toLocaleUpperCase('pl') + s.slice(1);

export const gatunki = gatunkiJson.gatunki as Gatunek[];
/** Birds of marshes, the species other than raptors, from the sites' field lists (types.ts, "Ptaki mokradeł"). */
export const ptakiMokradel = mokradlaJson.ptaki as PtakMokradel[];
/** The familiar birds B7 measures raptors against, smallest first (types.ts, PtakMiarki). */
export const ptakiMiarki = miarkaJson.ptaki as PtakMiarki[];
export const sciezki = modulyJson.sciezki as Sciezka[];
export const moduly = modulyJson.moduly as Modul[];
// JSON arrays are not tuples to TypeScript; sprawdzSpojnosc() checks that `fokus` and `oryginal` are pairs.
export const zdjecia = zdjeciaJson as unknown as Partial<Record<string, ZdjeciaGatunku>>;
export const punktyObserwacji = punktyJson.punkty as PunktObserwacji[];

/** The recordings lessons play, by id (`puszczyk/samiec`); see `<glos>` in Markdown.tsx. */
export const nagrania = nagraniaJson as Record<string, NagranieLekcji>;
export const znajdzNagranie = (id: string): NagranieLekcji | undefined => nagrania[id];

// JSON can't be checked against the key sets at compile time, so check once
// at build: a typo in a cue key would otherwise just hide that row.
const KLUCZE_CECH = { dzienny: KLUCZE_DZIENNE, nocny: KLUCZE_NOCNE } as const;
for (const g of gatunki) {
  // The type promises one of the two; the JSON may not keep that promise.
  const { aktywnosc }: { aktywnosc: unknown } = g;
  if (aktywnosc !== 'dzienny' && aktywnosc !== 'nocny') {
    throw new Error(`gatunki.json: ${g.id}: aktywnosc „${String(aktywnosc)}” ma być „dzienny” albo „nocny”`);
  }
  const dozwolone: readonly string[] = KLUCZE_CECH[g.aktywnosc];
  const klucze = Object.keys(g.sylwetka ?? {});
  const zle = klucze.filter((k) => !dozwolone.includes(k));
  const brak = dozwolone.filter((k) => !klucze.includes(k));
  if (zle.length || brak.length) {
    throw new Error(`gatunki.json: ${g.id} sylwetka — nieznane: ${zle.join(', ') || '—'}; brak: ${brak.join(', ') || '—'}`);
  }
}

/**
 * The module that teaches each group of birds of marshes as full species:
 * B9 the waders, B12 the gulls. A bird of another group cannot have
 * `rozpoznawanie` (no module would teach it).
 */
export const MODUL_GRUPY: Partial<Record<PtakMokradel['grupa'], string>> = { siewkowe: 'siewkowce', 'mewy-i-rybitwy': 'mewy' };

/** Birds of marshes taught as full species (B9's waders, B12's gulls): flashcards, look-alikes, rings. */
export const pelneMokradla = ptakiMokradel.filter((p): p is PtakMokradel & { rozpoznawanie: RozpoznawanieMokradel } => Boolean(p.rozpoznawanie));
/** B9's waders among them (the calendar and the default timed quiz are theirs). */
export const siewkowce = pelneMokradla.filter((p) => p.grupa === 'siewkowe');
for (const p of pelneMokradla) {
  if (!MODUL_GRUPY[p.grupa]) throw new Error(`ptaki-mokradel.json: ${p.id}: rozpoznawanie mają tylko grupy ${Object.keys(MODUL_GRUPY).join(', ')}, a to „${p.grupa}”`);
  const klucze = Object.keys(p.rozpoznawanie.klucz ?? {});
  const dozwolone: readonly string[] = KLUCZE_SIEWKOWE;
  const zle = klucze.filter((k) => !dozwolone.includes(k));
  const brak = dozwolone.filter((k) => !klucze.includes(k));
  if (zle.length || brak.length) {
    throw new Error(`ptaki-mokradel.json: ${p.id} rozpoznawanie.klucz — nieznane: ${zle.join(', ') || '—'}; brak: ${brak.join(', ') || '—'}`);
  }
}

const poLacinie = new Map(gatunki.map((g) => [g.lat, g]));
const poLacinieMokradel = new Map(ptakiMokradel.map((p) => [p.lat, p]));
const LATIN = /(?<!\*)\*([A-Z][a-z]+ [a-z]+)\*(?!\*)/g;

/**
 * Prepares lesson Markdown: each `###` species heading gets that species'
 * plate at the end of its section (before the next heading or rule), so the
 * lesson reads heading → description → plate. Every atlas species named in
 * the text is also listed, in order of first mention, for the media section.
 * A bird of marshes gets its plate the same way (`zPlansza`). Only one
 * taught as a full species (a B9 wader) joins `wNaglowkach` too, which says
 * which lessons teach it and what a module's gold star asks to be
 * recognised: the others have no flashcards.
 */
export function przygotujLekcje(md: string) {
  const wNaglowkach = new Set<string>();
  const zPlansza = new Set<string>();
  const wszystkie: string[] = [];
  for (const m of md.matchAll(LATIN)) {
    const g = poLacinie.get(m[1]);
    if (g && !wszystkie.includes(g.id)) wszystkie.push(g.id);
  }
  const tag = (id: string) => ['', `<species-photos data-id="${id}">`, '</species-photos>', ''];
  const wynik: string[] = [];
  let oczekujacy: string | null = null;
  for (const line of md.split('\n')) {
    const koniecSekcji = /^#{1,3}\s/.test(line) || /^---\s*$/.test(line);
    if (koniecSekcji && oczekujacy) {
      wynik.push(...tag(oczekujacy));
      oczekujacy = null;
    }
    wynik.push(line);
    if (/^###\s/.test(line)) {
      const lat = [...line.matchAll(LATIN)][0]?.[1];
      const g = lat ? poLacinie.get(lat) : undefined;
      const mokradel = lat ? poLacinieMokradel.get(lat) : undefined;
      if (g && !wNaglowkach.has(g.id)) {
        wNaglowkach.add(g.id);
        oczekujacy = g.id;
      } else if (mokradel && !zPlansza.has(mokradel.id)) {
        zPlansza.add(mokradel.id);
        if (mokradel.rozpoznawanie) wNaglowkach.add(mokradel.id);
        oczekujacy = mokradel.id;
      }
    }
  }
  if (oczekujacy) wynik.push(...tag(oczekujacy));
  return { md: wynik.join('\n'), wNaglowkach, zPlansza, wszystkie };
}

const QUIZ_NAGLOWEK = /^##\s.*Quiz.*próg zaliczenia:\s*(\d+)\s*%/;
const PYTANIE = /^(\d+)\.\s+(.+)$/;
const ODPOWIEDZ = /(?:^|\s)[a-h]\)\s+/;
const POGRUBIONA = /^\*\*[^*]+\*\*$/;
// Quiz text goes into plain-text props (a fieldset legend, radio labels), so
// emphasis markers are dropped rather than shown as asterisks.
const bezPogrubien = (s: string) => s.replace(/\*+/g, '').trim();

/**
 * Takes the quiz out of a lesson: the `## … Quiz (próg zaliczenia: N%)`
 * section's numbered questions (`1. …`), each followed by indented option
 * lines `a) … b) … c) …` with the correct one in bold. The questions are
 * replaced with a `<quiz-krokowy>` tag, so the answers are not rendered in the
 * lesson text (they do reach the client as the quiz component's props).
 * The build fails on a quiz heading without questions, a pass mark outside
 * 1–100, any other line between the questions, or a question without at least
 * two options and exactly one bold one.
 */
export function wyodrebnijQuiz(md: string, plik: string): { md: string; quiz: Quiz | null } {
  const linie = md.split('\n');
  const start = linie.findIndex((l) => QUIZ_NAGLOWEK.test(l));
  if (start < 0) return { md, quiz: null };
  const prog = Number(QUIZ_NAGLOWEK.exec(linie[start])![1]);
  if (prog < 1 || prog > 100) throw new Error(`${plik}: próg zaliczenia quizu musi być od 1 do 100%`);

  const pytania: { pytanie: string; opcje: string[] }[] = [];
  let pierwsza = -1;
  let ostatnia = -1;
  const obce: number[] = [];
  for (let i = start + 1; i < linie.length && !/^#{1,2}\s/.test(linie[i]); i++) {
    const m = PYTANIE.exec(linie[i]);
    if (m) {
      if (pierwsza < 0) pierwsza = i;
      pytania.push({ pytanie: bezPogrubien(m[2]), opcje: [] });
      ostatnia = i;
    } else if (/^\s+\S/.test(linie[i]) && pytania.length > 0) {
      const opcje = linie[i].trim().split(ODPOWIEDZ).map((o) => o.trim()).filter(Boolean);
      pytania[pytania.length - 1].opcje.push(...opcje);
      ostatnia = i;
    } else if (linie[i].trim() !== '') {
      obce.push(i);
    }
  }
  if (pytania.length === 0) {
    throw new Error(`${plik}: sekcja quizu nie ma pytań w formacie „1. …” z odpowiedziami „a) … b) …”`);
  }
  const wSrodku = obce.find((i) => i > pierwsza && i < ostatnia);
  if (wSrodku !== undefined) {
    throw new Error(`${plik}: linia ${wSrodku + 1} w quizie nie jest ani pytaniem, ani wciętą linią odpowiedzi`);
  }

  const gotowe = pytania.map(({ pytanie, opcje }, i): PytanieQuizu => {
    const poprawne = opcje.flatMap((o, j) => (POGRUBIONA.test(o) ? [j] : []));
    if (opcje.length < 2 || poprawne.length !== 1) {
      throw new Error(`${plik}: pytanie ${i + 1} quizu musi mieć odpowiedzi i dokładnie jedną pogrubioną`);
    }
    return { pytanie, odpowiedzi: opcje.map(bezPogrubien), poprawna: poprawne[0] };
  });

  const wynik = [...linie.slice(0, pierwsza), '<quiz-krokowy>', '</quiz-krokowy>', ...linie.slice(ostatnia + 1)];
  return { md: wynik.join('\n'), quiz: { prog, pytania: gotowe } };
}

/** The quiz pass mark of a lesson, in percent, or null for a lesson without a quiz. */
export function progQuizu(md: string, plik: string) {
  return wyodrebnijQuiz(md, plik).quiz?.prog ?? null;
}

/** Reading time: words without tags and their attributes, at about 200 a minute. */
function minutyCzytania(md: string) {
  const slowa = md.replace(/<[^>]*>/g, ' ').split(/\s+/).filter((w) => /\p{L}/u.test(w)).length;
  return Math.max(1, Math.round(slowa / 200));
}

/**
 * Everything a lesson page shows, from its Markdown:
 * - the `#` title is dropped (the page shows the lesson title from moduly.json),
 * - a paragraph right under it becomes the lead, if it is one line starting
 *   with text (not a list, table, tag or quote),
 * - the quiz is taken out (see `wyodrebnijQuiz`),
 * - species plates are attached (see `przygotujLekcje`),
 * - the `##` headings become the table of contents.
 */
export function przygotujStroneLekcji(zrodlo: string, plik: string) {
  const bloki = zrodlo.replace(/^#\s.*\n+/, '').split(/\n\s*\n/);
  const pierwszy = bloki[0]?.trim() ?? '';
  const lead = /^(?!\*\s)[\p{L}„(*]/u.test(pierwszy) && !pierwszy.includes('\n') ? pierwszy : null;

  const { md, quiz } = wyodrebnijQuiz((lead ? bloki.slice(1) : bloki).join('\n\n'), plik);
  const lekcja = przygotujLekcje(md);
  // Species named only in the lead or the quiz still belong in the media section.
  const { wszystkie } = przygotujLekcje(zrodlo);
  const naglowki = lekcja.md
    .split('\n')
    .filter((l) => /^##\s/.test(l))
    .map((l) => l.replace(/^##\s+/, '').replace(/\s+#*\s*$/, ''));
  const ids = idNaglowkow(naglowki);
  return {
    ...lekcja,
    wszystkie,
    lead,
    quiz,
    toc: naglowki.map((label, i) => ({ id: ids[i], label })),
    minuty: minutyCzytania(zrodlo),
  };
}

export const gotoweModuly = moduly.filter(
  (m): m is Modul & { slug: string; lekcje: NonNullable<Modul['lekcje']> } =>
    m.gotowy && m.slug !== null && Array.isArray(m.lekcje),
);

export function znajdzModul(slug: string) {
  return gotoweModuly.find((m) => m.slug === slug);
}

export function znajdzGatunek(id: string) {
  return gatunki.find((g) => g.id === id);
}

export function znajdzPtakaMokradel(id: string) {
  return ptakiMokradel.find((p) => p.id === id);
}

/**
 * Every bird the atlas and the checklist list: the raptors, then the other
 * birds. Pages show the birds of marshes only when asked (a filter, a site).
 */
export const ptakiNaLiscie: PtakNaLiscie[] = [
  ...gatunki.map(
    (g): PtakNaLiscie => ({
      id: g.id,
      pl: g.pl,
      lat: g.lat,
      en: g.en,
      es: g.es,
      kategoria: 'drapiezne',
      grupa: g.grupa,
      miejsca: g.miejsca ?? [],
      regiony: g.regiony,
      aktywnosc: g.aktywnosc,
      rzadki: g.status.includes('rzadki'),
    }),
  ),
  ...ptakiMokradel.map(
    (p): PtakNaLiscie => ({
      id: p.id,
      pl: p.pl,
      lat: p.lat,
      en: p.en,
      es: p.es,
      kategoria: 'ptaki-mokradel',
      grupa: NAZWY_GRUP_MOKRADEL[p.grupa],
      miejsca: p.miejsca,
      regiony: [],
      aktywnosc: null,
      rzadki: false,
    }),
  ),
];

/** The group the checklist lists the rest of Europe's birds under. */
export const GRUPA_POZOSTALYCH = 'Pozostałe ptaki Europy';

/**
 * The rest of Europe's birds (content/ptaki-europy.json, made by
 * scripts/ptaki-europy.py), in taxonomic order: the checklist and the field
 * log take them, so any bird seen can be logged. They have no page, photos or
 * lessons, and the checklist shows them only when searched for or seen.
 */
export const ptakiEuropy: PtakNaLiscie[] = (europyJson.gatunki as Partial<PtakEuropy>[]).map((p) => ({
  id: p.id ?? '',
  pl: p.pl ?? '',
  lat: p.lat ?? '',
  // eBird has no English or Spanish name for a few; the search reads every name, so none may be missing.
  en: p.en ?? '',
  es: p.es ?? '',
  kategoria: 'pozostale',
  grupa: GRUPA_POZOSTALYCH,
  miejsca: [],
  regiony: [],
  aktywnosc: null,
  rzadki: false,
}));

/** Each bird's eBird species code, the course's and the rest (for matching eBird's sightings). */
export const kodyEbird: Record<string, string> = {
  ...(europyJson.kody_kursu as Record<string, string>),
  ...Object.fromEntries((europyJson.gatunki as Partial<PtakEuropy>[]).map((p) => [p.id ?? '', p.ebird ?? ''])),
};

/** One group of a site's field list: its raptors, or one group of its birds of marshes. */
export type GrupaMiejsca = { id: GrupaListyMiejsca; nazwa: string; gatunki: string[] };

/** A site's field list, group by group (raptors first, then birds of marshes as types.ts orders them); empty groups left out. */
export function listaMiejsca(miejsce: Miejsce): GrupaMiejsca[] {
  return [
    { id: 'drapiezniki' as const, nazwa: 'Drapieżniki', gatunki: gatunki.filter((g) => g.miejsca?.includes(miejsce)).map((g) => g.id) },
    ...GRUPY_MOKRADEL.map((grupa) => ({
      id: grupa,
      nazwa: NAZWY_GRUP_MOKRADEL[grupa],
      gatunki: ptakiMokradel.filter((p) => p.grupa === grupa && p.miejsca.includes(miejsce)).map((p) => p.id),
    })),
  ].filter((g) => g.gatunki.length > 0);
}

/** The owls' module: every owl's page links to it, and so does the home page's night chorus. */
export const MODUL_SOW = 'sowy';
/** A8, the owls' biology: every owl links to it as well as to B5. */
export const MODUL_SWIATA_SOW = 'swiat-sow';
/** The regional module a diurnal species' page links to for each of its regions. */
const MODUL_REGIONU: Record<Region, string> = { gibraltar: 'gibraltar', 'poludnie-hiszpanii': 'poludnie-hiszpanii', polska: 'polska' };
/** B1 lesson 1: the home page shows its "Osiem grup" table and links to it. */
export const LEKCJA_GRUP = { modul: 'metoda', lekcja: '01-sylwetka' } as const;

/** The field module a site's species link to. */
const MODUL_MIEJSCA: Record<Miejsce, string> = { 'marismas-barbate': 'barbate' };

/** Modules that are about no region or site but give these species a plate, so their pages link back (B11: the species its counts are told through). */
const MODULY_PLANSZ: Record<string, readonly string[]> = {
  rewiry: ['orlik-krzykliwy', 'puchacz', 'wlochatka'],
};

/** Modules whose content covers a raptor: from its activity (owls), its regions and its sites, and the modules of MODULY_PLANSZ. */
export function modulyGatunku(g: Gatunek) {
  const slugi = new Set<string>(g.aktywnosc === 'nocny' ? [MODUL_SOW, MODUL_SWIATA_SOW] : g.regiony.map((r) => MODUL_REGIONU[r]));
  for (const m of g.miejsca ?? []) slugi.add(MODUL_MIEJSCA[m]);
  for (const [modul, ids] of Object.entries(MODULY_PLANSZ)) if (ids.includes(g.id)) slugi.add(modul);
  return gotoweModuly.filter((m) => slugi.has(m.slug));
}

/** The modules a bird of marshes links to: its sites' field modules, the modules that name it, and the module that teaches its group (`MODUL_GRUPY`) when it is taught as a full species. */
export function modulyPtakaMokradel(p: PtakMokradel) {
  const slugi = new Set([...p.miejsca.map((m) => MODUL_MIEJSCA[m]), ...(p.moduly ?? [])]);
  const modulGrupy = MODUL_GRUPY[p.grupa];
  if (p.rozpoznawanie && modulGrupy) slugi.add(modulGrupy);
  return gotoweModuly.filter((m) => slugi.has(m.slug));
}

/** The recording each species' voice card plays (an approved one marked `fiszka`). */
const NAGRANIA_FISZEK = nagraniaFiszek(nagrania);

/** A species' recording for its page: the one its voice card plays, else its first in the catalogue. */
export function nagranieGatunku(id: string) {
  const wpis = NAGRANIA_FISZEK.get(id) ?? Object.entries(nagrania).map(([k, n]) => ({ id: k, nagranie: n })).find((x) => x.nagranie.gatunek === id);
  if (!wpis) return undefined;
  const s = wpis.nagranie.sonogram;
  return { nagranie: wpis.nagranie, sonogram: s && { src: sciezkaSonogramu(wpis.id), khz: s.khz } };
}

/**
 * The flashcard deck: for every atlas species and every wader taught as a
 * full species its reference photos (in flight and perched), its silhouette
 * (diurnal raptors only; the build checks each has a shape), its names both
 * ways between Polish and English or Spanish, and its voice where it has an
 * approved recording marked for the card. Photo card ids are the ones stored
 * before the other kinds existed, so schedules carry over.
 */
export function taliaFiszek(): Fiszka[] {
  const karty = (id: string, dzienny: boolean, ilustracja: Zdjecie | null): Fiszka[] => {
    const z = zdjecia[id];
    const zdjeciaKart = (['lot', 'siedzacy'] as const).flatMap((rodzaj): Fiszka[] => {
      const zdjecie = z?.[rodzaj];
      return zdjecie ? [{ id: idFiszki(id, rodzaj), rodzaj, gatunek: id, zdjecie }] : [];
    });
    const sylwetka: Fiszka[] = dzienny ? [{ id: idFiszki(id, 'sylwetka'), rodzaj: 'sylwetka', gatunek: id, zdjecie: null }] : [];
    const nazwy = KIERUNKI_NAZW.map((rodzaj): Fiszka => ({ id: idFiszki(id, rodzaj), rodzaj, gatunek: id, zdjecie: ilustracja }));
    const n = NAGRANIA_FISZEK.get(id);
    const glos: Fiszka[] = n
      ? [
          {
            id: idFiszki(id, 'glos'),
            rodzaj: 'glos',
            gatunek: id,
            nagranie: n.nagranie,
            sonogram: n.nagranie.sonogram && { src: sciezkaSonogramu(n.id), khz: n.nagranie.sonogram.khz },
            zdjecie: ilustracja,
          },
        ]
      : [];
    return [...zdjeciaKart, ...sylwetka, ...nazwy, ...glos];
  };
  return [
    ...gatunki.flatMap((g) => {
      const z = zdjecia[g.id];
      // A name card shows the bird with its answer, as it is usually seen: a raptor flying, an owl perched.
      const ilustracja = (g.aktywnosc === 'nocny' ? (z?.siedzacy ?? z?.lot) : (z?.lot ?? z?.siedzacy)) ?? null;
      return karty(g.id, g.aktywnosc === 'dzienny', ilustracja);
    }),
    // A wader is usually seen standing.
    ...pelneMokradla.flatMap((p) => karty(p.id, false, zdjecia[p.id]?.siedzacy ?? zdjecia[p.id]?.lot ?? null)),
  ];
}

/** Activity and cues rebuilt as one union member, so spreading it keeps `aktywnosc` and `sylwetka` matched. */
const sylwetkaGatunku = (g: SylwetkaGatunku): SylwetkaGatunku =>
  g.aktywnosc === 'dzienny' ? { aktywnosc: 'dzienny', sylwetka: g.sylwetka } : { aktywnosc: 'nocny', sylwetka: g.sylwetka };

/** The species data a flashcard's answer needs, keyed by species id. */
export function gatunkiFiszek(): Record<string, GatunekFiszki> {
  return Object.fromEntries([
    ...gatunki.map((g) => {
      const { id, pl, lat, en, es, grupa, cechy, regiony } = g;
      const podobne = g.mylona_z.flatMap((m) => {
        const x = znajdzGatunek(m);
        return x ? [{ id: x.id, pl: x.pl }] : [];
      });
      return [id, { id, pl, lat, en, es, grupa, cechy, regiony, kategoria: 'drapiezne' as const, ...sylwetkaGatunku(g), podobne }];
    }),
    ...pelneMokradla.map((p) => {
      const { id, lat, en, es, grupa, cechy } = p;
      const podobne = p.rozpoznawanie.mylona_z.flatMap((m) => {
        const x = znajdzPtakaMokradel(m);
        return x ? [{ id: x.id, pl: wielkaLitera(x.pl) }] : [];
      });
      return [
        id,
        {
          id,
          pl: wielkaLitera(p.pl),
          lat,
          en,
          es,
          grupa,
          cechy,
          regiony: p.rozpoznawanie.regiony,
          kategoria: 'ptaki-mokradel' as const,
          aktywnosc: null,
          klucz: p.rozpoznawanie.klucz,
          podobne,
        },
      ];
    }),
  ]);
}

/** A diurnal species for the look-alike slider: its cues in the order of B1. */
export function stronaMorfu(g: GatunekDzienny) {
  return {
    id: g.id,
    pl: g.pl,
    cechy: [
      { etykieta: 'Skrzydła', tekst: g.sylwetka.skrzydla },
      { etykieta: 'Ogon', tekst: g.sylwetka.ogon },
      { etykieta: 'Głowa', tekst: g.sylwetka.glowa },
    ],
  };
}

/** A lesson tag's species or bird ids, separated by spaces or commas. */
const listaId = (wartosc: string) => wartosc.split(/[\s,]+/).filter(Boolean);

/** The field of the atlas and of miarka.json each measure orders birds by. */
const POLE_MIARY = { rozpietosc: 'rozpietosc_cm', dlugosc: 'dlugosc_cm' } as const satisfies Record<Miara, keyof PtakMiarki>;

/**
 * B7's bird yardstick (`<ptasia-miarka data-ptaki="…" data-miara="…">`):
 * atlas species and reference birds (miarka.json) with the range it orders
 * them by. A missing or unknown measure, an unknown id, fewer than three
 * birds or two with the same middle of their range stop the build.
 */
export function ptakiDoMiarki(ptaki: string, miara: string) {
  if (!Object.hasOwn(POLE_MIARY, miara)) throw new Error(`<ptasia-miarka>: data-miara ma być „rozpietosc” albo „dlugosc”, jest „${miara}”`);
  const m = miara as Miara;
  const wynik = listaId(ptaki).map((id) => {
    const s = pelneMokradla.find((x) => x.id === id);
    const p = znajdzGatunek(id) ?? ptakiMiarki.find((x) => x.id === id) ?? (s && { pl: wielkaLitera(s.pl), ...s.rozpoznawanie });
    if (!p) throw new Error(`<ptasia-miarka>: „${id}” nie jest gatunkiem z atlasu, siewkowcem z B9 ani ptakiem z miarka.json`);
    return { id, pl: p.pl, zakres: p[POLE_MIARY[m]], drapieznik: gatunki.some((g) => g.id === id) };
  });
  if (wynik.length < 3) throw new Error('<ptasia-miarka>: potrzeba co najmniej trzech ptaków');
  const srodki = wynik.map(({ zakres }) => srodek(zakres));
  if (new Set(srodki).size !== srodki.length) throw new Error(`<ptasia-miarka>: dwa ptaki z „${ptaki}” mają ten sam środek zakresu`);
  return { miara: m, ptaki: wynik };
}

/** A diurnal species' silhouette group (the build checks it is one of the eight). */
function grupaSylwetki(g: GatunekDzienny): GrupaSylwetkiKlucz {
  const grupa = g.sylwetka.grupa.split(' ')[0];
  if (!(GRUPY_SYLWETEK as readonly string[]).includes(grupa)) throw new Error(`gatunki.json: ${g.id}: „${grupa}” nie jest żadną z ośmiu grup`);
  return grupa as GrupaSylwetkiKlucz;
}

/**
 * B7's silhouette guess (`<zgadnij-sylwetke data-gatunki="…">`): for each
 * diurnal species its group and the species offered with it (its diurnal
 * look-alikes, then its group, then any other diurnal species). No species,
 * one named twice or one without a silhouette stop the build.
 */
export function pytaniaSylwetek(ids: string) {
  const dzienne = gatunki.filter((g): g is GatunekDzienny => g.aktywnosc === 'dzienny');
  const idDziennych = new Set(dzienne.map((g) => g.id));
  // A look-alike that is an owl has no silhouette to be told from.
  const doOpcji = dzienne.map((g) => ({ id: g.id, pl: g.pl, grupa: grupaSylwetki(g), mylona_z: g.mylona_z.filter((m) => idDziennych.has(m)) }));
  const lista = listaId(ids);
  if (!lista.length) throw new Error('<zgadnij-sylwetke>: data-gatunki jest puste');
  if (new Set(lista).size !== lista.length) throw new Error(`<zgadnij-sylwetke>: gatunek powtarza się w „${ids}”`);
  return lista.map((id) => {
    const g = dzienne.find((x) => x.id === id);
    if (!g || !SYLWETKI[id]) throw new Error(`<zgadnij-sylwetke>: „${id}” nie jest ptakiem dziennym z sylwetką`);
    return {
      id,
      pl: g.pl,
      lat: g.lat,
      grupa: grupaSylwetki(g),
      opcje: opcjeGatunku(id, doOpcji).map((o) => ({ id: o, pl: znajdzGatunek(o)!.pl })),
    };
  });
}

/** What B9's timed quiz shows (`data-media`): every photo, only the flight photos, or the voice card's recording. */
export const MEDIA_QUIZU = ['zdjecia', 'lot', 'glos'] as const;
export type MediaQuizu = (typeof MEDIA_QUIZU)[number];

/**
 * The waders of B9's timed quiz (`<quiz-na-czas data-gatunki="…">`, or
 * "wszystkie" for every wader taught as a full species), each with what the
 * quiz shows (`data-media`: all its photos, its flight photo, or its voice
 * card's recording) and its look-alikes among them. With "wszystkie" a bird
 * with nothing to show is left out; a hand-picked one must have it. An
 * unknown or repeated id, or fewer than four birds (the quiz offers four
 * names), stops the build.
 */
export function gatunkiQuizuNaCzas(ids: string, media = 'zdjecia', grupa = 'siewkowe') {
  if (!MODUL_GRUPY[grupa as PtakMokradel['grupa']]) throw new Error(`<quiz-na-czas>: data-grupa „${grupa}” ma być jedną z: ${Object.keys(MODUL_GRUPY).join(', ')}`);
  if (!MEDIA_QUIZU.includes(media as MediaQuizu)) throw new Error(`<quiz-na-czas>: data-media „${media}” ma być jednym z: ${MEDIA_QUIZU.join(', ')}`);
  const m = media as MediaQuizu;
  const wszystkie = ids.trim() === 'wszystkie';
  const ma = (id: string) => (m === 'glos' ? NAGRANIA_FISZEK.has(id) : m === 'lot' ? Boolean(zdjecia[id]?.lot) : true);
  const lista = wszystkie ? pelneMokradla.filter((p) => p.grupa === grupa).map((p) => p.id).filter(ma) : listaId(ids);
  if (new Set(lista).size !== lista.length) throw new Error(`<quiz-na-czas>: gatunek powtarza się w „${ids}”`);
  if (lista.length < 4) throw new Error(`<quiz-na-czas>: potrzeba co najmniej czterech siewkowców, a jest ${lista.length}`);
  return lista.map((id) => {
    const p = pelneMokradla.find((x) => x.id === id);
    if (!p) throw new Error(`<quiz-na-czas>: „${id}” nie jest ptakiem z „rozpoznawanie”`);
    if (!ma(id)) throw new Error(`<quiz-na-czas>: „${id}” nie ma ${m === 'glos' ? 'zatwierdzonego nagrania do fiszki' : 'zdjęcia w locie'}`);
    // A hand-picked list keeps every look-alike, or the hard pairs the quiz is for would turn easy.
    const brakujace = wszystkie ? [] : p.rozpoznawanie.mylona_z.filter((x) => !lista.includes(x));
    if (brakujace.length) throw new Error(`<quiz-na-czas>: „${id}” bez swoich sobowtórów w liście: ${brakujace.join(', ')}`);
    const z = zdjecia[id];
    const glos = m === 'glos' ? NAGRANIA_FISZEK.get(id) : undefined;
    const s = glos?.nagranie.sonogram;
    return {
      id,
      pl: p.pl,
      lat: p.lat,
      mylona_z: p.rozpoznawanie.mylona_z,
      zdjecia: m === 'glos' ? [] : (m === 'lot' ? [z?.lot] : [z?.siedzacy, z?.lot, z?.cecha]).filter((x): x is Zdjecie => Boolean(x)),
      nagrania: glos ? [{ nagranie: glos.nagranie, opis: glos.nagranie.opis, sonogram: s && { src: sciezkaSonogramu(glos.id), khz: s.khz } }] : [],
    };
  });
}

const kalendarz = kalendarzJson as KalendarzSiewkowcow;

/** B9's age and moult calendar (`<kalendarz-siewkowcow>`), each species with its name; the build checks the ids and the data. */
export function kalendarzSiewkowcow() {
  return {
    kroki: kalendarz.kroki,
    obszar: kalendarz.obszar,
    gatunki: kalendarz.gatunki.map((g) => {
      const p = siewkowce.find((x) => x.id === g.id);
      if (!p) throw new Error(`kalendarz-siewkowcow.json: „${g.id}” nie jest siewkowcem z „rozpoznawanie”`);
      return { ...g, pl: p.pl };
    }),
  };
}

/** The eight groups as the silhouette guess offers them: the key it checks and the name it shows. */
export const grupyDoWyboru = () => GRUPY_SYLWETEK.map((klucz) => ({ klucz, nazwa: wielkaLitera(klucz) }));

/** A diurnal species for a lesson's look-alike slider (`<suwak-morfu>`); anything else stops the build. */
export function stronaMorfuLekcji(id: string) {
  const g = znajdzGatunek(id);
  if (!g || g.aktywnosc !== 'dzienny' || !SYLWETKI[id]) throw new Error(`<suwak-morfu>: „${id}” nie jest ptakiem dziennym z sylwetką`);
  return stronaMorfu(g);
}

// ---- B8: the virtual watch point ----

const sesjePunktu = Object.fromEntries(
  Object.entries((punktJson as { sesje: Record<string, Omit<Sesja, 'id'>> }).sesje).map(([id, s]) => [id, { id, ...s } as Sesja]),
);

/** A diurnal species as the watch point draws it (its name, mid wingspan and flight style). */
function ptakPunktu(id: string): PtakPunktu | null {
  const g = znajdzGatunek(id);
  const styl = STYL_LOTU[id];
  if (!g || g.aktywnosc !== 'dzienny' || !SYLWETKI[id] || !styl) return null;
  return { id, pl: g.pl, rozpietosc: srodek(g.rozpietosc_cm), styl };
}

/** A session of the watch point (`<punkt-obserwacyjny data-sesja="…">`) with every bird it shows or offers; an unknown one stops the build. */
export function sesjaPunktu(id: string) {
  const sesja = sesjePunktu[id];
  if (!sesja) throw new Error(`<punkt-obserwacyjny>: nie ma sesji „${id}” w content/punkt-obserwacyjny.json`);
  const ptaki = Object.fromEntries(sesja.opcje.map((g) => [g, ptakPunktu(g)!]));
  return { sesja, ptaki };
}

/** A kettle (`<komin data-gatunek="…" data-ile="…">`): a diurnal species and how many birds circle in it. */
export function kominPunktu(gatunek: string, ile: string) {
  const ptak = ptakPunktu(gatunek);
  const n = Number(ile);
  if (!ptak || !Number.isInteger(n) || n < 5 || n > 400) {
    throw new Error(`<komin>: „${gatunek}” nie jest ptakiem dziennym z sylwetką albo liczba „${ile}” jest spoza 5–400`);
  }
  return { ptak, ile: n };
}

/** What is wrong with the watch point's sessions: unknown or unflyable species, answers that leave a species out, empty flocks. */
function problemyPunktu() {
  const bledy: string[] = [];
  for (const s of Object.values(sesjePunktu)) {
    const gdzie = `punkt-obserwacyjny.json: ${s.id}`;
    if (!s.tytul || !s.miejsce || !s.opis || !(s.czas >= 30) || (s.kierunek !== 1 && s.kierunek !== -1)) bledy.push(`${gdzie}: tytuł, miejsce, opis, czas (≥ 30 s) i kierunek (1 albo -1)`);
    for (const id of s.opcje) if (!ptakPunktu(id)) bledy.push(`${gdzie}: ${id} nie jest ptakiem dziennym z sylwetką i stylem lotu`);
    if (new Set(s.opcje).size !== s.opcje.length) bledy.push(`${gdzie}: odpowiedzi się powtarzają`);
    for (const g of s.gatunki) {
      if (!s.opcje.includes(g.id)) bledy.push(`${gdzie}: ${g.id} leci, ale nie ma go wśród odpowiedzi`);
      if (!(g.ile > 0) || (g.stado && !(g.stado[0] >= 1 && g.stado[0] <= g.stado[1]))) bledy.push(`${gdzie}: ${g.id}: ile > 0 i stado [od, do]`);
      if (!['nisko', 'srednio', 'wysoko'].includes(g.wysokosc)) bledy.push(`${gdzie}: ${g.id}: wysokosc nisko, srednio albo wysoko`);
    }
  }
  return bledy;
}

// ---- B11: the territory sheet ----

const sesjeKarty = Object.fromEntries(
  Object.entries((kartaRewirowJson as unknown as { sesje: Record<string, Omit<SesjaKarty, 'id'>> }).sesje).map(([id, s]) => [id, { id, ...s } as SesjaKarty]),
);

/** A diurnal species with a silhouette, as the sheet names it. */
const ptakKarty = (id: string) => {
  const g = znajdzGatunek(id);
  return g && g.aktywnosc === 'dzienny' && SYLWETKI[id] ? { id, pl: g.pl } : null;
};

/** A session of the territory sheet (`<karta-rewirow data-sesja="…">`) with its species' names; an unknown one stops the build. */
export function sesjaKarty(id: string) {
  const sesja = sesjeKarty[id];
  if (!sesja) throw new Error(`<karta-rewirow>: nie ma sesji „${id}” w content/karta-rewirow.json`);
  const ptaki = Object.fromEntries([...new Set(sesja.notatki.map((n) => n.gatunek))].map((g) => [g, ptakKarty(g)!]));
  return { sesja, ptaki };
}

/** What is wrong with the sheet's sessions: their shape (rewiry.ts) and species that are not diurnal raptors with a silhouette. */
function problemyKarty() {
  const bledy: string[] = [];
  for (const s of Object.values(sesjeKarty)) {
    bledy.push(...problemySesji(s));
    for (const n of s.notatki) if (!ptakKarty(n.gatunek)) bledy.push(`karta-rewirow.json: ${s.id}, notatka ${n.id}: ${n.gatunek} nie jest ptakiem dziennym z sylwetką`);
  }
  return bledy;
}

// ---- A9: the 3D models of a bird ----

type TekstyBudowy = {
  sceny: Record<string, { tytul: string; podpis: string }>;
  kroki: Record<string, { nazwa: string; opis: string }>;
  czesci: Record<string, { nazwa: string; lac?: string; opis: string }>;
};
const budowa = budowaJson as TekstyBudowy;

/**
 * A scene of the 3D viewer (`<model-3d data-scena="…">`): its views from
 * src/lib/budowa/sceny.ts with every part named and described from
 * content/budowa-ptaka.json. An unknown scene stops the build.
 */
export function scenaBudowy(id: string): DaneSceny {
  const scena = SCENY[id];
  const tekst = budowa.sceny[id];
  if (!scena || !tekst) throw new Error(`<model-3d>: nie ma sceny „${id}” (src/lib/budowa/sceny.ts i content/budowa-ptaka.json)`);
  return {
    id,
    tytul: tekst.tytul,
    podpis: tekst.podpis,
    widoki: scena.widoki.map((w) => ({ ...w, czesci: w.czesci.map((c) => ({ id: c, ...budowa.czesci[c] })) })),
    kroki: (scena.kroki ?? []).map((k) => ({ id: k, ...budowa.kroki[k] })),
    sprawdzian: !!scena.sprawdzian,
  };
}

/** The model's images for the flashcards: one per part, 800 × 450 px. */
export const OBRAZ_CZESCI = { width: 800, height: 450, src: (id: string) => `/budowa/${id}.jpg` };

/** Each scene's lesson: the first ready lesson with its `<model-3d>` tag. */
function lekcjeScen() {
  const wynik = new Map<string, { href: string; tytul: string }>();
  for (const m of gotoweModuly) {
    for (const l of m.lekcje) {
      for (const [, id] of czytajSync(`moduly/${m.slug}/${l.slug}.md`).matchAll(/^<model-3d data-scena="([^"]+)">$/gm)) {
        if (!wynik.has(id)) wynik.set(id, { href: `/moduly/${m.slug}/${l.slug}`, tytul: `${l.tytul} (${m.id})` });
      }
    }
  }
  return wynik;
}

/**
 * The "Budowa ptaka" flashcards: two cards for every part of the bird, the
 * feather and the bird's bone that a lesson's model shows (not the self-test,
 * which repeats them, nor the mammal's bone, which is there for comparison),
 * one per name (the feather's close-ups repeat "Stosina" and "Promienie").
 */
export function taliaBudowy(): FiszkaBudowy[] {
  const lekcje = lekcjeScen();
  const nazwy = new Set<string>();
  const wynik: FiszkaBudowy[] = [];
  for (const [scena, s] of Object.entries(SCENY)) {
    const lekcja = lekcje.get(scena);
    if (s.sprawdzian || !lekcja) continue;
    for (const w of s.widoki) {
      if (w.model === 'kosc-ssaka') continue;
      for (const id of w.czesci) {
        const c = budowa.czesci[id];
        if (!c || nazwy.has(c.nazwa)) continue;
        nazwy.add(c.nazwa);
        const obraz = { src: OBRAZ_CZESCI.src(id), width: OBRAZ_CZESCI.width, height: OBRAZ_CZESCI.height };
        for (const rodzaj of ['czesc-obraz', 'czesc-nazwa'] as const) {
          wynik.push({ id: `budowa:${id}/${rodzaj}`, rodzaj, gatunek: `budowa:${id}`, czesc: { id, ...c }, obraz, lekcja });
        }
      }
    }
  }
  return wynik;
}

/** What is wrong between the scenes in code and their texts: a part, scene or step without a text, or a text nothing shows. */
function problemyBudowy() {
  const bledy: string[] = [];
  const plik = 'budowa-ptaka.json';
  const czesci = new Set(wszystkieCzesci());
  for (const id of czesci) {
    const c = budowa.czesci[id];
    if (!c?.nazwa?.trim() || !c.opis?.trim()) bledy.push(`${plik}: część „${id}” (sceny.ts) nie ma nazwy albo opisu`);
  }
  for (const id of Object.keys(budowa.czesci)) if (!czesci.has(id)) bledy.push(`${plik}: części „${id}” nie pokazuje żadna scena`);
  for (const id of new Set([...Object.keys(SCENY), ...Object.keys(budowa.sceny)])) {
    if (!SCENY[id] || !budowa.sceny[id]?.tytul || !budowa.sceny[id]?.podpis) bledy.push(`${plik}: scena „${id}” musi być i w sceny.ts, i tu (z tytułem i podpisem)`);
  }
  const kroki = new Set(Object.values(SCENY).flatMap((s) => s.kroki ?? []));
  for (const id of new Set([...kroki, ...Object.keys(budowa.kroki)])) {
    if (!kroki.has(id) || !budowa.kroki[id]?.nazwa || !budowa.kroki[id]?.opis) bledy.push(`${plik}: krok „${id}” musi być i w sceny.ts, i tu (z nazwą i opisem)`);
  }
  // Every part's card needs its picture of the model (scripts/budowa-obrazy.mjs draws them from the running app).
  // BUDOWA_BEZ_OBRAZOW=1 lets a build through without them, once, to run the app the script draws from.
  const brak = process.env.BUDOWA_BEZ_OBRAZOW ? [] : taliaBudowy().filter((f) => f.rodzaj === 'czesc-obraz' && !existsSync(path.join(process.cwd(), 'public', f.obraz.src)));
  if (brak.length) bledy.push(`public/budowa/: brak obrazów części do fiszek (node scripts/budowa-obrazy.mjs): ${brak.map((f) => f.czesc.id).join(', ')}`);
  return bledy;
}

/** Species for A11's gallery of flight styles (`<style-lotu data-gatunki="…">`): diurnal ones with a style; anything else stops the build. */
export function ptakiStyluLotu(ids: string) {
  const lista = ids.split(/[\s,]+/).filter(Boolean);
  if (lista.length < 2) throw new Error('<style-lotu>: podaj co najmniej dwa gatunki');
  return lista.map((id) => {
    const g = znajdzGatunek(id);
    const styl = STYL_LOTU[id];
    if (!g || !styl || !SYLWETKI[id]) throw new Error(`<style-lotu>: „${id}” nie jest ptakiem dziennym z sylwetką i stylem lotu`);
    return { id, pl: g.pl, styl };
  });
}

export async function czytajMarkdown(relPath: string) {
  return readFile(path.join(CONTENT_DIR, relPath), 'utf8');
}

const ciekawostki = ciekawostkiJson.ciekawostki as Ciekawostka[];

function doPokazania(c: Ciekawostka): CiekawostkaDoPokazania {
  const modul = znajdzModul(c.modul);
  const lekcja = modul?.lekcje.find((l) => l.slug === c.lekcja);
  const numer = modul && lekcja ? modul.lekcje.indexOf(lekcja) + 1 : 0;
  return {
    ...c,
    href: lekcja ? `/moduly/${c.modul}/${lekcja.slug}` : `/moduly/${c.modul}`,
    zrodlo: modul
      ? lekcja
        ? `${lekcja.tytul} (${modul.id}, lekcja ${numer})`
        : `${modul.tytul} (${modul.id})`
      : 'kurs',
  };
}

/** Every curiosity, ready to render; served whole at /ciekawostki and ranked for each page in the browser (lib/ciekawostki.ts). */
export function ciekawostkiDoPokazania() {
  return ciekawostki.map(doPokazania);
}

/** A species that draws each of the eight silhouette groups (typed by GRUPY_SYLWETEK, so none can be missing). */
const RYSUNEK_GRUPY: Record<Capitalize<(typeof GRUPY_SYLWETEK)[number]>, string> = {
  Sępy: 'sep-plowy',
  Orły: 'orzel-przedni',
  Myszołowy: 'myszolow',
  Kanie: 'kania-ruda',
  Błotniaki: 'blotniak-stawowy',
  Krogulce: 'krogulec',
  Sokoły: 'sokol-wedrowny',
  Rybołów: 'rybolow',
};

const czytajSync = (relPath: string) => readFileSync(path.join(CONTENT_DIR, relPath), 'utf8');

/**
 * The eight silhouette groups, read once from the table in B1 lesson 1
 * ("Osiem grup"), so the home page and the lesson cannot disagree. Parsed at
 * import, so a table that stops having eight distinct known groups in five
 * columns (or a lesson without a lead) fails the build, not the home page.
 */
const GRUPY_SYLWETEK_LEKCJI = (() => {
  const plik = `moduly/${LEKCJA_GRUP.modul}/${LEKCJA_GRUP.lekcja}.md`;
  const md = czytajSync(plik);
  const sekcja = md.split(/^## /m).find((s) => s.startsWith('Osiem grup')) ?? '';
  const wiersze = sekcja
    .split('\n')
    .filter((l) => l.startsWith('|'))
    .slice(2)
    .map((l) => l.split('|').slice(1, -1).map((k) => k.trim()));
  const rysunki: Partial<Record<string, string>> = RYSUNEK_GRUPY;
  const grupy: GrupaSylwetki[] = wiersze.map((k) => {
    const nazwa = k[0]?.replace(/\*/g, '');
    const gatunek = rysunki[nazwa];
    if (k.length !== 5 || !gatunek || k.some((komorka) => !komorka)) {
      throw new Error(`${plik}: tabela „Osiem grup” ma nieznany albo niepełny wiersz: ${k.join(' | ')}`);
    }
    return { nazwa, skrzydla: k[1], ogon: k[2], glowa: k[3], przyklady: k[4], gatunek };
  });
  const ile = GRUPY_SYLWETEK.length;
  if (new Set(grupy.map((g) => g.nazwa)).size !== ile || grupy.length !== ile) {
    throw new Error(`${plik}: tabela „Osiem grup” powinna mieć ${ile} różnych grup, ma ${grupy.length} wierszy`);
  }
  const { lead } = przygotujStroneLekcji(md, plik);
  if (!lead) throw new Error(`${plik}: lekcja nie ma akapitu wstępu, z którego korzysta strona startowa`);
  return { grupy, lead };
})();

/** The eight silhouette groups and the lead of the lesson they come from. */
export function grupySylwetek() {
  return GRUPY_SYLWETEK_LEKCJI;
}

/**
 * A module README's hook: the first block after the title that is a quote
 * (`> …`), written as the module's teaser. Returned as inline Markdown with
 * its index among the blocks, so the overview page can drop exactly that one.
 */
function hakModulu(md: string, plik: string) {
  const bloki = md.replace(/^#\s.*\n+/, '').split(/\n\s*\n/);
  const indeks = bloki.findIndex((b) => b.startsWith('> '));
  if (indeks < 0) throw new Error(`${plik}: brak zajawki („> …” pod tytułem), z której korzystają start i plan kursu`);
  const linie = bloki[indeks].split('\n');
  if (!linie.every((l) => l.startsWith('> '))) throw new Error(`${plik}: zajawka musi być jednym cytatem bez przerw`);
  return { bloki, indeks, zajawka: linie.map((l) => l.slice(2).trim()).join(' ') };
}

/** Every ready module's hook, read once, when this module is first imported. */
const ZAJAWKI = new Map(
  gotoweModuly.map((m) => {
    const plik = `moduly/${m.slug}/README.md`;
    return [m.slug, hakModulu(czytajSync(plik), plik).zajawka];
  }),
);

/** A module's teaser, as inline Markdown (every ready module has one; the build checks). */
export function zajawkaModulu(slug: string) {
  return ZAJAWKI.get(slug) ?? null;
}

const GWIAZDOZBIORY_KURSU: Record<string, Gwiazdozbior> = Object.fromEntries(
  gotoweModuly.map((m) => {
    const g = GWIAZDOZBIORY[m.slug];
    const ksztalt = g && SYLWETKI[g.gatunek];
    if (!ksztalt) throw new Error(`gwiazdozbiory.ts: moduł ${m.slug} nie ma gwiazdozbioru albo jego ptak nie ma sylwetki`);
    const z = gwiazdy(obrys(ksztalt, POZY[g.gatunek] ?? POZA_SZYBOWANIE));
    // Rounded: a thousandth of the bird's box is less than a pixel on any sky they are drawn on.
    return [m.slug, { ...g, gwiazdy: z.gwiazdy.map(([x, y]): [number, number] => [+x.toFixed(3), +y.toFixed(3)]), proporcja: +z.proporcja.toFixed(3) }];
  }),
);

/** Each module's constellation with its stars, for the skies that draw them (the home page at night, "Moje niebo"). */
export function gwiazdozbioryKursu() {
  return GWIAZDOZBIORY_KURSU;
}

/**
 * What "Moje niebo" needs to know about the course, read once at import:
 * which lessons teach each species (those with its plate; for a species
 * with none, those naming it) and which species each module asks to be
 * recognised for its gold star (its plates, else the species its lessons
 * name in italics; B1 teaches the eight silhouette groups, so it asks for
 * their birds whatever it names).
 */
const STRUKTURA_NIEBA = ((): StrukturaNieba => {
  const lekcjeZPlansza = new Map<string, string[]>();
  const lekcjeZNazwa = new Map<string, string[]>();
  const dopisz = (mapa: Map<string, string[]>, id: string, klucz: string) => mapa.set(id, [...(mapa.get(id) ?? []), klucz]);
  const osiemGrup = Object.values(RYSUNEK_GRUPY);
  const modulyNieba = gotoweModuly.map((m) => {
    const plansze = new Set<string>();
    const nazwane = new Set<string>();
    const lekcje = m.lekcje.map((l) => {
      const klucz = `${m.slug}/${l.slug}`;
      const { wNaglowkach, wszystkie } = przygotujLekcje(czytajSync(`moduly/${klucz}.md`));
      for (const id of wNaglowkach) {
        plansze.add(id);
        dopisz(lekcjeZPlansza, id, klucz);
      }
      for (const id of wszystkie) {
        nazwane.add(id);
        dopisz(lekcjeZNazwa, id, klucz);
      }
      return klucz;
    });
    const gatunkiModulu = m.slug === LEKCJA_GRUP.modul ? osiemGrup : plansze.size ? [...plansze] : [...nazwane];
    return { slug: m.slug, id: m.id, tytul: m.tytul, lekcje, gatunki: gatunkiModulu, nazwaGwiazdozbioru: GWIAZDOZBIORY_KURSU[m.slug].nazwa };
  });
  return {
    moduly: modulyNieba,
    gatunki: gatunki.map((g) => ({
      id: g.id,
      pl: g.pl,
      dzienny: g.aktywnosc === 'dzienny',
      zdjecia: (['lot', 'siedzacy'] as const).filter((r) => zdjecia[g.id]?.[r]),
      glos: NAGRANIA_FISZEK.has(g.id),
      lekcje: lekcjeZPlansza.get(g.id) ?? lekcjeZNazwa.get(g.id) ?? [],
    })),
    siewkowce: pelneMokradla.map((p) => ({
      id: p.id,
      pl: wielkaLitera(p.pl),
      grupa: p.grupa,
      dzienny: false,
      zdjecia: (['lot', 'siedzacy'] as const).filter((r) => zdjecia[p.id]?.[r]),
      glos: NAGRANIA_FISZEK.has(p.id),
      lekcje: lekcjeZPlansza.get(p.id) ?? [],
    })),
    osiemGrup,
    marismas: listaMiejsca('marismas-barbate').map(({ id, gatunki }) => ({ id, gatunki })),
  };
})();

/** The course as "Moje niebo" counts it (see STRUKTURA_NIEBA). */
export function strukturaNieba() {
  return STRUKTURA_NIEBA;
}

/** The course in numbers, for the about page: everything counted from the content itself. */
export async function statystykiKursu() {
  const pliki = gotoweModuly.flatMap((m) => [`moduly/${m.slug}/README.md`, ...m.lekcje.map((l) => `moduly/${m.slug}/${l.slug}.md`)]);
  const teksty = await Promise.all(pliki.map(async (p) => [p, await czytajMarkdown(p)] as const));
  const slowa = teksty.reduce(
    (n, [, md]) => n + md.replace(/<[^>]*>/g, ' ').split(/\s+/).filter((w) => /\p{L}/u.test(w)).length,
    0,
  );
  const pytania = teksty.reduce((n, [p, md]) => n + (p.endsWith('README.md') ? 0 : (wyodrebnijQuiz(md, p).quiz?.pytania.length ?? 0)), 0);
  const zdjecWLekcjach = teksty.reduce((n, [, md]) => n + (md.match(/<zdjecie\b/g)?.length ?? 0), 0);
  const zdjecWAtlasie = Object.values(zdjecia).reduce(
    (n, z) => n + (z?.lot ? 1 : 0) + (z?.siedzacy ? 1 : 0) + (z?.cecha ? 1 : 0),
    0,
  );
  return {
    gatunki: gatunki.length,
    ptakiMokradel: ptakiMokradel.length,
    moduly: gotoweModuly.length,
    lekcje: gotoweModuly.reduce((n, m) => n + m.lekcje.length, 0),
    slowa,
    pytania,
    zdjecia: zdjecWLekcjach + zdjecWAtlasie,
    ciekawostki: ciekawostki.length,
  };
}

/**
 * Everyone whose photos the course shows, from the atlas and from lesson
 * tags: once each, in Polish alphabetical order, without the Flickr-style
 * "from <place>" tails. (Each photo keeps its full credit where it appears.)
 */
export async function autorzyZdjec() {
  const surowe: string[] = [];
  // The author's own photos (served from public/, no Commons page) are credited separately.
  for (const z of Object.values(zdjecia)) for (const p of [z?.lot, z?.siedzacy, z?.cecha]) if (p?.strona) surowe.push(p.autor);
  for (const m of gotoweModuly) {
    for (const l of m.lekcje) {
      const md = await czytajMarkdown(`moduly/${m.slug}/${l.slug}.md`);
      for (const [tag] of md.matchAll(/<zdjecie\b[^>]*>/g)) {
        // Like the atlas: only photos with a Commons page; the author's own are credited separately.
        if (!/\bstrona="[^"]+"/.test(tag)) continue;
        const autor = tag.match(/\bautor="([^"]*)"/)?.[1];
        if (autor) surowe.push(odkoduj(autor));
      }
    }
  }
  const nieznani = /^(autor nieznany|nieznany autor|own work)$/i;
  const wedlugKlucza = new Map<string, string>();
  for (const a of surowe) {
    const imie = a.replace(/\s+from\s+.+$/i, '').trim();
    if (!imie || nieznani.test(imie)) continue;
    const klucz = imie.toLocaleLowerCase('pl');
    if (!wedlugKlucza.has(klucz)) wedlugKlucza.set(klucz, imie);
  }
  return [...wedlugKlucza.values()].sort((a, b) => a.localeCompare(b, 'pl'));
}

/** The "Idea" section of the course plan (Markdown, without its heading), for the about page. */
export async function ideaKursu() {
  const md = await czytajMarkdown('PLAN-KURSU.md');
  const sekcja = md.split(/^## /m).find((s) => s.startsWith('Idea'));
  if (!sekcja) throw new Error('PLAN-KURSU.md: brak sekcji „## Idea”, z której korzysta strona „O projekcie”');
  return sekcja.replace(/^Idea\s*\n/, '').split(/^---\s*$/m)[0].trim();
}

/**
 * Each module's opening scene: a bird that stands for the module, in a photo
 * large enough to fill most of the screen sharply. A1 opens with the falcon
 * (closer to parrots than to hawks), A4 with a pair of white-tailed eagles,
 * A7 with a barn owl landing on a falconer's glove, B4 with an Iberian
 * imperial eagle over the dehesa, A8 with a great grey owl's face, A9 with
 * the goshawk its 3D model is built after, A10 with a cinereous vulture
 * perched like a living fossil, A11 with a black-winged kite, the hoverer,
 * A12 with a long-eared owl, a tenant of old crows' nests, A13 with a
 * sparrowhawk, the hunter of small birds, A14 with a tawny owl, the bird
 * counted by ear and heard only when it calls, A15 with a Montagu's harrier,
 * a bird of the farmland whose trends the module reads, B5 with an eagle owl, B7 with the
 * widest wingspan of the atlas, the cinereous vulture's, B8 with a honey
 * buzzard, the bird of the Strait's busiest days, B10 with a perched
 * white-tailed eagle, the bird that takes five years to grow up, B11 with a
 * lesser spotted eagle in flight, the display its count rests on, and the
 * final project with a golden eagle in flight.
 */
const OTWARCIA_MODULOW: Record<string, { gatunek: string; zdjecie: 'lot' | 'siedzacy' }> = {
  'kim-sa-drapiezniki': { gatunek: 'sokol-wedrowny', zdjecie: 'siedzacy' },
  anatomia: { gatunek: 'orzel-przedni', zdjecie: 'siedzacy' },
  'polowanie-i-ekologia': { gatunek: 'pustulka', zdjecie: 'lot' },
  rozrod: { gatunek: 'bielik', zdjecie: 'siedzacy' },
  wedrowki: { gatunek: 'sep-plowy', zdjecie: 'lot' },
  ochrona: { gatunek: 'orlosep', zdjecie: 'lot' },
  'ludzie-i-drapiezniki': { gatunek: 'plomykowka', zdjecie: 'lot' },
  'swiat-sow': { gatunek: 'puszczyk-mszarny', zdjecie: 'siedzacy' },
  'budowa-ptaka': { gatunek: 'jastrzab', zdjecie: 'lot' },
  ewolucja: { gatunek: 'sep-kasztanowaty', zdjecie: 'siedzacy' },
  lot: { gatunek: 'kaniuk', zdjecie: 'lot' },
  krukowate: { gatunek: 'uszatka', zdjecie: 'lot' },
  'male-ptaki': { gatunek: 'krogulec', zdjecie: 'siedzacy' },
  'liczenie-ptakow': { gatunek: 'puszczyk', zdjecie: 'siedzacy' },
  trendy: { gatunek: 'blotniak-lakowy', zdjecie: 'lot' },
  'drapiezniki-swiata': { gatunek: 'sep-plamisty', zdjecie: 'lot' },
  metoda: { gatunek: 'myszolow', zdjecie: 'lot' },
  polska: { gatunek: 'bielik', zdjecie: 'lot' },
  gibraltar: { gatunek: 'kania-czarna', zdjecie: 'lot' },
  'poludnie-hiszpanii': { gatunek: 'orzel-iberyjski', zdjecie: 'lot' },
  sowy: { gatunek: 'puchacz', zdjecie: 'lot' },
  barbate: { gatunek: 'rybolow', zdjecie: 'lot' },
  'wielkosc-i-ksztalt': { gatunek: 'sep-kasztanowaty', zdjecie: 'lot' },
  'punkt-obserwacyjny': { gatunek: 'trzmielojad', zdjecie: 'lot' },
  'wiek-orlow': { gatunek: 'bielik', zdjecie: 'siedzacy' },
  'projekt-koncowy': { gatunek: 'orzel-przedni', zdjecie: 'lot' },
  siewkowce: { gatunek: 'biegus-zmienny', zdjecie: 'lot' },
  rewiry: { gatunek: 'orlik-krzykliwy', zdjecie: 'lot' },
  mewy: { gatunek: 'mewa-siodlata', zdjecie: 'lot' },
};

/** The photo and species that open a module (every ready module has one; the build checks). */
export function otwarcieModulu(slug: string) {
  const o = OTWARCIA_MODULOW[slug];
  // A raptor, or (B9) a wader: the page shows only its name.
  const p = o && !znajdzGatunek(o.gatunek) ? znajdzPtakaMokradel(o.gatunek) : undefined;
  const g = o && (znajdzGatunek(o.gatunek) ?? (p && { id: p.id, pl: wielkaLitera(p.pl) }));
  const zdjecie = o && zdjecia[o.gatunek]?.[o.zdjecie];
  return g && zdjecie ? { gatunek: g, zdjecie, wLocie: o.zdjecie === 'lot' } : null;
}

/**
 * A module's README for its overview page: the title, the path line and the
 * hook are shown by the opening scene, so they are taken out of the text. The
 * plan's table repeats the list of lessons above it, so it is dropped too, and
 * only its total time (the heading's "(ok. 3,5 h nauki + zadania)") is kept,
 * for the opening's facts; a plan without such a time (the final project's,
 * whose table gives each project's own length) stays, as a section to fold. What comes before the second `##` section (the
 * scope, "Po co ten moduł") stays in view; each later section (goals, how to
 * use the models, a note on facts) is returned on its own, for the page to fold.
 */
export function przygotujOpisModulu(md: string, plik: string) {
  const { bloki, indeks, zajawka } = hakModulu(md, plik);
  const tekst = bloki.filter((b, i) => i !== indeks && !/^Ścieżka [AB]:/.test(b.trim())).join('\n\n');
  // split() makes no empty first piece when the text starts with a heading, so the intro is checked for one.
  const kawalki = tekst.split(/^(?=## )/m);
  const wstep = kawalki[0].startsWith('## ') ? '' : kawalki[0];
  const reszta = wstep ? kawalki.slice(1) : kawalki;
  let czas: { ile: string; czego: string } | null = null;
  const sekcje: { tytul: string; md: string }[] = [];
  for (const s of reszta) {
    const [naglowek, ...tresc] = s.split('\n');
    const tytul = naglowek.replace(/^##\s+/, '').trim();
    const plan = /^Plan(?:\s*\((.*)\))?$/.exec(tytul);
    const m = plan && /^(ok\. [\d,–-]+ h)\s*(.*)$/.exec(plan[1] ?? '');
    if (m) {
      czas = { ile: m[1], czego: m[2] || 'nauki' };
      continue;
    }
    if (plan?.[1]?.startsWith('ok.')) throw new Error(`${plik}: nieczytelny czas w nagłówku „${tytul}” (oczekiwano np. „ok. 3,5 h nauki”)`);
    sekcje.push({ tytul, md: tresc.join('\n').trim() });
  }
  const [pierwsza, ...zwijane] = sekcje;
  const widoczny = [wstep.trim(), pierwsza ? `## ${pierwsza.tytul}\n\n${pierwsza.md}` : ''].filter(Boolean).join('\n\n');
  return { zajawka, md: widoczny, zwijane, czas };
}

/**
 * A lesson's picture for the syllabus: its 3D model (the first part of its
 * first scene, as drawn for the flashcards), else its first photo, else none.
 */
function obrazLekcji(md: string): { src: string; srcSet?: string; polozenie?: string } | null {
  const scena = /<model-3d\s+data-scena="([^"]+)"/.exec(md)?.[1];
  const czesc = scena ? SCENY[scena]?.widoki[0]?.czesci[0] : undefined;
  if (czesc) return { src: OBRAZ_CZESCI.src(czesc) };
  const tag = /<zdjecie\b[^>]*>/.exec(md)?.[0];
  if (!tag) return null;
  const attr = (n: string) => new RegExp(`\\b${n}="([^"]*)"`).exec(tag)?.[1]?.replace(/&amp;/g, '&');
  const src = attr('src');
  if (!src) return null;
  const oryginal = oryginalZAtrybutu(attr('oryginal') ?? '');
  // Lesson photos have no `fokus`; a portrait one is cropped towards the top, where a perched bird's head usually is.
  const pionowe = oryginal && oryginal[1] > oryginal[0];
  return { src, srcSet: srcSetCommons({ src, oryginal }), polozenie: pionowe ? polozenie({}) : undefined };
}

/** Lessons of a module with what the syllabus shows (reading time, quiz pass mark, a picture or a silhouette's species id) and the atlas species each names. */
export async function sylabusModulu(slug: string) {
  const modul = znajdzModul(slug);
  if (!modul) return [];
  return Promise.all(
    modul.lekcje.map(async (l) => {
      const plik = `moduly/${slug}/${l.slug}.md`;
      const md = await czytajMarkdown(plik);
      const strona = przygotujStroneLekcji(md, plik);
      const obraz = obrazLekcji(md);
      return {
        slug: l.slug,
        tytul: l.tytul,
        minuty: strona.minuty,
        progQuizu: strona.quiz?.prog ?? null,
        lead: strona.lead,
        gatunki: strona.wszystkie,
        obraz,
        // A lesson with no picture gets a silhouette: its first plate's species, else the first it names, else the module's constellation bird.
        sylwetka: obraz
          ? null
          : ([...strona.wNaglowkach, ...strona.wszystkie, GWIAZDOZBIORY[slug]?.gatunek].find((id) => id && SYLWETKI[id]) ?? null),
      };
    }),
  );
}

/**
 * The cross-references between the content, the catalogues and the code,
 * checked once at import, so a typo fails the build instead of quietly
 * removing a drawing, a card, a crop, a link or a module's opening: species
 * fields and look-alikes, silhouettes and flight styles, photo focus and
 * sizes, module openings, the modules and lesson the code links to by name,
 * the curiosities' lessons and species, the colours and behaviours
 * "Rozpoznaj" asks about, the observation points (fields,
 * months, birds, lesson and planner site), the species drawn by name
 * (rysunki.ts, the constellations, the patches), and "Moje niebo": every
 * species taught or named by a lesson, room on its map for every module,
 * every patch and gold star earnable once everything is done, and nothing
 * earned from an empty start. All problems are reported together. (The cue
 * keys, the eight-groups table, the module hooks and the constellations are
 * checked where they are read, above, and stop at the first problem. Lesson
 * binomials are not checked: an unknown one just gets no plate.)
 */
function sprawdzSpojnosc() {
  const bledy: string[] = [];
  const ID = /^[a-z]+(-[a-z]+)*$/;
  const idGatunkow = new Set(gatunki.map((g) => g.id));
  const regiony = new Set<string>(REGIONY.map((r) => r.value));
  const para = (v: unknown, ok: (n: number) => boolean) =>
    Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && ok(n));
  for (const g of gatunki) {
    if (!ID.test(g.id)) bledy.push(`gatunki.json: id „${g.id}” musi być małymi literami z łącznikami`);
    for (const pole of ['pl', 'lat', 'en', 'es', 'grupa'] as const) {
      if (!g[pole]?.trim()) bledy.push(`gatunki.json: ${g.id}: puste pole ${pole}`);
    }
    if (/\s/.test(g.grupa)) bledy.push(`gatunki.json: ${g.id}: grupa „${g.grupa}” ma być jednym słowem (z niej powstaje id nagłówka)`);
    if (!g.regiony?.length || !g.regiony.every((r) => regiony.has(r))) {
      bledy.push(`gatunki.json: ${g.id}: regiony ${JSON.stringify(g.regiony)} mają być niepustą listą z ${[...regiony].join(', ')}`);
    }
    if (!g.status?.every((s) => s in STATUS_LABEL)) bledy.push(`gatunki.json: ${g.id}: nieznany status w ${JSON.stringify(g.status)}`);
    if (!g.kolory?.length || !g.kolory.every((k) => KOLORY.some((x) => x.value === k))) {
      bledy.push(`gatunki.json: ${g.id}: kolory ${JSON.stringify(g.kolory)} mają być niepustą listą z ${KOLORY.map((x) => x.value).join(', ')}`);
    }
    if (!g.zachowania?.length || !g.zachowania.every((z) => ZACHOWANIA.some((x) => x.value === z))) {
      bledy.push(`gatunki.json: ${g.id}: zachowania ${JSON.stringify(g.zachowania)} mają być niepustą listą z ${ZACHOWANIA.map((x) => x.value).join(', ')}`);
    }
    if (!para(g.rozpietosc_cm, (n) => n > 0) || g.rozpietosc_cm[0] > g.rozpietosc_cm[1]) {
      bledy.push(`gatunki.json: ${g.id}: rozpietosc_cm ma być [od, do] w centymetrach`);
    }
    if (!para(g.dlugosc_cm, (n) => n > 0) || g.dlugosc_cm[0] > g.dlugosc_cm[1] || g.dlugosc_cm[1] >= g.rozpietosc_cm[0]) {
      bledy.push(`gatunki.json: ${g.id}: dlugosc_cm ma być [od, do] w centymetrach, mniej niż rozpiętość`);
    }
    for (const m of g.mylona_z) {
      if (!idGatunkow.has(m) || m === g.id) bledy.push(`gatunki.json: ${g.id}: mylona_z wskazuje „${m}”, którego nie ma w atlasie`);
      // The plate compares look-alikes cue by cue, and owls and diurnal raptors have different cues.
      else if (gatunki.find((x) => x.id === m)?.aktywnosc !== g.aktywnosc) {
        bledy.push(`gatunki.json: ${g.id}: mylona_z „${m}” to ptak ${g.aktywnosc === 'nocny' ? 'dzienny' : 'nocny'}, a plansza porównuje tylko cechy tego samego rodzaju`);
      }
    }
    if (!SYLWETKI[g.id]) bledy.push(`sylwetki.ts: brak sylwetki gatunku ${g.id}`);
    if ((g.aktywnosc === 'dzienny') !== Boolean(STYL_LOTU[g.id])) {
      bledy.push(`sylwetki.ts: STYL_LOTU ma mieć wpis dla ${g.id} wtedy i tylko wtedy, gdy to ptak dzienny`);
    }
    if (g.aktywnosc === 'dzienny' && !(GRUPY_SYLWETEK as readonly string[]).includes(g.sylwetka.grupa.split(' ')[0])) {
      bledy.push(`gatunki.json: ${g.id}: sylwetka.grupa „${g.sylwetka.grupa}” nie zaczyna się od żadnej z ośmiu grup`);
    }
  }
  const idMiarki = new Set<string>();
  const poprawneMiarki = ptakiMiarki.map((p) => {
    if (!ID.test(p.id)) bledy.push(`miarka.json: id „${p.id}” musi być małymi literami z łącznikami`);
    if (idGatunkow.has(p.id) || idMiarki.has(p.id) || ptakiMokradel.some((x) => x.id === p.id)) bledy.push(`miarka.json: id „${p.id}” jest już zajęte`);
    idMiarki.add(p.id);
    if (!p.pl?.trim() || !p.lat?.trim()) bledy.push(`miarka.json: ${p.id}: puste pole pl albo lat`);
    const ok =
      para(p.dlugosc_cm, (n) => n > 0) &&
      para(p.rozpietosc_cm, (n) => n > 0) &&
      p.dlugosc_cm[0] <= p.dlugosc_cm[1] &&
      p.rozpietosc_cm[0] <= p.rozpietosc_cm[1] &&
      p.dlugosc_cm[1] < p.rozpietosc_cm[0];
    if (!ok) bledy.push(`miarka.json: ${p.id}: dlugosc_cm i rozpietosc_cm mają być [od, do] w centymetrach, długość mniejsza niż rozpiętość`);
    return ok;
  });
  for (let i = 1; i < ptakiMiarki.length; i++) {
    const [a, b] = [ptakiMiarki[i - 1], ptakiMiarki[i]];
    if (poprawneMiarki[i - 1] && poprawneMiarki[i] && a.dlugosc_cm[1] > b.dlugosc_cm[0]) bledy.push(`miarka.json: ${b.id}: ptaki mają iść od najmniejszego`);
  }
  const miejsca = new Set<string>(MIEJSCA.map((m) => m.value));
  for (const g of gatunki) {
    if (g.miejsca && !g.miejsca.every((m) => miejsca.has(m))) bledy.push(`gatunki.json: ${g.id}: nieznane miejsce w ${JSON.stringify(g.miejsca)}`);
  }
  // A bird of marshes shows its photos in a lesson only through a `### Name — *Genus species*` heading.
  const zPlanszaWLekcji = new Set(
    gotoweModuly.flatMap((m) => m.lekcje.flatMap((l) => [...przygotujLekcje(czytajSync(`moduly/${m.slug}/${l.slug}.md`)).zPlansza])),
  );
  for (const p of ptakiMokradel) {
    // A bird the course only names (A12, A13) has its photo on its own page and the checklist, not on a lesson plate.
    if (p.miejsca.length && !zPlanszaWLekcji.has(p.id)) bledy.push(`ptaki-mokradel.json: ${p.id}: żadna lekcja nie ma nagłówka „### … — *${p.lat}*”, więc nigdzie nie widać jego zdjęć`);
  }
  const idMokradel = new Set<string>();
  for (const p of ptakiMokradel) {
    if (!ID.test(p.id)) bledy.push(`ptaki-mokradel.json: id „${p.id}” musi być małymi literami z łącznikami`);
    if (idGatunkow.has(p.id) || idMokradel.has(p.id)) bledy.push(`ptaki-mokradel.json: id „${p.id}” jest już zajęte (checklista trzyma oba rodzaje pod jednym kluczem)`);
    if (gatunki.some((g) => g.lat === p.lat)) bledy.push(`ptaki-mokradel.json: ${p.id}: ${p.lat} jest już w atlasie drapieżników; dopisz tam tylko miejsce`);
    idMokradel.add(p.id);
    for (const pole of ['pl', 'lat', 'en', 'es'] as const) {
      if (!p[pole]?.trim()) bledy.push(`ptaki-mokradel.json: ${p.id}: puste pole ${pole}`);
    }
    if (!(GRUPY_MOKRADEL as readonly string[]).includes(p.grupa)) bledy.push(`ptaki-mokradel.json: ${p.id}: nieznana grupa „${p.grupa}”`);
    if (!p.cechy?.length || p.cechy.length > 2) bledy.push(`ptaki-mokradel.json: ${p.id}: cechy to jedno albo dwa krótkie zdania`);
    // A wader taught as a full species, or a bird a module names, may be on no field list; every other bird is there because a list has it.
    if (!Array.isArray(p.miejsca) || (!p.miejsca.length && !p.rozpoznawanie && !p.moduly?.length) || !p.miejsca.every((m) => miejsca.has(m))) {
      bledy.push(`ptaki-mokradel.json: ${p.id}: miejsca ${JSON.stringify(p.miejsca)} mają być listą z ${[...miejsca].join(', ')}, pustą tylko u ptaka z „rozpoznawanie” albo „moduly”`);
    }
    for (const slug of p.moduly ?? []) {
      const m = gotoweModuly.find((x) => x.slug === slug);
      if (!m) bledy.push(`ptaki-mokradel.json: ${p.id}: moduły wskazują „${slug}”, którego nie ma wśród gotowych`);
      else if (!m.lekcje.some((l) => czytajSync(`moduly/${slug}/${l.slug}.md`).includes(`*${p.lat}*`))) {
        bledy.push(`ptaki-mokradel.json: ${p.id}: żadna lekcja modułu „${slug}” nie wymienia *${p.lat}*`);
      }
    }
  }
  const idSiewkowcow = new Set(siewkowce.map((p) => p.id));
  const idPelnych = new Set(pelneMokradla.map((p) => p.id));
  for (const p of pelneMokradla) {
    const r = p.rozpoznawanie;
    if (!para(r.rozpietosc_cm, (n) => n > 0) || r.rozpietosc_cm[0] > r.rozpietosc_cm[1]) bledy.push(`ptaki-mokradel.json: ${p.id}: rozpoznawanie.rozpietosc_cm ma być [od, do] w centymetrach`);
    if (!para(r.dlugosc_cm, (n) => n > 0) || r.dlugosc_cm[0] > r.dlugosc_cm[1] || r.dlugosc_cm[1] >= r.rozpietosc_cm[0]) {
      bledy.push(`ptaki-mokradel.json: ${p.id}: rozpoznawanie.dlugosc_cm ma być [od, do] w centymetrach, mniej niż rozpiętość`);
    }
    if (!r.regiony?.length || !r.regiony.every((x) => regiony.has(x))) bledy.push(`ptaki-mokradel.json: ${p.id}: rozpoznawanie.regiony ma być niepustą listą z ${[...regiony].join(', ')}`);
    for (const m of r.mylona_z ?? []) {
      if (m === p.id || !idPelnych.has(m)) bledy.push(`ptaki-mokradel.json: ${p.id}: mylona_z wskazuje „${m}”, a ma wskazywać innego ptaka z „rozpoznawanie”`);
    }
    // The standing photo opens the plate and is a flashcard; a flight photo is one more card, and
    // Commons has no freely licensed one of a few species (the Kentish Plover, the Stone-curlew).
    if (!zdjecia[p.id]?.siedzacy) bledy.push(`zdjecia.json: ${p.id}: ptak z „rozpoznawanie” potrzebuje zdjęcia siedzacy`);
  }
  for (const b of problemyKalendarza(kalendarz)) bledy.push(`kalendarz-siewkowcow.json: ${b}`);
  for (const g of kalendarz.gatunki ?? []) if (!idSiewkowcow.has(g.id)) bledy.push(`kalendarz-siewkowcow.json: „${g.id}” nie jest siewkowcem z „rozpoznawanie”`);
  for (const s of STRUKTURA_NIEBA.siewkowce) {
    if (!s.lekcje.length) bledy.push(`ptaki-mokradel.json: ${s.id}: żadna gotowa lekcja nie ma jego planszy, więc obrączki „Znam” nie da się zdobyć`);
  }
  // What Moje niebo counts as a species' cards is the deck itself.
  const talia = taliaFiszek();
  const kartyWTalii = new Map<string, string[]>();
  for (const f of talia) kartyWTalii.set(f.gatunek, [...(kartyWTalii.get(f.gatunek) ?? []), f.id]);
  for (const g of [...STRUKTURA_NIEBA.gatunki, ...STRUKTURA_NIEBA.siewkowce]) {
    const wTalii = [...(kartyWTalii.get(g.id) ?? [])].sort().join();
    if (wTalii !== [...kartyGatunku(g)].sort().join()) bledy.push(`odznaki.ts: karty gatunku ${g.id} według „Mojego nieba” różnią się od talii fiszek`);
    kartyWTalii.delete(g.id);
  }
  if (kartyWTalii.size) bledy.push(`content.ts: fiszki gatunków spoza „Mojego nieba”: ${[...kartyWTalii.keys()].join(', ')}`);
  // Per-account caps on the server (supabase/migrations/20261010120000_limity.sql): keep a fifth of each free.
  if (talia.length > 800) bledy.push(`content.ts: ${talia.length} fiszek, a konto mieści 1000 (zostaw zapas)`);
  // The checklist takes the course's birds and the rest of Europe's (20261108130000_dziennik.sql: 1000 a person).
  const naChecklisce = ptakiNaLiscie.length + ptakiEuropy.length;
  if (naChecklisce > 800) bledy.push(`content.ts: ${naChecklisce} ptaków na checkliście, a konto mieści 1000 obserwacji (zostaw zapas)`);
  const idKursu = new Set(ptakiNaLiscie.map((p) => p.id));
  const lacinaKursu = new Set(ptakiNaLiscie.map((p) => p.lat));
  const idEuropy = new Set<string>();
  for (const p of ptakiEuropy) {
    if (!ID.test(p.id)) bledy.push(`ptaki-europy.json: id „${p.id}” musi być małymi literami z łącznikami`);
    if (idKursu.has(p.id) || idEuropy.has(p.id)) bledy.push(`ptaki-europy.json: id „${p.id}” jest już zajęte (checklista trzyma wszystkie ptaki pod jednym kluczem)`);
    if (lacinaKursu.has(p.lat)) bledy.push(`ptaki-europy.json: ${p.id}: ${p.lat} jest już w kursie; uruchom scripts/ptaki-europy.py ponownie`);
    if (!p.pl.trim() || !p.lat.trim()) bledy.push(`ptaki-europy.json: ${p.id}: brak nazwy polskiej albo łacińskiej`);
    const zrodlo = (europyJson.gatunki as Record<string, unknown>[]).find((g) => g.id === p.id);
    for (const pole of ['en', 'es', 'ebird'] as const) {
      const v = zrodlo?.[pole];
      if (typeof v !== 'string' || !v.trim()) bledy.push(`ptaki-europy.json: ${p.id}: puste pole ${pole}; uruchom scripts/ptaki-europy.py ponownie`);
    }
    idEuropy.add(p.id);
  }
  for (const [id, kod] of Object.entries(europyJson.kody_kursu as Record<string, unknown>)) {
    if (!idKursu.has(id)) bledy.push(`ptaki-europy.json: kody_kursu: „${id}” nie jest ptakiem kursu`);
    if (typeof kod !== 'string' || !kod.trim()) bledy.push(`ptaki-europy.json: kody_kursu: ${id} bez kodu eBird`);
  }
  const katalogi: [string, object, ReadonlySet<string>][] = [
    ['SYLWETKI', SYLWETKI, idGatunkow],
    ['STYL_LOTU', STYL_LOTU, idGatunkow],
    ['POZY', POZY, idGatunkow],
    ['zdjecia.json', zdjecia, new Set([...idGatunkow, ...idMokradel])],
  ];
  for (const [skad, mapa, znane] of katalogi) {
    for (const id of Object.keys(mapa)) if (!znane.has(id)) bledy.push(`${skad}: „${id}” nie jest gatunkiem z atlasu`);
  }
  for (const [id, z] of Object.entries(zdjecia)) {
    for (const rodzaj of ['lot', 'siedzacy', 'cecha'] as const) {
      const p = z?.[rodzaj];
      if (!p) continue;
      if (!para(p.fokus, (n) => n >= 0 && n <= 100)) bledy.push(`zdjecia.json: ${id}/${rodzaj}: fokus musi być [x, y] w procentach`);
      if (p.oryginal !== undefined && !para(p.oryginal, (n) => n > 0)) {
        bledy.push(`zdjecia.json: ${id}/${rodzaj}: oryginal musi być [szerokość, wysokość]`);
      }
    }
    // The third photo names its own view and describes itself; the label alone would not.
    const cecha = z?.cecha;
    if (cecha && (!cecha.podpis?.trim() || !cecha.alt?.trim())) bledy.push(`zdjecia.json: ${id}/cecha: brak podpisu albo alt`);
  }
  for (const m of moduly) {
    if (m.gotowy && (!m.slug || !m.lekcje?.length)) bledy.push(`moduly.json: ${m.id} jest gotowy, ale nie ma slugu albo lekcji`);
  }
  for (const m of gotoweModuly) {
    if (!otwarcieModulu(m.slug)) bledy.push(`content.ts: moduł ${m.slug} nie ma otwarcia (OTWARCIA_MODULOW) albo jego zdjęcia`);
    if (!m.krotko?.trim()) bledy.push(`moduly.json: ${m.id} nie ma krótkiego opisu (krotko) na kartę modułu`);
  }
  for (const [grupa, id] of Object.entries(RYSUNEK_GRUPY)) {
    if (!SYLWETKI[id]) bledy.push(`content.ts: grupę „${grupa}” rysuje ${id}, który nie ma sylwetki`);
  }
  for (const id of GATUNKI_RYSUNKOW) {
    if (!idGatunkow.has(id) || !SYLWETKI[id]) bledy.push(`rysunki.ts: ${id} nie jest gatunkiem z atlasu z sylwetką`);
  }
  // GWIAZDOZBIORY_KURSU has already failed for a module without a constellation or a bird without a silhouette.
  const ptakiGwiazdozbiorow = Object.values(GWIAZDOZBIORY_KURSU).map((g) => g.gatunek);
  if (new Set(ptakiGwiazdozbiorow).size !== ptakiGwiazdozbiorow.length) bledy.push('gwiazdozbiory.ts: dwa moduły mają gwiazdozbiór z tego samego ptaka');
  for (const { gatunek } of Object.values(GWIAZDOZBIORY_KURSU)) {
    if (!idGatunkow.has(gatunek)) bledy.push(`gwiazdozbiory.ts: ${gatunek} nie jest gatunkiem z atlasu`);
  }
  for (const n of NASZYWKI) {
    for (const id of n.ptaki ?? []) if (!idGatunkow.has(id) || !SYLWETKI[id]) bledy.push(`odznaki.ts: naszywka ${n.id} rysuje ${id}, którego nie ma w atlasie z sylwetką`);
  }
  for (const g of STRUKTURA_NIEBA.gatunki) {
    if (!g.lekcje.length) bledy.push(`gatunki.json: ${g.id}: żadna lekcja go nie uczy ani nie wymienia, więc obrączki „Znam” nie da się zdobyć`);
  }
  if (gotoweModuly.length > MIEJSCA_NA_MAPIE) {
    bledy.push(`gwiazdozbiory.ts: mapa „Mojego nieba” ma ${MIEJSCA_NA_MAPIE} miejsc, a gotowych modułów jest ${gotoweModuly.length}`);
  }
  if (new Set(NASZYWKI.map((n) => n.id)).size !== NASZYWKI.length) bledy.push('odznaki.ts: dwie naszywki mają to samo id');
  // The Marismas patches and the module's text count these groups ("wszystkie 14 siewkowych"); a change is deliberate.
  const MARISMAS = {
    drapiezniki: 8,
    ibisy: 1,
    czaple: 5,
    siewkowe: 14,
    'mewy-i-rybitwy': 4,
    'inne-niewroblowe': 2,
    wroblowe: 9,
  } satisfies Record<GrupaListyMiejsca, number>;
  const grupyMarismas: Partial<Record<GrupaListyMiejsca, number>> = Object.fromEntries(
    STRUKTURA_NIEBA.marismas.map((g) => [g.id, g.gatunki.length]),
  );
  const zgodne = (Object.keys(MARISMAS) as GrupaListyMiejsca[]).every((g) => grupyMarismas[g] === MARISMAS[g]);
  if (!zgodne || Object.keys(grupyMarismas).length !== Object.keys(MARISMAS).length) {
    bledy.push(`content.ts: lista Marismas del Barbate ma grupy ${JSON.stringify(grupyMarismas)}, a lekcje i naszywki B6 zakładają ${JSON.stringify(MARISMAS)}`);
  }
  // With every lesson finished, every flashcard learned and every species
  // seen, everything is earned; with nothing, nothing is. This catches a patch
  // or a gold star made impossible (a renamed species, a card that does not
  // exist) or given away (an empty list).
  const dzien = '2026-01-01';
  const nauczona: ZapisFiszki = {
    due: '2026-03-01T12:00:00.000Z',
    stability: 30,
    difficulty: 5,
    elapsed_days: 19,
    scheduled_days: 30,
    learning_steps: 0,
    reps: 4,
    lapses: 0,
    state: STAN_KARTY.powtorki,
    last_review: '2026-01-20T12:00:00.000Z',
    wprowadzona: dzien,
  };
  const wszystko = stanNieba(
    STRUKTURA_NIEBA,
    Object.fromEntries(STRUKTURA_NIEBA.moduly.flatMap((m) => m.lekcje.map((k) => [k, dzien]))),
    Object.fromEntries(taliaFiszek().map((f) => [f.id, nauczona])) as Fiszki,
    Object.fromEntries(ptakiNaLiscie.map((g) => [g.id, { widziany: true, data: dzien, zmieniono: `${dzien}T12:00:00.000Z` }])),
  );
  for (const m of STRUKTURA_NIEBA.moduly) {
    if (!m.gatunki.length) bledy.push(`moduly.json: ${m.id} nie ma plansz ani gatunków nazwanych kursywą, więc jego złota gwiazda nie ma o co prosić`);
    else if (!wszystko.moduly[m.slug].opanowany) bledy.push(`odznaki.ts: złotej gwiazdy modułu ${m.id} nie da się zdobyć, nawet kiedy wszystko jest zrobione`);
  }
  for (const n of NASZYWKI) {
    if (!wszystko.naszywki[n.id].zdobyta) bledy.push(`odznaki.ts: naszywki „${n.nazwa}” nie da się zdobyć, nawet kiedy wszystko jest zrobione`);
  }
  const zNiczego = zdobyteWStanie(stanNieba(STRUKTURA_NIEBA, {}, {}, {}));
  if (zNiczego.length) bledy.push(`odznaki.ts: bez żadnego postępu byłoby już zdobyte: ${zNiczego.join(', ')}`);
  const lacinaGatunku = new Map([...gatunki, ...pelneMokradla].map((g) => [g.id, g.lat]));
  const zFiszka = Object.values(nagrania).filter((n) => n.fiszka).map((n) => n.gatunek);
  for (const id of new Set(zFiszka.filter((id, i) => zFiszka.indexOf(id) !== i))) bledy.push(`nagrania.json: ${id} ma więcej niż jedno nagranie z „fiszka”`);
  const wPublic = (src: string) => existsSync(path.join(process.cwd(), 'public', src));
  for (const [id, n] of Object.entries(nagrania)) bledy.push(...problemyNagrania(id, n, lacinaGatunku.get(n.gatunek), wPublic));
  const idNagran = new Set(Object.keys(nagrania));
  for (const m of gotoweModuly) {
    for (const plik of ['README', ...m.lekcje.map((l) => l.slug)]) {
      const sciezka = `moduly/${m.slug}/${plik}.md`;
      bledy.push(...problemyTagow(czytajSync(sciezka), sciezka, idNagran));
    }
  }
  const gotowe = new Map(gotoweModuly.map((m) => [m.slug, m]));
  // A group's module (B9, B12) is linked to once one of its birds is taught as a full species.
  const linkowane = [MODUL_SOW, MODUL_SWIATA_SOW, ...Object.values(MODUL_REGIONU), ...Object.values(MODUL_MIEJSCA), LEKCJA_GRUP.modul];
  for (const p of pelneMokradla) linkowane.push(MODUL_GRUPY[p.grupa]!);
  for (const slug of linkowane) {
    if (!gotowe.has(slug)) bledy.push(`content.ts: kod linkuje do modułu „${slug}”, którego nie ma wśród gotowych`);
  }
  if (!gotowe.get(LEKCJA_GRUP.modul)?.lekcje.some((l) => l.slug === LEKCJA_GRUP.lekcja)) {
    bledy.push(`content.ts: lekcji ${LEKCJA_GRUP.modul}/${LEKCJA_GRUP.lekcja} nie ma w moduly.json`);
  }
  for (const c of ciekawostki) {
    const m = gotowe.get(c.modul);
    if (!m) bledy.push(`ciekawostki.json: ${c.id}: moduł „${c.modul}” nie jest gotowym modułem`);
    else if (c.lekcja !== null && !m.lekcje.some((l) => l.slug === c.lekcja)) {
      bledy.push(`ciekawostki.json: ${c.id}: lekcji „${c.lekcja}” nie ma w module ${c.modul}`);
    }
    for (const id of c.gatunki) if (!idGatunkow.has(id)) bledy.push(`ciekawostki.json: ${c.id}: gatunku „${id}” nie ma w atlasie`);
  }
  bledy.push(...problemyBudowy(), ...problemyPunktu(), ...problemyKarty());
  const idPtakow = new Set([...idGatunkow, ...ptakiMokradel.map((p) => p.id)]);
  const okolice = new Set<string>(OKOLICE.map((o) => o.value));
  const miesiac = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 12;
  const idPunktow = new Set<string>();
  const tekst = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
  for (const p of punktyObserwacji) {
    const gdzie = `punkty-obserwacji.json: ${p.id}`;
    // Fields are checked for their type first, so one bad point is reported with the rest instead of crashing the check.
    if (typeof p.id !== 'string' || !ID.test(p.id) || idPunktow.has(p.id)) bledy.push(`${gdzie}: id ma być unikalne, małymi literami z łącznikami`);
    idPunktow.add(p.id);
    for (const pole of ['nazwa', 'opis', 'dojazd', 'pora_dnia', 'lekcja'] as const) if (!tekst(p[pole])) bledy.push(`${gdzie}: puste pole ${pole}`);
    if (!okolice.has(p.okolica)) bledy.push(`${gdzie}: nieznana okolica „${p.okolica}”`);
    if (p.rodzaj !== 'przelot' && p.rodzaj !== 'lokalne') bledy.push(`${gdzie}: rodzaj ma być „przelot” albo „lokalne”`);
    if (!(Math.abs(p.szer) <= 90 && Math.abs(p.dl) <= 180)) bledy.push(`${gdzie}: szer i dl mają być stopniami dziesiętnymi`);
    if (!Array.isArray(p.wiatr) || !p.wiatr.every((w) => (WIATRY as readonly string[]).includes(w))) bledy.push(`${gdzie}: wiatr ma być listą z ${WIATRY.join(', ')}`);
    const listaMiesiecy = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every(miesiac);
    if (!listaMiesiecy(p.miesiace)) bledy.push(`${gdzie}: miesiace mają być niepustą listą numerów 1–12`);
    if (!listaMiesiecy(p.szczyt)) bledy.push(`${gdzie}: szczyt ma być niepustą listą numerów 1–12`);
    else if (!p.szczyt.every((n) => p.miesiace?.includes(n))) bledy.push(`${gdzie}: każdy miesiąc ze szczytu ma być też w miesiacach`);
    if (!Array.isArray(p.gatunki) || !p.gatunki.length) bledy.push(`${gdzie}: brak gatunków`);
    else for (const id of p.gatunki) if (!idPtakow.has(id)) bledy.push(`${gdzie}: gatunku „${id}” nie ma w atlasie ani wśród ptaków mokradeł`);
    if (tekst(p.lekcja)) {
      const [modul, lekcja] = p.lekcja.split('/');
      if (!gotowe.get(modul)?.lekcje.some((l) => l.slug === lekcja)) bledy.push(`${gdzie}: lekcji „${p.lekcja}” nie ma wśród gotowych modułów`);
    }
    if (p.planer && !MIEJSCA_PLANERA.some((m) => m.value === p.planer)) bledy.push(`${gdzie}: planer nie zna miejsca „${p.planer}”`);
    if (!Array.isArray(p.zrodla) || !p.zrodla.every((z) => tekst(z?.nazwa) && typeof z.url === 'string' && /^https:\/\//.test(z.url))) {
      bledy.push(`${gdzie}: zrodla mają być listą źródeł z nazwą i adresem https`);
    }
  }
  if (bledy.length) throw new Error(`Niespójna treść kursu:\n- ${bledy.join('\n- ')}`);
  // What is still to check by hand stops nothing; `next dev` lists it (the build would print it once per worker).
  const doSprawdzenia = ptakiMokradel.filter((p) => p.todo).map((p) => `${p.id}: ${p.todo}`);
  if (doSprawdzenia.length && process.env.NODE_ENV === 'development') console.warn(`ptaki-mokradel.json, do sprawdzenia:\n- ${doSprawdzenia.join('\n- ')}`);
  const punktyDoSprawdzenia = punktyObserwacji.filter((p) => p.todo).map((p) => `${p.id}: ${p.todo}`);
  if (punktyDoSprawdzenia.length && process.env.NODE_ENV === 'development') console.warn(`punkty-obserwacji.json, do sprawdzenia:\n- ${punktyDoSprawdzenia.join('\n- ')}`);
  const doOdsluchania = Object.entries(nagrania).filter(([, n]) => !n.zatwierdzone).map(([id, n]) => `${id}: ${n.strona}`);
  if (doOdsluchania.length && process.env.NODE_ENV === 'development') console.warn(`nagrania.json, do odsłuchania (zatwierdzone: false):\n- ${doOdsluchania.join('\n- ')}`);
  const czekaNaFiszke = Object.entries(nagrania).filter(([, n]) => n.fiszka && !n.zatwierdzone).map(([id]) => id);
  if (czekaNaFiszke.length && process.env.NODE_ENV === 'development') console.warn(`nagrania.json, fiszka głosu czeka na zatwierdzenie: ${czekaNaFiszke.join(', ')}`);
}

sprawdzSpojnosc();

// ---- Moduł 0: the starting test ----

type PytanieTestuWPliku =
  | { id: string; rodzaj: 'sylwetka'; gatunek: string; grupa: string; odpowiedzi: string[] }
  | { id: string; rodzaj: 'zdjecie'; gatunek: string; zdjecie: 'lot' | 'siedzacy'; odpowiedzi: string[] }
  | { id: string; rodzaj: 'glos'; gatunek: string; nagranie: Nagranie; odpowiedzi: string[] }
  | { id: string; rodzaj: 'wiedza'; zrodlo: string; lekcja: string };

const PYTANIE_O = { sylwetka: 'Do której grupy należy ten ptak?', zdjecie: 'Co to za gatunek?', glos: 'Czyj to głos?' } as const;

/**
 * The starting test from content/test-startowy.json, read once and checked
 * when this module is imported, so the build stops on a question whose
 * species, photo, silhouette, group or quiz question does not exist.
 */
const TEST_STARTOWY: PytanieTestu[] = (() => {
  const plik = 'test-startowy.json';
  const { pytania } = JSON.parse(czytajSync(plik)) as { pytania: PytanieTestuWPliku[] };
  const blad = (id: string, co: string) => new Error(`${plik}: pytanie ${id}: ${co}`);
  const gatunek = (id: string, pytanie: string) => {
    const g = znajdzGatunek(id);
    if (!g) throw blad(pytanie, `nie ma gatunku ${id} w atlasie`);
    return g;
  };
  const wynik = pytania.map((p): PytanieTestu => {
    if (p.rodzaj === 'wiedza') {
      const [sciezka, numer] = p.zrodlo.split('#');
      const [slug, lekcja] = sciezka.split('/');
      const modul = znajdzModul(slug);
      const l = modul?.lekcje.find((x) => x.slug === lekcja);
      if (!modul || !l) throw blad(p.id, `nie ma lekcji ${sciezka}`);
      const md = czytajSync(`moduly/${sciezka}.md`);
      const pytanie = wyodrebnijQuiz(md, `moduly/${sciezka}.md`).quiz?.pytania[Number(numer) - 1];
      if (!pytanie) throw blad(p.id, `lekcja ${sciezka} nie ma w quizie pytania ${numer}`);
      // The link after the answer goes to the lesson that teaches it, not back to the quiz.
      const [slugUczy, lekcjaUczy] = (p.lekcja ?? '').split('/');
      const modulUczy = znajdzModul(slugUczy);
      const uczy = modulUczy?.lekcje.find((x) => x.slug === lekcjaUczy);
      if (!modulUczy || !uczy) throw blad(p.id, `nie ma lekcji ${p.lekcja}, która uczy tematu pytania`);
      return {
        id: p.id,
        rodzaj: 'wiedza',
        sciezka: 'a',
        pytanie: pytanie.pytanie,
        odpowiedzi: pytanie.odpowiedzi,
        poprawna: pytanie.poprawna,
        zrodlo: { href: `/moduly/${slugUczy}/${lekcjaUczy}`, tytul: `${uczy.tytul} (${modulUczy.id})` },
      };
    }
    const g = gatunek(p.gatunek, p.id);
    if (p.odpowiedzi.length < 2 || new Set(p.odpowiedzi).size !== p.odpowiedzi.length) throw blad(p.id, 'odpowiedzi muszą być co najmniej dwie i różne');
    const opis = { id: g.id, pl: g.pl, lat: g.lat };
    if (p.rodzaj === 'sylwetka') {
      if (!SYLWETKI[g.id]) throw blad(p.id, `gatunek ${g.id} nie ma sylwetki`);
      const grupy: readonly string[] = GRUPY_SYLWETEK;
      for (const o of p.odpowiedzi) if (!grupy.includes(o)) throw blad(p.id, `${o} nie jest jedną z ośmiu grup B1`);
      const poprawna = p.odpowiedzi.indexOf(p.grupa);
      if (poprawna < 0) throw blad(p.id, `grupy ${p.grupa} nie ma wśród odpowiedzi`);
      return { id: p.id, rodzaj: 'sylwetka', sciezka: 'b', pytanie: PYTANIE_O.sylwetka, odpowiedzi: p.odpowiedzi.map(wielkaLitera), poprawna, gatunek: opis };
    }
    const nazwy = p.odpowiedzi.map((id) => gatunek(id, p.id).pl);
    const poprawna = p.odpowiedzi.indexOf(g.id);
    if (poprawna < 0) throw blad(p.id, `gatunku ${g.id} nie ma wśród odpowiedzi`);
    if (p.rodzaj === 'zdjecie') {
      const z = zdjecia[g.id]?.[p.zdjecie];
      if (!z) throw blad(p.id, `gatunek ${g.id} nie ma zdjęcia ${p.zdjecie}`);
      return { id: p.id, rodzaj: 'zdjecie', sciezka: 'b', pytanie: PYTANIE_O.zdjecie, odpowiedzi: nazwy, poprawna, gatunek: opis, zdjecie: z };
    }
    // The same rules as a lesson's recordings (nagrania.json).
    const problemy = problemyNagrania(`${g.id}/test`, { ...p.nagranie, gatunek: g.id, opis: p.id }, g.lat);
    if (problemy.length) throw blad(p.id, problemy.join('; '));
    return { id: p.id, rodzaj: 'glos', sciezka: 'b', pytanie: PYTANIE_O.glos, odpowiedzi: nazwy, poprawna, gatunek: opis, nagranie: p.nagranie };
  });
  if (new Set(wynik.map((p) => p.id)).size !== wynik.length) throw new Error(`${plik}: identyfikatory pytań muszą być różne`);
  return wynik;
})();

/** Moduł 0: the fifteen questions of the starting test, in order. */
export function testStartowy() {
  return TEST_STARTOWY;
}
