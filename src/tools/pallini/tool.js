/* =============================================================
   PixelTools — src/tools/pallini/tool.js
   TOOL — PALLINI: il quaderno (abitudini, cose da fare, settimana)
   I dati stanno nel browser, li salva src/core/dati.js. Sei tipi:
     habit  { name, color, order, from, until?, goals }
            from / until = primo mese in cui c'è / mese da cui non c'è più
            goals = { '2026-12': 12 }: il numero scelto vale da quel mese in
            poi, così i mesi passati non cambiano · 0 = senza numero
     dot    { habit, day, time }   un pallino: '2026-12-30', '19:05'
            (time manca se segnato dopo, con "Era ieri")
     task   { text, order, month, day?, done, star? }
            star = importante: resta in vista, al massimo MAX_STARS
            day = giorno in cui si fa · senza day sta nella lista del mese
            done = giorno in cui è stata fatta davvero
     goal   { text, order, by, from, done?, habit?, target? }   obiettivo, da finire entro il mese `by`
            con habit e target si conta da solo: i pallini di quell'abitudine dal giorno `from`
     month  { month }   quel mese è stato preparato: la riga "Prepara" non torna
     answer { month, habit, answer }   Pagella: com'è andata con quell'abitudine, se ha voglia di dirlo
   Giorni e mesi sono testo, nell'ora del telefono: cambiando fuso orario
   un pallino non si sposta di giorno.
   ============================================================= */
import './style.css';
import view from './view.html?raw';
import { $, h, clamp } from '../../core/dom.js';
import { setStatus } from '../../core/ui.js';
import { loadAll, newItem, saveItem, removeItem, onOtherTab } from '../../core/dati.js';
import { downloadBlob } from '../../core/files.js';
import { backupBox } from '../../core/backup.js';
import { t, addTexts, lang } from '../../core/lingua.js';
import { reportImage } from './pagella.js';
import { createScene } from './scena.js';
import en from './testi/en.js';
import it from './testi/it.js';

addTexts({ en, it });

export { view };

const TOOL = 'pallini';
const MAX_GOAL = 31;
const MAX_STARS = 3;    // cose importanti: poche, se no non lo è più nessuna
const MAX_TARGET = 999;
const AHEAD = 12;       // mesi avanti in cui ci si può organizzare
const FIRST_HABITS = 5; // abitudini sempre in vista; le altre si aprono
const NOTE_TIME = 8000; // quanto resta "✓ Segnato · Cambia"
/** Colore salvato → colore del sito (se il sito cambia tinta, cambiano anche i pallini) */
const COLORS = {
  coral: '--c-merge', orange: '--c-pallini', yellow: '--c-img2pdf', green: '--c-convert',
  teal: '--c-pixel', blue: '--c-sign', lilac: '--c-zip', pink: '--c-crochet',
};

/* ---------- Giorni e mesi ---------- */
const two = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const timeOf = (d) => `${d.getHours()}:${two(d.getMinutes())}`;
const toDate = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
const locale = { it: 'it-IT', en: 'en-GB' }[lang] ?? lang;
const monthName = (month) => toDate(`${month}-01`).toLocaleDateString(locale, { month: 'long' });
const longDay = (day) => toDate(day).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = (day) => toDate(day).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
const weekday = (day) => toDate(day).toLocaleDateString(locale, { weekday: 'long', day: 'numeric' });
const addDays = (day, n) => { const d = toDate(day); d.setDate(d.getDate() + n); return dayOf(d); };
/** Il lunedì della settimana di quel giorno */
const mondayOf = (day) => addDays(day, -((toDate(day).getDay() + 6) % 7));
const prevMonth = (month) => addDays(`${month}-01`, -1).slice(0, 7);
const nextMonth = (month) => addDays(`${month}-28`, 4).slice(0, 7);
const monthsAfter = (month, n) => { const [y, m] = month.split('-').map(Number); return dayOf(new Date(y, m - 1 + n, 1)).slice(0, 7); };
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Adesso: si ricalcola a ogni disegno, la pagina può restare aperta dopo mezzanotte */
function clock() {
  const now = new Date();
  const today = dayOf(now);
  return { today, yesterday: addDays(today, -1), tomorrow: addDays(today, 1), time: timeOf(now), month: today.slice(0, 7), days: new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() };
}

/** Pagella: le risposte possibili a "Com'è andata?" */
const ANSWERS = ['time', 'tired', 'forgot', 'notnow', 'fine'];

/** Un elemento letto da un backup è fatto come deve? (vedi i tipi in cima) */
const isMonth = (v) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const isDay = (v) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
const isText = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
const VALID = {
  habit: (x) => isText(x.name, 40) && Object.hasOwn(COLORS, x.color) && Number.isFinite(x.order) && isMonth(x.from) && (x.until == null || isMonth(x.until))
    && x.goals !== null && typeof x.goals === 'object' && Object.entries(x.goals).every(([m, n]) => isMonth(m) && Number.isInteger(n) && n >= 0 && n <= MAX_GOAL),
  dot: (x) => typeof x.habit === 'string' && isDay(x.day) && (x.time == null || /^\d{1,2}:\d{2}$/.test(x.time)),
  task: (x) => isText(x.text, 120) && Number.isFinite(x.order) && isMonth(x.month) && (x.day == null || isDay(x.day)) && (x.done == null || isDay(x.done)) && (x.star == null || typeof x.star === 'boolean'),
  month: (x) => isMonth(x.month),
  goal: (x) => isText(x.text, 120) && Number.isFinite(x.order) && isMonth(x.by) && isDay(x.from) && (x.done == null || isDay(x.done))
    && (x.habit == null || (typeof x.habit === 'string' && Number.isInteger(x.target) && x.target > 0 && x.target <= MAX_TARGET)),
  answer: (x) => isMonth(x.month) && typeof x.habit === 'string' && ANSWERS.includes(x.answer),
};
const isValid = (x) => Object.hasOwn(VALID, x.type) && VALID[x.type](x);

function tick() {
  const span = h('span', { class: 'pl-tick', 'aria-hidden': 'true' });
  span.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-12"/></svg>'; // statico, nostro
  return span;
}

export async function init(ws, toolHooks) {
  const status = $('.status', ws);
  const els = { head: $('#pl-month-head', ws), habitsBox: $('#pl-habits', ws).parentElement, tasksBox: $('#pl-tasks', ws).parentElement, goalsBox: $('#pl-goals-box', ws), habits: $('#pl-habits', ws), tasksTitle: $('#pl-tasks-title', ws), tasks: $('#pl-tasks', ws), todayBox: $('#pl-today-box', ws), todayTitle: $('#pl-today-title', ws), today: $('#pl-today', ws), week: $('#pl-view-week', ws), report: $('#pl-view-report', ws), prep: $('#pl-prep', ws) };

  // Il capibara e la sua pianta: una striscia nel Mese, grande nel Riepilogo
  const strip = createScene(true);
  const stage = createScene(false);
  $('#pl-scene', ws).append(strip.el);

  let items = [];
  let ready = false;
  let form = null;      // scheda aperta: { kind: 'habit' | 'task' | 'prep', page: 'month' | 'week', id, day?, el }
                        // (el resta lo stesso tra un disegno e l'altro: non si perde quello che si scrive)
  let shownMonth = null; // mese che si guarda nella pagina Mese (null = quello di adesso, anche quando cambia)
  const unfolded = { habits: false, tasks: false, goals: false }; // tendine aperte (gli obiettivi partono sempre chiusi: non sono per oggi)
  let cheer = null;     // un obiettivo che cresce: { habit, text }, sotto l'abitudine appena segnata
  let weekShift = 0;    // settimana mostrata: 0 = questa, -1 = la scorsa…
  let openDay = null;   // giorno aperto nella settimana, uno alla volta (null = oggi, '' = nessuno)
  let reportMonth = null; // mese della pagella (null = quello di adesso, anche quando cambia)
  let closedOpen = false; // pagella: aperto l'elenco delle cose fatte
  let open = null;      // riga aperta sotto un'abitudine: { habit, dot? } (dot = pallino toccato)
  let note = null;      // avviso breve al posto dei numeri: { id, text, action, fn }
  let noteTimer = 0;
  let stale = false;    // un'altra scheda del browser ha salvato mentre qui si scriveva

  /* ---------- Leggere ---------- */
  const byOrder = (a, b) => a.order - b.order || a.created - b.created;
  /** Aggiunta e tolta nello stesso mese = era una prova: sparisce del tutto, con i suoi pallini */
  const isTrial = (x) => x.type === 'habit' && x.until <= x.from;
  function alive(type) {
    const list = items.filter((x) => x.type === type && !x.deleted && !isTrial(x));
    if (type !== 'dot') return list;
    const trials = new Set(items.filter(isTrial).map((x) => x.id));
    return trials.size ? list.filter((x) => !trials.has(x.habit)) : list;
  }
  const habitsOf = (month) => alive('habit').filter((x) => x.from <= month && !(x.until <= month)).sort(byOrder);
  const dotsOf = (habit, month) => alive('dot')
    .filter((x) => x.habit === habit.id && x.day.startsWith(month))
    .sort((a, b) => a.day.localeCompare(b.day) || a.created - b.created);
  /** Lista del mese: quelle senza giorno. Fatte questo mese + ancora aperte, anche dei mesi prima */
  const tasksOf = (month) => alive('task').filter((x) => !x.day && x.month <= month && (!x.done || x.done.startsWith(month))).sort(byOrder);
  /** Il giorno in cui si vede una cosa. Se il suo giorno è passato e non è fatta, aspetta in "Oggi":
      niente liste di ritardi. Se è stata fatta dopo, resta nel giorno in cui è stata fatta. */
  function shownDay(task, today) {
    if (!task.day) return null;
    const least = task.done ?? today;
    return task.day < least ? least : task.day;
  }
  const starred = (x) => Boolean(x.star) && !x.done;
  /** Si può mettere un'altra stella? Ogni mese ha le sue */
  const starsFree = (month, except) => alive('task').filter((x) => starred(x) && x !== except && (month > clock().month ? x.month === month : x.month <= month)).length < MAX_STARS;
  const tasksOn = (day, today) => alive('task').filter((x) => shownDay(x, today) === day).sort(byOrder);
  function goalOf(habit, month) {
    const last = Object.keys(habit.goals).filter((m) => m <= month).sort().at(-1);
    return last ? habit.goals[last] : 0;
  }
  const nextOrder = (type) => Math.max(0, ...alive(type).map((x) => x.order)) + 1;

  /* ---------- Salvare ---------- */
  async function store(promise) {
    try {
      await promise;
      if (status.dataset.type === 'error') setStatus(status);
    } catch (err) {
      console.error(err);
      setStatus(status, t('pallini.error.save'), 'error');
    }
  }
  const save = (item) => { if (!items.includes(item)) items.push(item); store(saveItem(item)); };
  const remove = (item) => { store(removeItem(item)); };

  async function load() {
    try {
      items = await loadAll(TOOL);
      ready = true;
      stale = false;
      draw();
    } catch (err) {
      console.error(err);
      setStatus(status, t('pallini.error.load'), 'error');
    }
  }

  function say(id, text, action, fn) {
    note = { id, text, action, fn };
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { note = null; draw(); }, NOTE_TIME);
  }

  function closeForm() {
    form = null;
    if (stale) load(); else draw();
  }

  /* ---------- Pezzi della pagina ---------- */
  const button = (props, ...children) => h('button', { type: 'button', ...props }, ...children);
  const small = (label, onclick, extra = {}) => button({ class: 'btn btn-small', onclick, ...extra }, label);
  const link = (label, onclick, key) => button({ class: 'pl-link', onclick, dataset: { key } }, label);

  const habitOf = (goal) => alive('habit').find((x) => x.id === goal.habit);
  const countGoal = (goal) => alive('dot').filter((x) => x.habit === goal.habit && x.day >= goal.from).length;
  const reached = (goal) => (goal.habit ? countGoal(goal) >= goal.target : Boolean(goal.done));

  /** Aggiunge un pallino e, se fa crescere un obiettivo, lo ricorda: a metà, quasi alla fine e all'arrivo.
      Nel resto del tempo, silenzio. */
  function grow(habit, dot) {
    const goals = alive('goal').filter((x) => x.habit === habit.id && dot.day >= x.from);
    save(dot);
    cheer = null;
    goals.forEach((goal) => {
      const n = countGoal(goal);
      const { target } = goal;
      let step = null;
      if (n === target) step = 'done';
      else if (target >= 10 && n === target - Math.ceil(target / 12)) step = 'near';
      else if (target >= 10 && n === Math.ceil(target / 2)) step = 'half';
      if (step) cheer = { habit: habit.id, done: step === 'done', text: t(`pallini.goal.say.${step}`, { name: habit.name, n, target }) };
    });
  }

  function addDot(habit, now) {
    const dot = newItem(TOOL, 'dot', { habit: habit.id, day: now.today, time: now.time });
    grow(habit, dot);
    open = null;
    say(habit.id, t('pallini.marked'), t('pallini.change'), () => { note = null; open = { habit: habit.id }; draw(); });
    draw();
  }

  /** Senza numero i quadretti sono i giorni del mese: se ne può segnare uno passato */
  function addPastDot(habit, day) {
    const dot = newItem(TOOL, 'dot', { habit: habit.id, day });
    grow(habit, dot);
    open = null;
    say(habit.id, t('pallini.markedFor', { day: shortDay(day) }));
    draw();
  }

  function removeDot(habit, dot) {
    cheer = null;
    remove(dot);
    open = null;
    note = null;
    draw();
  }

  /** Una riga che apre e chiude: a sinistra cosa c'è, a destra un assaggio */
  function fold(name, label, hint, children) {
    const isOpen = unfolded[name];
    return h('div', { class: `pl-fold${isOpen ? ' is-open' : ''}` },
      h('h5', {}, button({ class: 'pl-dayhead', 'aria-expanded': String(isOpen), dataset: { key: `fold-${name}` }, onclick: () => { unfolded[name] = !isOpen; draw(); } },
        h('span', { class: 'pl-dayname' }, label),
        h('span', { class: 'pl-foldhint' }, isOpen ? '' : hint),
        h('span', { class: 'pl-arrow', 'aria-hidden': 'true' }))),
      isOpen && h('div', {}, ...children));
  }

  /** In un mese passato: un pallino dimenticato si aggiunge scegliendo il giorno */
  function forgotten(habit, view) {
    const date = h('input', { type: 'date', min: `${view.month}-01`, max: `${view.month}-${two(view.days)}`, value: `${view.month}-${two(view.days)}`, 'aria-label': t('pallini.past.day') });
    return h('div', { class: 'pl-extra' }, h('span', {}, t('pallini.past.ask')), date,
      small(t('pallini.past.mark'), () => { if (date.value.startsWith(view.month) && date.checkValidity()) addPastDot(habit, date.value); }));
  }

  /** La riga sotto l'abitudine: scelte su oggi, oppure il pallino toccato */
  function habitExtra(habit, now, todays) {
    if (open?.habit !== habit.id) return null;
    if (open.dot) {
      const { day, time } = open.dot;
      return h('div', { class: 'pl-extra' },
        h('span', {}, time ? t('pallini.doneOnAt', { day: longDay(day), time }) : t('pallini.doneOn', { day: longDay(day) })),
        small(t('pallini.remove'), () => removeDot(habit, open.dot)));
    }
    if (now.when === 'past') return forgotten(habit, now);
    const last = todays.at(-1);
    if (!last) return null; // nel frattempo è passata la mezzanotte
    return h('div', { class: 'pl-extra' },
      small(t('pallini.wasYesterday'), () => {
        last.day = now.yesterday; // il primo del mese il pallino va nel mese prima
        delete last.time;
        save(last);
        open = null;
        say(habit.id, t('pallini.markedYesterday'));
        draw();
      }),
      small(t('pallini.again'), () => addDot(habit, now)),
      small(t('pallini.remove'), () => removeDot(habit, last)));
  }

  function habitRow(habit, now) {
    if (form?.kind === 'habit' && form.id === habit.id) return form.el;
    const dots = dotsOf(habit, now.month);
    const todays = dots.filter((x) => x.day === now.today);
    const goal = goalOf(habit, now.month);
    const isOpen = open?.habit === habit.id;

    // Il bottone grande e i quadretti vuoti fanno la stessa cosa: segnano oggi.
    // Se oggi c'è già un pallino si aprono le scelte, mai un secondo per sbaglio.
    const markToday = () => {
      if (now.when === 'past') { open = isOpen && !open.dot ? null : { habit: habit.id }; note = null; draw(); return; }
      const at = clock();
      if (!dotsOf(habit, at.month).some((x) => x.day === at.today)) { addDot(habit, at); return; }
      open = isOpen && !open.dot ? null : { habit: habit.id };
      note = null;
      draw();
    };
    const main = now.when === 'next' ? h('span', { class: 'pl-dot is-next', 'aria-hidden': 'true' }) : button({
      class: `pl-dot${now.when === 'past' ? ' is-past' : todays.length ? ' is-done' : ''}`,
      'aria-label': now.when === 'past' ? t('pallini.past.add', { name: habit.name }) : t(todays.length ? 'pallini.dot.done' : 'pallini.dot.add', { name: habit.name }),
      'aria-expanded': todays.length ? String(isOpen && !open.dot) : null,
      dataset: { key: `dot-${habit.id}` },
      onclick: markToday,
    }, now.when === 'past' ? String(dots.length) : todays.length ? tick() : '+');

    let when = t('pallini.never');
    if (todays.length > 1) when = t('pallini.todayMany', { n: todays.length });
    else if (todays.length) when = todays[0].time ? t('pallini.today', { time: todays[0].time }) : '✓';
    else {
      const last = alive('dot').filter((x) => x.habit === habit.id && x.day < now.today).map((x) => x.day).sort().at(-1);
      if (last) when = t('pallini.last', { day: last === now.yesterday ? t('pallini.yesterday') : shortDay(last) });
    }
    const count = goal ? t('pallini.count', { n: dots.length, goal }) : t('pallini.countFree', { n: dots.length });
    const line = { past: '', next: goal ? t('pallini.countFree', { n: goal }) : t('pallini.form.goalFree') }[now.when] ?? `${count} · ${when}`;
    const info = note?.id === habit.id
      ? h('span', { class: 'pl-info', role: 'status' }, h('b', {}, note.text), note.fn ? link(note.action, note.fn, `note-${habit.id}`) : null)
      : h('span', { class: 'pl-info' }, line);

    const cell = (dot) => (dot
      ? button({
        class: `pl-cell on${isOpen && open.dot === dot ? ' is-open' : ''}`,
        'aria-label': t('pallini.doneOn', { day: longDay(dot.day) }),
        dataset: { key: `cell-${dot.id}` },
        onclick: () => { open = isOpen && open.dot === dot ? null : { habit: habit.id, dot }; note = null; draw(); },
      })
      : null);
    // Quadretto vuoto: per la tastiera e i lettori di schermo c'è già il bottone grande
    const emptyCell = () => (now.when === 'next' ? h('span', { class: 'pl-cell' }) : button({ class: 'pl-cell', tabindex: '-1', 'aria-hidden': 'true', onclick: markToday }));
    const dayCell = (n) => {
      const day = `${now.month}-${two(n)}`;
      const dot = dots.find((x) => x.day === day);
      if (dot) return cell(dot);
      if (day === now.today) return emptyCell();
      if (day > now.today) return h('span', { class: 'pl-cell' }); // il futuro non si segna
      return button({ class: 'pl-cell', 'aria-label': t('pallini.dot.addDay', { name: habit.name, day: longDay(day) }), onclick: () => addPastDot(habit, day) });
    };
    // Con un numero: tanti quadretti quante volte. Senza: uno per ogni giorno del mese.
    // Un mese passato ricorda solo quello che è stato fatto: niente quadretti vuoti.
    const cells = now.when === 'past' ? dots.map(cell) : goal
      ? Array.from({ length: Math.max(goal, dots.length) }, (_, i) => cell(dots[i]) ?? emptyCell())
      : Array.from({ length: now.days }, (_, i) => dayCell(i + 1));

    const row = h('div', { class: 'pl-habit' }, main,
      h('div', { class: 'pl-body' },
        h('div', { class: 'pl-line' },
          now.when === 'past' ? h('span', { class: 'pl-name' }, habit.name) : button({ class: 'pl-name', 'aria-label': t('pallini.edit', { name: habit.name }), dataset: { key: `name-${habit.id}` }, onclick: () => openHabitForm(habit) }, habit.name),
          info),
        h('div', { class: `pl-strip${cells.length > 20 ? ' is-long' : ''}` }, ...cells)),
      habitExtra(habit, now, todays),
      cheer?.habit === habit.id && h('div', { class: `pl-cheer${cheer.done ? ' is-done' : ''}`, role: 'status' }, h('p', {}, cheer.text),
        button({ class: 'pl-x', 'aria-label': t('pallini.form.close'), onclick: () => { cheer = null; draw(); } }, '✕')));
    row.style.setProperty('--dot', `var(${COLORS[habit.color] ?? COLORS.coral})`);
    return row;
  }

  /* ---------- Schede: uguali per abitudini e cose da fare ----------
     Nuova:    [Salva e prossima] (Invio) salva e resta aperta · [Fine] salva e chiude
     Modifica: [Fine] (Invio) salva e chiude · sotto, le altre azioni
     ✕ o Esc:  chiude senza salvare
     submit(next) salva se c'è scritto qualcosa; next = vuole continuare */
  function openForm({ kind, item, page = 'month', day, title, fields, focus, submit, more }) {
    const done = (next) => (e) => { e?.preventDefault(); submit(next); };
    const el = h('form', {
      class: 'pl-form', novalidate: true, 'aria-label': title,
      onsubmit: done(!item),
      onkeydown: (e) => { if (e.key === 'Escape') closeForm(); },
    },
    h('div', { class: 'pl-formhead' }, h('strong', {}, title), button({ class: 'pl-x', 'aria-label': t('pallini.form.close'), onclick: closeForm }, '✕')),
    ...fields,
    h('div', { class: 'pl-buttons' },
      !item && h('button', { class: 'btn btn-primary btn-small', type: 'submit' }, t('pallini.form.next')),
      item ? h('button', { class: 'btn btn-primary btn-small', type: 'submit' }, t('pallini.form.done')) : small(t('pallini.form.done'), done(false))),
    more);
    open = null;
    note = null;
    form = { kind, page, day, id: item?.id ?? 'new', el };
    draw();
    focus.focus();
  }

  function openHabitForm(habit) {
    const month = shownMonth ?? clock().month;
    let goal = habit ? goalOf(habit, month) : 12;
    /** Il primo colore non ancora usato */
    const freeColor = () => {
      const used = habitsOf(month).map((x) => x.color);
      return Object.keys(COLORS).find((c) => !used.includes(c)) ?? 'coral';
    };
    let color = habit?.color ?? freeColor();

    const name = h('input', { type: 'text', id: 'pl-f-name', maxlength: 40, autocomplete: 'off', placeholder: t('pallini.form.namePlaceholder'), value: habit?.name ?? '' });
    const out = h('output', { class: 'pl-goal' });
    const showGoal = () => { out.textContent = goal || t('pallini.form.goalFree'); };
    const step = (n) => () => { goal = clamp(goal + n, 0, MAX_GOAL); showGoal(); };
    showGoal();

    const swatches = h('div', { class: 'pl-colors', role: 'radiogroup', 'aria-label': t('pallini.form.color') },
      ...Object.keys(COLORS).map((c) => {
        const radio = h('input', { type: 'radio', name: 'pl-color', value: c, 'aria-label': t(`pallini.color.${c}`), onchange: () => { color = c; } });
        radio.checked = c === color;
        const dot = h('span');
        dot.style.background = `var(${COLORS[c]})`;
        return h('label', { title: t(`pallini.color.${c}`) }, radio, dot);
      }));

    const move = (dir) => () => {
      const list = habitsOf(month);
      const i = list.indexOf(habit);
      const j = i + dir;
      if (i < 0 || !list[j]) return;
      list.splice(j, 0, ...list.splice(i, 1));
      list.forEach((x, n) => { if (x.order !== n + 1) { x.order = n + 1; save(x); } });
      draw();
    };
    // Togliere un'abitudine chiede conferma: al posto dei bottoni, una domanda chiara
    const more = habit && h('div', { class: 'pl-buttons pl-more' });
    const showMore = () => more.replaceChildren(small(t('pallini.form.up'), move(-1)), small(t('pallini.form.down'), move(1)), small(t('pallini.form.remove'), askRemove));
    const askRemove = () => {
      const no = small(t('pallini.form.no'), showMore);
      more.replaceChildren(h('strong', {}, t('pallini.form.removeAsk', { name: habit.name })),
        h('p', { class: 'hint' }, t(habit.from === month ? 'pallini.form.removeAll' : 'pallini.form.removeKeep')),
        small(t('pallini.form.yes'), () => {
          habit.until = month; // i mesi passati la ricordano ancora
          save(habit);
          closeForm();
        }), no);
      no.focus();
    };
    if (habit) showMore();

    openForm({
      kind: 'habit', item: habit, more, focus: name,
      title: t(habit ? 'pallini.form.edit' : 'pallini.form.new'),
      fields: [
        h('label', { class: 'pl-field' }, t('pallini.form.name'), name),
        h('div', { class: 'pl-field' }, t('pallini.form.goal'),
          h('div', { class: 'pl-stepper' }, small('−', step(-1), { 'aria-label': t('pallini.form.less') }), out, small('+', step(1), { 'aria-label': t('pallini.form.more') }))),
        h('div', { class: 'pl-field' }, t('pallini.form.color'), swatches),
      ],
      submit: (next) => {
        const text = name.value.trim() || habit?.name;
        if (text) {
          const target = habit ?? newItem(TOOL, 'habit', { from: month, order: nextOrder('habit'), goals: {} });
          target.name = text;
          target.color = color;
          if (!habit || goalOf(habit, month) !== goal) target.goals = { ...target.goals, [month]: goal };
          save(target);
        }
        if (!next) { closeForm(); return; }
        if (text) { // pronta per la prossima, con un colore nuovo
          name.value = '';
          goal = 12;
          showGoal();
          color = freeColor();
          swatches.querySelector(`[value="${color}"]`).checked = true;
          draw();
        }
        name.focus();
      },
    });
  }

  /* ---------- Cose da fare ---------- */
  /** "Quando?" — scelte rapide e, per il resto, il calendario del telefono */
  function whenField(day, now) {
    const date = h('input', { type: 'date', min: now.today, 'aria-label': t('pallini.when.other') });
    const known = { '': null, today: now.today, tomorrow: now.tomorrow };
    const start = Object.keys(known).find((k) => known[k] === (day ?? null)) ?? 'other';
    if (start === 'other') date.value = day;
    date.hidden = start !== 'other';
    const radios = ['', 'today', 'tomorrow', 'other'].map((value) => {
      const radio = h('input', { type: 'radio', name: 'pl-when', value, onchange: () => {
        date.hidden = value !== 'other';
        if (value !== 'other') return;
        date.focus();
        try { date.showPicker(); } catch { /* dove non si può, si apre toccando il campo */ }
      } });
      radio.checked = value === start;
      return radio;
    });
    const el = h('div', { class: 'pl-field' }, t('pallini.when'),
      h('div', { class: 'pl-chips', role: 'radiogroup', 'aria-label': t('pallini.when') },
        ...radios.map((radio) => h('label', {}, radio, h('span', {}, t(`pallini.when.${radio.value || 'none'}`))))),
      date);
    return {
      el,
      value: () => {
        const { value } = radios.find((x) => x.checked);
        return value === 'other' ? date.value || null : known[value];
      },
    };
  }

  function place(task, day) {
    task.day = day;
    task.order = nextOrder('task'); // in fondo al giorno dove arriva
    save(task);
  }

  /** Era per un altro giorno: decide lei o lui cosa farne, con un tocco */
  function lateAsk(task, now) {
    const choice = (label, day) => small(t(label), () => {
      place(task, day);
      if (day !== now.today) say('tasks', t('pallini.task.moved', { text: task.text, day: day ? dayName(day) : t('pallini.listName') }));
      draw();
    });
    return h('div', { class: 'pl-late' },
      h('p', {}, t('pallini.late.ask', { day: task.day === now.yesterday ? t('pallini.yesterday') : longDay(task.day) })),
      choice('pallini.late.today', now.today), choice('pallini.late.tomorrow', now.tomorrow), choice('pallini.late.none', null));
  }

  /** task = quella da modificare · day = nuova, già in quel giorno (dalla settimana) · text = già scritto */
  function openTaskForm({ task, page, day, text = '' }) {
    const now = clock();
    const input = h('input', { type: 'text', maxlength: 120, autocomplete: 'off', placeholder: t('pallini.task.placeholder'), value: task?.text ?? text });
    // Il giorno si decide nella Settimana. Qui la domanda c'è solo per una cosa che un giorno ce l'ha già
    const when = !day && (task?.day || page === 'week') ? whenField(task?.day, now) : null;
    const month = (page === 'month' && shownMonth) || now.month;
    const star = h('input', { type: 'checkbox' });
    star.checked = Boolean(task?.star);
    const starText = h('small');
    const showStar = () => {
      star.disabled = !star.checked && !starsFree(month, task);
      starText.textContent = star.disabled ? t('pallini.star.full', { n: MAX_STARS }) : t('pallini.star.hint');
    };
    star.addEventListener('change', showStar);
    showStar();
    const starEl = h('label', { class: 'pl-starfield' }, star, h('span', { class: 'pl-star', 'aria-hidden': 'true' }, '★'), h('span', {}, t('pallini.star'), starText));

    // Nel giorno: si può anche prendere una cosa dalla lista del mese
    const waiting = day ? tasksOf(now.month).filter((x) => !x.done).sort((a, b) => starred(b) - starred(a)) : [];
    const pick = waiting.length > 0 && h('div', { class: 'pl-field' }, t('pallini.task.pick'),
      h('div', { class: 'pl-picks' }, ...waiting.map((x) => {
        const b = small(starred(x) ? `★ ${x.text}` : x.text, () => { place(x, day); b.remove(); draw(); if (!pick.querySelector('.btn')) pick.remove(); });
        return b;
      })));

    openForm({
      kind: 'task', item: task, page, day, focus: input,
      title: day ? capital(longDay(day)) : t(task ? 'pallini.task.edit' : 'pallini.task.title'),
      fields: [h('label', { class: 'pl-field' }, t('pallini.task.label'), input), starEl, when?.el, pick],
      more: task && h('div', { class: 'pl-buttons pl-more' }, small(t('pallini.remove'), () => { remove(task); closeForm(); })),
      submit: (next) => {
        const text = input.value.trim();
        const target = day ?? (when ? when.value() : task?.day ?? null);
        let moved = false;
        if (task) {
          if (text) task.text = text;
          task.star = star.checked;
          moved = (task.day ?? null) !== target;
          if (moved) place(task, target); else save(task);
        } else if (text) {
          save(newItem(TOOL, 'task', { text, month, day: target, order: nextOrder('task'), done: null, star: star.checked }));
          moved = Boolean(target);
          // La tendina è chiusa: diciamo che la cosa c'è
          if (!target && !star.checked && !unfolded.tasks) say('tasks', t('pallini.task.added', { text }));
        }
        // Dalla pagina del mese una cosa con un giorno "sparisce" nella settimana: diciamo dove è andata
        if (moved && page === 'month' && target) say('tasks', t('pallini.task.moved', { text: text || task.text, day: dayName(target) }));
        if (!next) { closeForm(); return; }
        input.value = '';
        star.checked = false;
        showStar();
        draw();
        input.focus();
      },
    });
  }

  /* ---------- Obiettivi ----------
     Da spuntare, oppure da contare: i pallini li conta da solo. Si vede quanto
     è stato fatto, mai un ritardo. Se il mese passa, una domanda sola. */
  const monthYear = (month, now) => monthName(month) + (month.slice(0, 4) === now.month.slice(0, 4) ? '' : ` ${month.slice(0, 4)}`);

  function openGoalForm(goal) {
    const now = clock();
    const habits = habitsOf(now.month);
    if (goal?.habit && !habits.some((x) => x.id === goal.habit) && habitOf(goal)) habits.push(habitOf(goal));
    let counting = Boolean(goal?.habit);
    const input = h('input', { type: 'text', maxlength: 120, autocomplete: 'off', placeholder: t('pallini.goal.placeholder'), value: counting ? '' : goal?.text ?? '' });
    const which = h('select', { 'aria-label': t('pallini.goal.habit') }, ...habits.map((x) => h('option', { value: x.id }, x.name)));
    if (goal?.habit) which.value = goal.habit;
    const many = h('input', { type: 'number', min: 1, max: MAX_TARGET, inputmode: 'numeric', value: goal?.target ?? 60, 'aria-label': t('pallini.goal.many') });
    const end = `${now.month.slice(0, 4)}-12`;
    const months = Array.from({ length: AHEAD + 1 }, (_, i) => monthsAfter(now.month, i));
    if (goal && !months.includes(goal.by)) months.push(goal.by);
    const by = h('select', { 'aria-label': t('pallini.goal.by') }, ...months.sort().map((m) => h('option', { value: m }, m === end ? t('pallini.goal.yearEnd', { year: end.slice(0, 4) }) : capital(monthYear(m, now)))));
    by.value = goal?.by ?? end;

    const textField = h('label', { class: 'pl-field' }, t('pallini.goal.what'), input);
    const countField = h('div', { class: 'pl-field' }, t('pallini.goal.habit'), h('div', { class: 'pl-goalcount' }, which, many, h('span', {}, t('pallini.goal.times'))), h('p', { class: 'hint' }, t('pallini.goal.auto')));
    const show = () => { textField.hidden = counting; countField.hidden = !counting; };
    const kinds = ['check', 'count'].map((kind) => {
      const radio = h('input', { type: 'radio', name: 'pl-goalkind', value: kind, onchange: () => { counting = kind === 'count'; show(); } });
      radio.checked = counting === (kind === 'count');
      return h('label', {}, radio, h('span', {}, t(`pallini.goal.${kind}`)));
    });
    show();

    openForm({
      kind: 'goal', item: goal, focus: counting ? many : input,
      title: t(goal ? 'pallini.goal.edit' : 'pallini.goal.title'),
      // Per contare serve un'abitudine; un obiettivo già creato non cambia tipo
      fields: [!goal && habits.length > 0 && h('div', { class: 'pl-chips', role: 'radiogroup', 'aria-label': t('pallini.goal.title') }, ...kinds),
        textField, countField, h('label', { class: 'pl-field' }, t('pallini.goal.by'), by)],
      more: goal && h('div', { class: 'pl-buttons pl-more' }, small(t('pallini.remove'), () => { remove(goal); closeForm(); })),
      submit: (next) => {
        const target = clamp(Math.round(Number(many.value)) || 0, 0, MAX_TARGET);
        const text = counting ? habits.find((x) => x.id === which.value)?.name : input.value.trim() || goal?.text;
        const valid = text && (!counting || target > 0);
        if (valid) {
          const item = goal ?? newItem(TOOL, 'goal', { order: nextOrder('goal'), from: now.today, done: null });
          Object.assign(item, { text, by: by.value }, counting ? { habit: which.value, target } : {});
          save(item);
        }
        if (!next) { closeForm(); return; }
        input.value = '';
        draw();
        (counting ? many : input).focus();
      },
    });
  }

  function goalRow(goal, now) {
    if (form?.kind === 'goal' && form.id === goal.id) return form.el;
    const pencil = button({ class: 'pl-pencil', 'aria-label': t('pallini.edit', { name: goal.text }), dataset: { key: `goal-${goal.id}` }, onclick: () => openGoalForm(goal) }, '✎');
    const until = goal.by !== `${now.month.slice(0, 4)}-12` && !reached(goal) && h('small', {}, t('pallini.goal.until', { month: monthYear(goal.by, now) }));
    if (!goal.habit) {
      const box = h('input', { type: 'checkbox', dataset: { key: `goalbox-${goal.id}` }, onchange: () => { goal.done = box.checked ? clock().today : null; save(goal); draw(); } });
      box.checked = Boolean(goal.done);
      return h('div', { class: `pl-task${goal.done ? ' is-done' : ''}` },
        h('label', {}, box, h('span', { class: 'pl-check' }, tick()), h('span', { class: 'pl-text' }, goal.text, until)), pencil);
    }
    const habit = habitOf(goal);
    const n = countGoal(goal);
    const name = habit?.name ?? goal.text;
    const fill = h('span');
    fill.style.width = `${Math.min(100, (n / goal.target) * 100)}%`;
    fill.style.background = `var(${COLORS[habit?.color] ?? COLORS.coral})`;
    return h('div', { class: `pl-goalrow${n >= goal.target ? ' is-done' : ''}` },
      h('div', { class: 'pl-body' },
        h('div', { class: 'pl-line' }, h('span', { class: 'pl-text' }, t('pallini.goal.row', { name, target: goal.target }), until),
          h('span', { class: 'pl-info' }, n >= goal.target ? h('b', {}, t('pallini.goal.reached')) : t('pallini.goal.sofar', { n }))),
        h('div', { class: 'pl-bar', 'aria-hidden': 'true' }, fill)),
      pencil);
  }

  /** Il mese scelto è passato: tre strade, tutte vanno bene */
  function goalAsk(goal, now) {
    const year = now.month.slice(0, 4);
    const sameYear = goal.by.slice(0, 4) === year;
    const to = (month) => () => { goal.by = month; save(goal); draw(); };
    return h('div', { class: 'pl-late' }, h('p', {}, t('pallini.goal.ask', { name: goal.habit ? habitOf(goal)?.name ?? goal.text : goal.text, month: monthYear(goal.by, now) })),
      small(t('pallini.goal.more'), to(monthsAfter(now.month, 1))),
      small(t(sameYear ? 'pallini.goal.thisEnd' : 'pallini.goal.thisYear'), to(`${year}-12`)),
      small(t('pallini.goal.letgo'), () => { remove(goal); draw(); }));
  }

  function drawGoals(now, view) {
    els.goalsBox.hidden = Boolean(view.when);
    if (view.when) return;
    const year = now.month.slice(0, 4);
    // Quelli raggiunti restano fino a fine anno: fa piacere rivederli
    const goals = alive('goal').filter((x) => !reached(x) || (x.done ?? x.by).slice(0, 4) >= year).sort((a, b) => reached(a) - reached(b) || byOrder(a, b));
    const late = goals.find((x) => !reached(x) && x.by < now.month);
    const adding = form?.kind === 'goal' && form.id === 'new';
    if (form?.kind === 'goal') unfolded.goals = true;
    const isOpen = unfolded.goals;
    els.goalsBox.classList.toggle('is-open', isOpen);
    els.goalsBox.replaceChildren(...[
      h('h4', {}, button({ class: 'pl-dayhead', 'aria-expanded': String(isOpen), dataset: { key: 'goals' }, onclick: () => { unfolded.goals = !isOpen; if (form?.kind === 'goal') closeForm(); else draw(); } },
        h('span', { class: 'pl-dayname' }, t('pallini.goals', { year })), h('span', { class: 'pl-daysum' }), h('span', { class: 'pl-arrow', 'aria-hidden': 'true' }))),
      isOpen && h('div', { class: 'pl-daybody', id: 'pl-goals' }, ...[
        goals.length === 0 && !adding && h('p', { class: 'hint' }, t('pallini.goals.empty')),
        ...goals.flatMap((x) => (x === late && form?.id !== x.id ? [goalRow(x, now), goalAsk(x, now)] : [goalRow(x, now)])),
        adding ? form.el : button({ class: 'pl-add', dataset: { key: 'new-goal' }, onclick: () => openGoalForm(null) }, t('pallini.goal.new')),
      ].filter(Boolean)),
    ].filter(Boolean));
  }

  function dayName(day) {
    const now = clock();
    if (day === now.today) return t('pallini.todayName');
    if (day === now.tomorrow) return t('pallini.tomorrowName');
    return longDay(day);
  }

  function taskRow(task, page, now, asked = false) {
    if (form?.kind === 'task' && form.page === page && form.id === task.id) return form.el;
    const box = h('input', { type: 'checkbox', dataset: { key: `${page}-task-${task.id}` }, onchange: () => {
      task.done = box.checked ? clock().today : null;
      if (task.done && task.month > clock().month) task.month = clock().month; // era per il mese prossimo: è stata fatta in questo
      save(task);
      draw();
    } });
    box.checked = Boolean(task.done);
    const late = task.day && !task.done && task.day < now.today && !asked; // con la domanda sotto, il giorno è già scritto lì
    return h('div', { class: `pl-task${task.done ? ' is-done' : ''}` },
      h('label', {}, box, h('span', { class: 'pl-check' }, tick()),
        h('span', { class: 'pl-text' }, task.text, late && h('small', {}, t('pallini.task.from', { day: task.day === now.yesterday ? t('pallini.yesterday') : shortDay(task.day) })))),
      starred(task) && h('span', { class: 'pl-star', role: 'img', 'aria-label': t('pallini.star') }, '★'),
      button({ class: 'pl-pencil', 'aria-label': t('pallini.edit', { name: task.text }), dataset: { key: `${page}-edit-${task.id}` }, onclick: () => openTaskForm({ task, page }) }, '✎'));
  }

  /* ---------- Prepara il mese ----------
     Negli ultimi 3 giorni si prepara il mese dopo; nei primi 7 quello appena
     iniziato, se c'è qualcosa dai mesi prima. Una riga chiusa: chi non la
     vuole la ignora, le abitudini ripartono comunque da sole. */
  function monthToPrepare(now) {
    const date = Number(now.today.slice(8));
    const next = addDays(`${now.month}-${two(now.days)}`, 1).slice(0, 7);
    let month = null;
    if (date > now.days - 3) month = next;
    else if (date <= 7) month = now.month;
    if (!month || alive('month').some((x) => x.month === month)) return null;
    const before = habitsOf(month).some((x) => x.from < month) || tasksOf(month).some((x) => !x.done && x.month < month);
    return before ? month : null;
  }

  function openPrep(month) {
    shownMonth = null;
    const free = () => { const used = rows.map((x) => x.color); return Object.keys(COLORS).find((c) => !used.includes(c)) ?? 'coral'; };
    const rows = habitsOf(month).map((habit) => ({ habit, name: habit.name, color: habit.color, goal: goalOf(habit, month) }));
    const left = tasksOf(month).filter((x) => !x.done).map((task) => ({ task, text: task.text, keep: true, star: Boolean(task.star) }));

    // Si cambia tutto qui dentro; si salva solo con "Inizia"
    const habitList = h('div');
    const starNote = h('p', { class: 'hint', role: 'status' }, t('pallini.prep.star'));
    const taskList = h('div');
    function habitLine(row) {
      const out = h('output', {});
      const show = () => { out.textContent = row.goal || t('pallini.form.goalFree'); };
      const step = (n, label, sign) => small(sign, () => { row.goal = clamp(row.goal + n, 0, MAX_GOAL); show(); }, { 'aria-label': `${row.name}: ${t(label)}` });
      show();
      const dot = h('span', { class: 'pl-swatch' });
      dot.style.background = `var(${COLORS[row.color] ?? COLORS.coral})`;
      return h('div', { class: 'pl-prepline' }, dot, h('span', { class: 'pl-prepname' }, row.name), step(-1, 'pallini.form.less', '−'), out, step(1, 'pallini.form.more', '+'));
    }
    function taskLine(row) {
      const name = h('span', { class: 'pl-prepname' }, row.text);
      const keep = button({ onclick: () => set(true) }, t('pallini.prep.keep'));
      const drop = button({ onclick: () => set(false) }, t('pallini.prep.drop'));
      const star = button({ class: 'pl-star pl-starbtn', 'aria-label': `${row.text}: ${t('pallini.star')}`, onclick: () => {
        if (row.star || left.filter((x) => x.keep && x.star).length < MAX_STARS) row.star = !row.star;
        else { starNote.textContent = t('pallini.star.full', { n: MAX_STARS }); return; }
        starNote.textContent = t('pallini.prep.star');
        showStar();
      } }, '★');
      const showStar = () => star.setAttribute('aria-pressed', String(row.star));
      const set = (v) => {
        row.keep = v;
        star.hidden = !v;
        if (!v) { row.star = false; }
        showStar();
        keep.setAttribute('aria-pressed', String(v));
        drop.setAttribute('aria-pressed', String(!v));
        name.classList.toggle('is-dropped', !v);
      };
      set(row.keep);
      return h('div', { class: 'pl-prepline' }, name, star, h('span', { class: 'pl-pair', role: 'group', 'aria-label': row.text }, keep, drop));
    }
    /** Campo + "Aggiungi": Invio aggiunge, non chiude */
    function adder(label, max, add) {
      const input = h('input', { type: 'text', maxlength: max, autocomplete: 'off', placeholder: label, 'aria-label': label });
      const go = () => { const text = input.value.trim(); if (text) add(text); input.value = ''; input.focus(); };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      return { input, commit: () => { if (input.value.trim()) go(); }, el: h('div', { class: 'pl-adder' }, input, small(t('pallini.prep.add'), go)) };
    }
    const newHabit = adder(t('pallini.prep.newHabit'), 40, (name) => { const row = { name, color: free(), goal: 12 }; rows.push(row); habitList.append(habitLine(row)); });
    const newTask = adder(t('pallini.prep.newTask'), 120, (text) => { const row = { text, keep: true, star: false }; left.push(row); taskList.append(taskLine(row)); });
    habitList.append(...rows.map(habitLine));
    taskList.append(...left.map(taskLine));

    const start = h('button', { class: 'btn btn-primary', type: 'submit' }, t('pallini.prep.start', { month: monthName(month) }));
    const el = h('form', {
      class: 'pl-prepbody', novalidate: true,
      onkeydown: (e) => { if (e.key === 'Escape') closeForm(); },
      onsubmit: (e) => {
        e.preventDefault();
        newHabit.commit(); // scritto ma non ancora aggiunto: non si perde
        newTask.commit();
        rows.forEach((row) => {
          if (!row.habit) save(newItem(TOOL, 'habit', { name: row.name, color: row.color, order: nextOrder('habit'), from: month, goals: { [month]: row.goal } }));
          else if (goalOf(row.habit, month) !== row.goal) { row.habit.goals = { ...row.habit.goals, [month]: row.goal }; save(row.habit); }
        });
        left.forEach((row) => {
          if (row.task && !row.keep) remove(row.task);
          else if (!row.task && row.keep) save(newItem(TOOL, 'task', { text: row.text, month, day: null, order: nextOrder('task'), done: null, star: row.star }));
          else if (row.task && Boolean(row.task.star) !== row.star) { row.task.star = row.star; save(row.task); }
        });
        save(newItem(TOOL, 'month', { month }));
        say('prep', t('pallini.prep.ready', { month: capital(monthName(month)) }));
        closeForm();
      },
    },
    h('p', { class: 'hint' }, t('pallini.prep.text')),
    h('h5', { class: 'pl-label' }, t('pallini.prep.left')), starNote, taskList, newTask.el,
    h('h5', { class: 'pl-label' }, t('pallini.prep.habits')), habitList, newHabit.el,
    start);
    open = null;
    note = null;
    form = { kind: 'prep', page: 'month', id: month, el };
    draw();
  }

  function drawPrep(now) {
    const opened = form?.kind === 'prep';
    const month = opened ? form.id : monthToPrepare(now);
    const done = note?.id === 'prep';
    els.prep.hidden = !month && !done;
    if (els.prep.hidden) return;
    els.prep.classList.toggle('is-open', opened);
    els.prep.replaceChildren(...(done
      ? [h('p', { class: 'pl-prepdone', role: 'status' }, note.text)]
      : [h('h4', {}, button({ class: 'pl-dayhead', 'aria-expanded': String(opened), dataset: { key: 'prep' }, onclick: () => { if (opened) closeForm(); else openPrep(month); } },
        h('span', {}, t('pallini.prep.title', { month: monthName(month) })), h('span', { class: 'pl-arrow', 'aria-hidden': 'true' }))),
      ...(opened ? [form.el] : [])]));
  }

  /* ---------- La settimana ---------- */
  function weekView(now) {
    const monday = addDays(mondayOf(now.today), weekShift * 7);
    const sunday = addDays(monday, 6);
    const range = monday.slice(0, 7) === sunday.slice(0, 7)
      ? `${toDate(monday).getDate()} – ${toDate(sunday).toLocaleDateString(locale, { day: 'numeric', month: 'long' })}`
      : `${shortDay(monday)} – ${shortDay(sunday)}`;
    const turn = (n, key, label, sign) => button({ class: 'btn pl-turn', 'aria-label': label, dataset: { key }, onclick: () => { weekShift += n; draw(); } }, sign);

    // I giorni sono chiusi: si vede solo quanto c'è, e si apre quello che serve
    const writing = form?.kind === 'task' && form.page === 'week' ? form : null;
    const days = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(monday, i);
      const isToday = day === now.today;
      const tasks = tasksOn(day, now.today);
      const todo = tasks.filter((x) => !x.done).length;
      const dots = alive('habit').sort(byOrder).flatMap((x) => alive('dot').filter((d) => d.habit === x.id && d.day === day).map(() => x));
      const adding = writing?.id === 'new' && writing.day === day;
      // Dove si sta scrivendo resta aperto: non si perde niente
      const isOpen = (openDay ?? now.today) === day || adding || tasks.some((x) => x.id === writing?.id);

      return h('section', { class: `pl-box pl-day${isToday ? ' is-today' : ''}${isOpen ? ' is-open' : ''}` },
        h('h4', {}, button({
          class: 'pl-dayhead', 'aria-expanded': String(isOpen), dataset: { key: `day-${day}` },
          onclick: () => { openDay = isOpen ? '' : day; draw(); },
        },
        h('span', { class: 'pl-dayname' }, capital(weekday(day))),
        isToday && h('span', { class: 'pl-now' }, t('pallini.todayName')),
        h('span', { class: 'pl-daysum' },
          tasks.length > 0 && !isOpen && h('span', { class: 'pl-count' }, todo ? t('pallini.day.todo', { n: todo }) : t('pallini.day.allDone')),
          dots.length > 0 && h('span', { class: 'pl-dots', role: 'img', 'aria-label': [...new Set(dots.map((x) => x.name))].join(', ') },
            ...dots.map((x) => { const dot = h('span'); dot.style.background = `var(${COLORS[x.color] ?? COLORS.coral})`; return dot; }))),
        h('span', { class: 'pl-arrow', 'aria-hidden': 'true' }))),
        isOpen && h('div', { class: 'pl-daybody' },
          ...tasks.map((x) => taskRow(x, 'week', now)),
          tasks.length === 0 && !adding && h('p', { class: 'hint' }, t('pallini.day.empty')),
          adding ? form.el : day >= now.today && button({ class: 'pl-add', 'aria-label': t('pallini.task.newOn', { day: longDay(day) }), dataset: { key: `plus-${day}` }, onclick: () => openTaskForm({ page: 'week', day }) }, t('pallini.task.new'))));
    });

    return [
      h('div', { class: 'pl-head pl-weekhead' },
        turn(-1, 'week-prev', t('pallini.week.prev'), '‹'),
        h('div', {}, h('h3', {}, range),
          weekShift !== 0 && button({ class: 'pl-link', onclick: () => { weekShift = 0; draw(); } }, t('pallini.week.back'))),
        turn(1, 'week-next', t('pallini.week.next'), '›')),
      ...days,
    ];
  }

  /* ---------- Pagella ----------
     Ricorda quello che è stato fatto, mai quello che manca: niente quadretti
     vuoti, niente "in meno". Il confronto col mese prima c'è solo se è una
     buona notizia; a mese non finito si guardano gli stessi giorni. */
  const dotsIn = (month, upTo = '31') => alive('dot').filter((x) => x.day.startsWith(month) && x.day.slice(8) <= upTo);
  const countOf = (list, habit) => list.filter((x) => x.habit === habit.id).length;

  function reportOf(month, now) {
    const running = month === now.month;
    const prev = prevMonth(month);
    const dots = dotsIn(month);
    const before = dotsIn(prev, running ? now.today.slice(8) : '31');
    const rows = alive('habit').sort(byOrder)
      .map((habit) => ({ habit, n: countOf(dots, habit), before: countOf(before, habit) }))
      .filter((x) => x.n > 0).sort((a, b) => b.n - a.n);

    // Da ricordare: il giorno più pieno, i record personali, i numeri raggiunti
    const perDay = new Map();
    dots.forEach((x) => perDay.set(x.day, (perDay.get(x.day) ?? 0) + 1));
    const [bestDay, most] = [...perDay].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? [];
    const best = (habit) => { // il mese migliore prima di questo
      const months = {};
      alive('dot').forEach((x) => { if (x.habit === habit.id && x.day.slice(0, 7) < month) { const m = x.day.slice(0, 7); months[m] = (months[m] ?? 0) + 1; } });
      return Math.max(0, ...Object.values(months));
    };
    const memories = [];
    if (most > 1) memories.push(t('pallini.report.bestDay', { day: longDay(bestDay), n: most }));
    rows.forEach(({ habit, n }) => {
      const old = best(habit);
      const goal = goalOf(habit, month);
      if (old && n > old) memories.push(t('pallini.report.record', { name: habit.name, n }));
      else if (goal && n >= goal) memories.push(t('pallini.report.goal', { name: habit.name, goal }));
    });
    return {
      month, prev, running, rows, total: dots.length, more: before.length ? dots.length - before.length : 0,
      memories: memories.slice(0, 4), // poche: devono restare in testa
      closed: alive('task').filter((x) => x.done?.startsWith(month)).sort((a, b) => a.done.localeCompare(b.done) || byOrder(a, b)),
    };
  }

  /** La pianta di un mese: un frutto per pallino, nell'ordine in cui sono stati segnati */
  function showPlant(scene, month) {
    const css = getComputedStyle(ws);
    const colors = Object.fromEntries(alive('habit').map((x) => [x.id, css.getPropertyValue(COLORS[x.color] ?? COLORS.coral).trim()]));
    const dots = dotsIn(month).filter((x) => colors[x.habit]).sort((a, b) => a.created - b.created);
    // Il mese in corso cresce fino a oggi; quelli finiti sono già grandi
    const now = clock();
    const [year, number] = month.split('-').map(Number);
    const days = new Date(year, number, 0).getDate();
    scene.set(month, dots.map((x) => ({ color: colors[x.habit], day: Number(x.day.slice(8)) })), month === now.month ? Number(now.today.slice(8)) : days, days, {
      all: habitsOf(now.month).every((habit) => dots.some((x) => x.habit === habit.id && x.day === now.today)),
      party: cheer?.done,
    });
    scene.el.setAttribute('aria-label', t('pallini.plant', { dots: t('pallini.total', { n: dots.length }) }));
  }

  /** Le frasi in cima, uguali nella pagina e nell'immagine. Quella gentile cambia ogni giorno, a mese finito resta la sua */
  function reportText(rep, now) {
    const name = monthName(rep.prev);
    const lines = [];
    if (rep.more > 0) lines.push(t('pallini.report.more', { n: rep.more, when: rep.running ? t('pallini.report.atThisPoint', { month: name }) : name }));
    if (rep.total) lines.push(t(`pallini.say.${rep.running ? 'running' : 'finished'}.${Number(rep.running ? now.today.slice(8) : rep.month.slice(5)) % 3}`));
    else lines.push(t(rep.running ? 'pallini.say.start' : 'pallini.say.rest'));
    return {
      title: `${t('pallini.report.title', { month: monthName(rep.month) })}${rep.running ? ` · ${t('pallini.report.soFar')}` : ''}`,
      total: t('pallini.total', { n: rep.total }),
      lines,
    };
  }

  async function saveReport(rep, text) {
    try {
      const css = getComputedStyle(ws);
      const color = (name) => css.getPropertyValue(name).trim();
      const blob = await reportImage({
        ...text,
        rows: rep.rows.map((x) => ({ name: x.habit.name, info: t('pallini.countFree', { n: x.n }), count: x.n, color: color(COLORS[x.habit.color] ?? COLORS.coral) })),
        footer: 'PixelTools · Pallini',
        colors: { page: color('--paper-2'), paper: color('--paper'), ink: color('--ink'), line: color('--line'), muted: color('--muted'), accent: color('--accent') },
      });
      downloadBlob(blob, t('pallini.report.file', { month: rep.month }));
    } catch (err) {
      console.error(err);
      setStatus(status, t('pallini.report.error'), 'error');
    }
  }

  /** "Due chiacchiere": una domanda sola e facoltativa, sul mese appena finito, per
      l'abitudine che si è vista meno. Serve a riflettere, alleggerirla o toglierla. */
  function coach(rep, now) {
    if (nextMonth(rep.month) !== now.month) return null;
    const dots = dotsIn(rep.month);
    const before = dotsIn(rep.prev);
    const given = alive('answer').find((x) => x.month === rep.month && alive('habit').some((y) => y.id === x.habit));
    const rows = habitsOf(rep.month).map((habit) => ({ habit, n: countOf(dots, habit), before: countOf(before, habit) }));
    const row = given ? { habit: alive('habit').find((x) => x.id === given.habit), n: countOf(dots, { id: given.habit }) }
      : rows.filter((x) => (x.n === 0 || x.before - x.n >= 2) && !(x.habit.until <= now.month)).sort((a, b) => (b.before - b.n) - (a.before - a.n))[0];
    if (!row) return null;

    const { habit } = row;
    const pick = (answer) => {
      note = null;
      if (given?.answer === answer) remove(given);
      else if (given) { given.answer = answer; save(given); }
      else save(newItem(TOOL, 'answer', { month: rep.month, habit: habit.id, answer }));
      draw();
    };
    const month = monthName(now.month);
    const tip = (text, ...children) => h('div', { class: 'pl-tip', role: 'status' }, h('p', {}, text), ...children);
    const act = (label, fn) => small(label, fn, { dataset: { key: 'coach-do' } });
    const tips = {
      time() {
        const old = goalOf(habit, rep.month);
        const goal = goalOf(habit, now.month);
        if (goal && goal < old) return tip(t('pallini.coach.time.done', { month, n: goal }));
        const less = Math.max(2, Math.min(goal - 1, row.n)); // vicino a quello che è riuscito davvero
        return tip(t('pallini.coach.time.tip'), less < goal && act(t('pallini.coach.time.do', { month, n: less }), () => {
          habit.goals = { ...habit.goals, [now.month]: less };
          save(habit);
          draw();
        }));
      },
      tired: () => tip(t('pallini.coach.tired.tip'), act(t('pallini.coach.tired.do'), () => {
        const day = clock().tomorrow;
        weekShift = mondayOf(day) === mondayOf(clock().today) ? 0 : 1;
        openDay = day;
        openTaskForm({ page: 'week', day, text: habit.name });
        if (phone.matches) go(1);
        form.el.querySelector('input').focus({ preventScroll: true });
      })),
      forgot: () => tip(t('pallini.coach.forgot.tip')),
      notnow: () => (habit.until <= now.month
        ? tip(t('pallini.coach.notnow.done', { month }))
        : tip(t('pallini.coach.notnow.tip'), act(t('pallini.coach.notnow.do', { month }), () => { habit.until = now.month; save(habit); draw(); }))),
      fine: () => tip(t('pallini.coach.fine.tip')),
    };
    return h('section', { class: 'pl-box pl-coach' },
      h('h4', { class: 'pl-label' }, t('pallini.coach.title')),
      h('p', {}, t('pallini.coach.ask', { name: habit.name, month: monthName(rep.month) })),
      h('div', { class: 'pl-chips' }, ...ANSWERS.map((x) => small(t(`pallini.coach.${x}`), () => pick(x), { 'aria-pressed': String(given?.answer === x), dataset: { key: `coach-${x}` } }))),
      given && tips[given.answer]());
  }

  function reportView(now) {
    const first = [now.month, ...alive('dot').map((x) => x.day.slice(0, 7)), ...alive('task').filter((x) => x.done).map((x) => x.done.slice(0, 7))].sort()[0];
    const month = reportMonth ?? now.month; // dal primo del mese si vede quello nuovo; i passati con la freccia
    const rep = reportOf(month, now);
    const text = reportText(rep, now);
    showPlant(stage, month);
    const turn = (to, key, label, sign, off) => button({ class: 'btn pl-turn', 'aria-label': label, disabled: off, dataset: { key }, onclick: () => { reportMonth = to === now.month ? null : to; closedOpen = false; draw(); } }, sign);
    const year = month.slice(0, 4) === now.month.slice(0, 4) ? '' : ` ${month.slice(0, 4)}`;
    const prep = monthToPrepare(now);
    const closed = rep.closed.length > 0 && h('details', { class: 'pl-closed', open: closedOpen, ontoggle: (e) => { closedOpen = e.target.open; } },
      h('summary', { dataset: { key: 'report-closed' } }, t('pallini.report.closed', { n: rep.closed.length })),
      h('ul', {}, ...rep.closed.map((x) => h('li', {}, x.text))));

    return [
      h('div', { class: 'pl-head pl-weekhead' },
        turn(prevMonth(month), 'report-prev', t('pallini.report.prev'), '‹', month <= first),
        h('div', {}, h('h3', {}, capital(monthName(month)) + year)),
        turn(nextMonth(month), 'report-next', t('pallini.report.next'), '›', month >= now.month)),
      h('section', { class: 'pl-box pl-sum' }, stage.el,
        h('div', { class: 'pl-sumtext' },
          h('h4', { class: 'pl-label' }, text.title),
          h('p', { class: 'pl-sumtotal' }, text.total),
          ...text.lines.map((x) => h('p', {}, x)))),
      rep.rows.length > 0 && h('section', { class: 'pl-box' },
        h('h4', { class: 'pl-label' }, t('pallini.report.habits')),
        ...rep.rows.map((row) => {
          const el = h('div', { class: 'pl-rep' },
            h('div', { class: 'pl-line' }, h('span', { class: 'pl-repname' }, row.habit.name), h('span', { class: 'pl-info' }, t('pallini.countFree', { n: row.n }))),
            h('div', { class: 'pl-repdots', 'aria-hidden': 'true' }, ...Array.from({ length: row.n }, () => h('span'))));
          el.style.setProperty('--dot', `var(${COLORS[row.habit.color] ?? COLORS.coral})`);
          return el;
        })),
      (rep.memories.length > 0 || closed) && h('section', { class: 'pl-box' },
        h('h4', { class: 'pl-label' }, t('pallini.report.remember')),
        rep.memories.length > 0 && h('ul', { class: 'pl-memories' }, ...rep.memories.map((x) => h('li', {}, x))),
        closed),
      coach(rep, now),
      (rep.total > 0 || prep === nextMonth(month)) && h('div', { class: 'pl-actions' },
        rep.total > 0 && button({ class: 'btn', dataset: { key: 'report-save' }, onclick: () => saveReport(rep, text) }, t('pallini.report.save')),
        prep === nextMonth(month) && button({ class: 'btn btn-primary', onclick: () => { if (form?.kind !== 'prep') openPrep(prep); if (phone.matches) go(0); else els.prep.scrollIntoView({ block: 'center' }); } }, `${t('pallini.prep.title', { month: monthName(prep) })} →`)),
    ].filter(Boolean);
  }

  /* ---------- Disegno ---------- */
  function focusKey(key) { [...ws.querySelectorAll('[data-key]')].find((el) => el.dataset.key === key)?.focus({ preventScroll: true }); }

  /** In cima al Mese: ‹ gennaio ›, come nella Settimana. Indietro fin dove c'è qualcosa, avanti un anno */
  function monthHead(view, now) {
    const first = [now.month, ...alive('habit').map((x) => x.from), ...alive('dot').map((x) => x.day.slice(0, 7)), ...alive('task').filter((x) => x.done).map((x) => x.done.slice(0, 7))].sort()[0];
    const to = (month) => () => { shownMonth = month === now.month ? null : month; unfolded.habits = false; unfolded.tasks = false; open = null; note = null; cheer = null; closeForm(); };
    const turn = (month, key, label, sign, off) => button({ class: 'btn pl-turn', 'aria-label': label, disabled: off, dataset: { key }, onclick: to(month) }, sign);
    const year = view.month.slice(0, 4) === now.month.slice(0, 4) ? '' : ` ${view.month.slice(0, 4)}`;
    const total = alive('dot').filter((x) => x.day.startsWith(view.month)).length;
    return [
      turn(prevMonth(view.month), 'month-prev', t('pallini.report.prev'), '‹', view.month <= first),
      h('div', {}, h('h3', {}, capital(monthName(view.month)) + year),
        view.when ? button({ class: 'pl-link', onclick: to(now.month) }, t('pallini.week.back')) : h('p', {}, t('pallini.total', { n: total }))),
      turn(nextMonth(view.month), 'month-next', t('pallini.report.next'), '›', view.month >= monthsAfter(now.month, AHEAD)),
    ];
  }

  function drawMonth(now) {
    if (shownMonth && (shownMonth === now.month || shownMonth > monthsAfter(now.month, AHEAD))) shownMonth = null; // il tempo è passato
    const month = shownMonth ?? now.month;
    const [year, number] = month.split('-').map(Number);
    // when: 'past' = si riguarda e si aggiunge un pallino dimenticato · 'next' = ci si organizza
    const view = { ...now, month, days: new Date(year, number, 0).getDate(), when: month < now.month ? 'past' : month > now.month ? 'next' : undefined };
    els.head.replaceChildren(...monthHead(view, now));
    showPlant(strip, now.month); // la stanza resta sempre quella di adesso, anche guardando un altro mese

    const todays = view.when ? [] : tasksOn(now.today, now.today);
    els.todayBox.hidden = todays.length === 0; // compare solo quando serve
    els.todayTitle.textContent = `${t('pallini.todayName')} · ${weekday(now.today)}`;
    // La domanda solo sulla prima cosa rimasta indietro: una alla volta, niente interrogatori
    const late = todays.find((x) => !x.done && x.day < now.today);
    const asking = late && form?.id !== late.id;
    els.today.replaceChildren(...todays.flatMap((x) => (x === late && asking ? [taskRow(x, 'month', now, true), lateAsk(x, now)] : [taskRow(x, 'month', now)])));
    drawPrep(now);
    if (view.when) els.prep.hidden = true;

    // Abitudini: le prime in vista, le altre in una tendina (aperta se lì si sta facendo qualcosa)
    const habits = habitsOf(month);
    const rest = habits.slice(FIRST_HABITS);
    if (rest.some((x) => x.id === form?.id || x.id === open?.habit || x.id === note?.id)) unfolded.habits = true;
    els.habitsBox.hidden = view.when === 'past' && habits.length === 0;
    els.habits.replaceChildren(...[
      view.when === 'past' && h('p', { class: 'hint' }, t('pallini.past.hint')),
      ...habits.slice(0, FIRST_HABITS).map((x) => habitRow(x, view)),
      habits.length === 0 && form?.kind !== 'habit' && h('p', { class: 'hint' }, t('pallini.habits.empty')),
      rest.length > 0 && fold('habits', t('pallini.more.habits', { n: rest.length }), rest.map((x) => x.name).join(' · '), rest.map((x) => habitRow(x, view))),
      form?.kind === 'habit' && form.id === 'new' ? form.el : view.when !== 'past' && button({ class: 'pl-add', dataset: { key: 'new-habit' }, onclick: () => openHabitForm(null) }, t('pallini.habit.new')),
    ].filter(Boolean));

    drawGoals(now, view);

    // Da fare: in vista solo le cose importanti, il resto in una tendina
    const name = monthName(month);
    if (view.when === 'past') {
      const closed = alive('task').filter((x) => x.done?.startsWith(month)).sort((a, b) => a.done.localeCompare(b.done) || byOrder(a, b));
      els.tasksBox.hidden = closed.length === 0;
      els.tasksTitle.textContent = t('pallini.past.tasks', { month: name });
      els.tasks.replaceChildren(fold('tasks', t('pallini.past.closed', { n: closed.length }), '', [h('ul', { class: 'pl-memories pl-ticks' }, ...closed.map((x) => h('li', {}, x.text)))]));
      return;
    }
    const tasks = view.when ? alive('task').filter((x) => !x.day && !x.done && x.month === month).sort(byOrder) : tasksOf(month);
    const first = tasks.filter(starred).slice(0, MAX_STARS); // dal mese prima ne possono arrivare altre
    const others = tasks.filter((x) => !first.includes(x)).sort((a, b) => Boolean(a.done) - Boolean(b.done)); // le fatte in fondo
    if (form?.kind === 'task' && form.page === 'month' && others.some((x) => x.id === form.id)) unfolded.tasks = true;
    const todo = others.filter((x) => !x.done).length;
    els.tasksBox.hidden = false;
    els.tasksTitle.textContent = tasks.some((x) => x.done)
      ? t('pallini.tasksCount', { month: name, done: tasks.filter((x) => x.done).length, total: tasks.length })
      : t('pallini.tasks', { month: name });
    const adding = form?.kind === 'task' && form.page === 'month' && form.id === 'new';
    els.tasks.replaceChildren(...[
      ...first.map((x) => taskRow(x, 'month', now)),
      tasks.length === 0 && !adding && h('p', { class: 'hint' }, t('pallini.tasks.empty')),
      others.length > 0 && fold('tasks', t(first.length ? 'pallini.more.tasks' : 'pallini.more.all'), todo ? t('pallini.day.todo', { n: todo }) : t('pallini.day.allDone'), others.map((x) => taskRow(x, 'month', now))),
      note?.id === 'tasks' && h('p', { class: 'pl-moved', role: 'status' }, note.text),
      adding ? form.el : button({ class: 'pl-add', dataset: { key: 'new-task' }, onclick: () => openTaskForm({ page: 'month' }) }, t('pallini.task.new')),
    ].filter(Boolean));
  }

  function draw() {
    if (!ready) return;
    const now = clock();
    const active = document.activeElement;
    const key = ws.contains(active) ? active.dataset.key : null;
    const typing = form?.el.contains(active) ? active : null;

    drawMonth(now);
    els.week.replaceChildren(...weekView(now));
    els.report.replaceChildren(...reportView(now));

    // Ridisegnando, il cursore (o la tastiera del telefono) resta dov'era
    if (typing?.isConnected) typing.focus({ preventScroll: true });
    else if (key) focusKey(key);
  }

  /* ---------- Le pagine: bottoni in alto + scorrimento col dito ----------
     Lo scorrimento è quello del browser (scroll-snap in style.css). Qui si tengono
     d'accordo bottoni e pagina, e l'altezza segue la pagina che si vede. */
  const pager = $('.pl-pager', ws);
  const tabs = [...ws.querySelectorAll('.pl-tabs button')];
  const views = [...ws.querySelectorAll('.pl-view')];
  const phone = matchMedia('(max-width: 899px)'); // come in style.css
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0;
  let settle = 0;

  const fit = () => { pager.style.height = phone.matches ? `${views[current].offsetHeight}px` : ''; };
  function select(i) {
    current = i;
    tabs.forEach((tab, n) => { tab.setAttribute('aria-selected', String(n === i)); tab.tabIndex = n === i ? 0 : -1; });
    views.forEach((v, n) => { v.inert = phone.matches && n !== i; }); // la pagina fuori schermo non prende la tastiera
    fit();
  }
  function go(i, smooth = true) {
    select(i);
    pager.scrollTo({ left: views[i].offsetLeft - views[0].offsetLeft, behavior: smooth && !calm.matches ? 'smooth' : 'instant' });
    if (tabs[0].getBoundingClientRect().top < 0) tabs[0].parentElement.scrollIntoView({ block: 'start' }); // la pagina nuova parte dall'inizio
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => go(i));
    tab.addEventListener('keydown', (e) => {
      const to = { ArrowRight: Math.min(i + 1, tabs.length - 1), ArrowLeft: Math.max(i - 1, 0), Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      go(to);
      tabs[to].focus();
    });
  });
  pager.addEventListener('scroll', () => {
    if (!phone.matches) return;
    clearTimeout(settle);
    const at = pager.scrollLeft / (views[1].offsetLeft - views[0].offsetLeft);
    const near = clamp(Math.round(at), 0, views.length - 1);
    if (Math.abs(at - near) < 0.005) { select(near); return; } // arrivata: subito l'altezza giusta
    pager.style.height = `${Math.max(...views.map((v) => v.offsetHeight))}px`; // mentre si scorre se ne vedono due
    settle = setTimeout(() => select(near), 120);
  }, { passive: true });
  phone.addEventListener('change', () => go(current, false));
  const sizes = new ResizeObserver(() => { fit(); });
  views.forEach((v) => sizes.observe(v));
  select(0);

  /* ---------- Avvio ---------- */
  const refresh = () => { if (form) stale = true; else load(); };
  onOtherTab(TOOL, refresh);
  // Tornando sulla pagina il giorno può essere cambiato
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !ws.hidden && !form) draw(); });
  $('.pl-backup', ws).append(backupBox({
    tool: TOOL,
    isValid,
    describe: (list) => [['habit', 'pallini.n.habit'], ['dot', 'pallini.total'], ['task', 'pallini.n.task'], ['goal', 'pallini.n.goal']]
      .map(([type, key]) => t(key, { n: list.filter((x) => x.type === type).length })).join(' · '),
    onImport: () => { form = null; load(); },
  }));
  toolHooks[TOOL] = () => { if (!form) { shownMonth = null; draw(); } }; // riaprendo si torna sul mese di adesso
  load();
}
