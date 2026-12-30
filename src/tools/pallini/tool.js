/* =============================================================
   PixelTools — src/tools/pallini/tool.js
   TOOL — PALLINI: il quaderno del mese (abitudini e cose da fare)
   I dati stanno nel browser, li salva src/core/dati.js. Tre tipi:
     habit  { name, color, order, from, until?, goals }
            from / until = primo mese in cui c'è / mese da cui non c'è più
            goals = { '2026-12': 12 }: il numero scelto vale da quel mese in
            poi, così i mesi passati non cambiano · 0 = senza numero
     dot    { habit, day, time }   un pallino: '2026-12-30', '19:05'
            (time manca se segnato dopo, con "Era ieri")
     task   { text, order, month, done }   done = giorno in cui è stata fatta
   Giorni e mesi sono testo, nell'ora del telefono: cambiando fuso orario
   un pallino non si sposta di giorno.
   ============================================================= */
import './style.css';
import view from './view.html?raw';
import { $, h, clamp } from '../../core/dom.js';
import { setStatus } from '../../core/ui.js';
import { loadAll, newItem, saveItem, removeItem, onOtherTab } from '../../core/dati.js';
import { t, addTexts, lang } from '../../core/lingua.js';
import en from './testi/en.js';
import it from './testi/it.js';

addTexts({ en, it });

export { view };

const TOOL = 'pallini';
const MAX_GOAL = 31;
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
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Adesso: si ricalcola a ogni disegno, la pagina può restare aperta dopo mezzanotte */
function clock() {
  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const today = dayOf(now);
  return { today, yesterday: dayOf(yesterday), time: timeOf(now), month: today.slice(0, 7), days: new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() };
}

function tick() {
  const span = h('span', { class: 'pl-tick', 'aria-hidden': 'true' });
  span.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-12"/></svg>'; // statico, nostro
  return span;
}

export async function init(ws, toolHooks) {
  const status = $('.status', ws);
  const els = { month: $('#pl-month', ws), total: $('#pl-total', ws), habits: $('#pl-habits', ws), tasksTitle: $('#pl-tasks-title', ws), tasks: $('#pl-tasks', ws) };

  let items = [];
  let ready = false;
  let form = null;      // scheda aperta: { kind: 'habit' | 'task', id, el } (il suo elemento resta lo stesso tra un disegno e l'altro)
  let open = null;      // riga aperta sotto un'abitudine: { habit, dot? } (dot = pallino toccato)
  let note = null;      // avviso breve al posto dei numeri: { id, text, action, fn }
  let noteTimer = 0;
  let stale = false;    // un'altra scheda del browser ha salvato mentre qui si scriveva

  /* ---------- Leggere ---------- */
  const byOrder = (a, b) => a.order - b.order || a.created - b.created;
  const alive = (type) => items.filter((x) => x.type === type && !x.deleted);
  const habitsOf = (month) => alive('habit').filter((x) => x.from <= month && !(x.until <= month)).sort(byOrder);
  const dotsOf = (habit, month) => alive('dot')
    .filter((x) => x.habit === habit.id && x.day.startsWith(month))
    .sort((a, b) => a.day.localeCompare(b.day) || a.created - b.created);
  /** Fatte questo mese + tutte quelle ancora aperte, anche dei mesi prima */
  const tasksOf = (month) => alive('task').filter((x) => !x.done || x.done.startsWith(month)).sort(byOrder);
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

  function addDot(habit, now) {
    const dot = newItem(TOOL, 'dot', { habit: habit.id, day: now.today, time: now.time });
    save(dot);
    open = null;
    say(habit.id, t('pallini.marked'), t('pallini.change'), () => { note = null; open = { habit: habit.id }; draw(); });
    draw();
  }

  /** Senza numero i quadretti sono i giorni del mese: se ne può segnare uno passato */
  function addPastDot(habit, day) {
    const dot = newItem(TOOL, 'dot', { habit: habit.id, day });
    save(dot);
    open = null;
    say(habit.id, t('pallini.markedFor', { day: shortDay(day) }));
    draw();
  }

  function removeDot(habit, dot) {
    remove(dot);
    open = null;
    note = null;
    draw();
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
      const at = clock();
      if (!dotsOf(habit, at.month).some((x) => x.day === at.today)) { addDot(habit, at); return; }
      open = isOpen && !open.dot ? null : { habit: habit.id };
      note = null;
      draw();
    };
    const main = button({
      class: `pl-dot${todays.length ? ' is-done' : ''}`,
      'aria-label': t(todays.length ? 'pallini.dot.done' : 'pallini.dot.add', { name: habit.name }),
      'aria-expanded': todays.length ? String(isOpen && !open.dot) : null,
      dataset: { key: `dot-${habit.id}` },
      onclick: markToday,
    }, todays.length ? tick() : '+');

    let when = t('pallini.never');
    if (todays.length > 1) when = t('pallini.todayMany', { n: todays.length });
    else if (todays.length) when = todays[0].time ? t('pallini.today', { time: todays[0].time }) : '✓';
    else {
      const last = alive('dot').filter((x) => x.habit === habit.id && x.day < now.today).map((x) => x.day).sort().at(-1);
      if (last) when = t('pallini.last', { day: last === now.yesterday ? t('pallini.yesterday') : shortDay(last) });
    }
    const count = goal ? t('pallini.count', { n: dots.length, goal }) : t('pallini.countFree', { n: dots.length });
    const info = note?.id === habit.id
      ? h('span', { class: 'pl-info', role: 'status' }, h('b', {}, note.text), note.fn ? link(note.action, note.fn, `note-${habit.id}`) : null)
      : h('span', { class: 'pl-info' }, `${count} · ${when}`);

    const cell = (dot) => (dot
      ? button({
        class: `pl-cell on${isOpen && open.dot === dot ? ' is-open' : ''}`,
        'aria-label': t('pallini.doneOn', { day: longDay(dot.day) }),
        dataset: { key: `cell-${dot.id}` },
        onclick: () => { open = isOpen && open.dot === dot ? null : { habit: habit.id, dot }; note = null; draw(); },
      })
      : null);
    // Quadretto vuoto: per la tastiera e i lettori di schermo c'è già il bottone grande
    const emptyCell = () => button({ class: 'pl-cell', tabindex: '-1', 'aria-hidden': 'true', onclick: markToday });
    const dayCell = (n) => {
      const day = `${now.month}-${two(n)}`;
      const dot = dots.find((x) => x.day === day);
      if (dot) return cell(dot);
      if (day === now.today) return emptyCell();
      if (day > now.today) return h('span', { class: 'pl-cell' }); // il futuro non si segna
      return button({ class: 'pl-cell', 'aria-label': t('pallini.dot.addDay', { name: habit.name, day: longDay(day) }), onclick: () => addPastDot(habit, day) });
    };
    // Con un numero: tanti quadretti quante volte. Senza: uno per ogni giorno del mese.
    const cells = goal
      ? Array.from({ length: Math.max(goal, dots.length) }, (_, i) => cell(dots[i]) ?? emptyCell())
      : Array.from({ length: now.days }, (_, i) => dayCell(i + 1));

    const row = h('div', { class: 'pl-habit' }, main,
      h('div', { class: 'pl-body' },
        h('div', { class: 'pl-line' },
          button({ class: 'pl-name', 'aria-label': t('pallini.edit', { name: habit.name }), dataset: { key: `name-${habit.id}` }, onclick: () => openHabitForm(habit) }, habit.name),
          info),
        h('div', { class: `pl-strip${cells.length > 20 ? ' is-long' : ''}` }, ...cells)),
      habitExtra(habit, now, todays));
    row.style.setProperty('--dot', `var(${COLORS[habit.color] ?? COLORS.coral})`);
    return row;
  }

  /* ---------- Schede: uguali per abitudini e cose da fare ----------
     Nuova:    [Salva e prossima] (Invio) salva e resta aperta · [Fine] salva e chiude
     Modifica: [Fine] (Invio) salva e chiude · sotto, le altre azioni
     ✕ o Esc:  chiude senza salvare
     submit(next) salva se c'è scritto qualcosa; next = vuole continuare */
  function openForm({ kind, item, title, fields, focus, submit, more }) {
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
    form = { kind, id: item?.id ?? 'new', el };
    draw();
    focus.focus();
  }

  function openHabitForm(habit) {
    const { month } = clock();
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
  function openTaskForm(task) {
    const input = h('input', { type: 'text', maxlength: 120, autocomplete: 'off', placeholder: t('pallini.task.placeholder'), value: task?.text ?? '' });
    openForm({
      kind: 'task', item: task, focus: input,
      title: t(task ? 'pallini.task.edit' : 'pallini.task.title'),
      fields: [h('label', { class: 'pl-field' }, t('pallini.task.label'), input)],
      more: task && h('div', { class: 'pl-buttons pl-more' }, small(t('pallini.remove'), () => { remove(task); closeForm(); })),
      submit: (next) => {
        const text = input.value.trim();
        if (text && task) { task.text = text; save(task); }
        else if (text) save(newItem(TOOL, 'task', { text, month: clock().month, order: nextOrder('task'), done: null }));
        if (!next) { closeForm(); return; }
        input.value = '';
        draw();
        input.focus();
      },
    });
  }

  function taskRow(task) {
    if (form?.kind === 'task' && form.id === task.id) return form.el;
    const box = h('input', { type: 'checkbox', dataset: { key: `task-${task.id}` }, onchange: () => { task.done = box.checked ? clock().today : null; save(task); draw(); } });
    box.checked = Boolean(task.done);
    return h('div', { class: `pl-task${task.done ? ' is-done' : ''}` },
      h('label', {}, box, h('span', { class: 'pl-check' }, tick()), h('span', { class: 'pl-text' }, task.text)),
      button({ class: 'pl-pencil', 'aria-label': t('pallini.edit', { name: task.text }), dataset: { key: `edit-${task.id}` }, onclick: () => openTaskForm(task) }, '✎'));
  }

  /* ---------- Disegno ---------- */
  function focusKey(key) { [...ws.querySelectorAll('[data-key]')].find((el) => el.dataset.key === key)?.focus({ preventScroll: true }); }

  function draw() {
    if (!ready) return;
    const now = clock();
    const active = document.activeElement;
    const key = ws.contains(active) ? active.dataset.key : null;
    const typing = form?.el.contains(active) ? active : null;

    const habits = habitsOf(now.month);
    const tasks = tasksOf(now.month);
    const month = monthName(now.month);
    els.month.textContent = capital(month);
    els.total.textContent = t('pallini.total', { n: alive('dot').filter((x) => x.day.startsWith(now.month)).length });

    els.habits.replaceChildren(
      ...(habits.length || form?.kind === 'habit' ? habits.map((x) => habitRow(x, now)) : [h('p', { class: 'hint' }, t('pallini.habits.empty'))]),
      form?.kind === 'habit' && form.id === 'new' ? form.el : button({ class: 'pl-add', dataset: { key: 'new-habit' }, onclick: () => openHabitForm(null) }, t('pallini.habit.new')));

    els.tasksTitle.textContent = tasks.length
      ? t('pallini.tasksCount', { month, done: tasks.filter((x) => x.done).length, total: tasks.length })
      : t('pallini.tasks', { month });
    els.tasks.replaceChildren(
      ...(tasks.length || form?.kind === 'task' ? tasks.map(taskRow) : [h('p', { class: 'hint' }, t('pallini.tasks.empty'))]),
      form?.kind === 'task' && form.id === 'new' ? form.el : button({ class: 'pl-add', dataset: { key: 'new-task' }, onclick: () => openTaskForm(null) }, t('pallini.task.new')));

    // Ridisegnando, il cursore (o la tastiera del telefono) resta dov'era
    if (typing?.isConnected) typing.focus({ preventScroll: true });
    else if (key) focusKey(key);
  }

  /* ---------- Avvio ---------- */
  const refresh = () => { if (form) stale = true; else load(); };
  onOtherTab(TOOL, refresh);
  // Tornando sulla pagina il giorno può essere cambiato
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !ws.hidden && !form) draw(); });
  toolHooks[TOOL] = () => { if (!form) draw(); };
  load();
}
