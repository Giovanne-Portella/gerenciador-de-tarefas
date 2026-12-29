/* ============================================
   DASHBOARD — Produtividade: criadas × concluídas por período, tempo médio
   em cada coluna e heatmap de atividade (SVG/HTML, sem biblioteca)
   Paleta: slots 1 e 2 da paleta categórica validada (claro e escuro), com
   superfície própria dos cartões; todo valor também aparece na tabela.
   ============================================ */

import state from './state.js';
import { loadNoteEvents, eventsSource } from './events.js';
import {
    PERIODS, periodRange, createdCompletedSeries, columnDurations, activityByDay,
    heatmapWeeks, heatLevels, niceScale, formatDuration
} from './lib/stats.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DAY_MS = 24 * 60 * 60 * 1000;
const PERIOD_KEY = 'dashboardPeriod';
const SERIES = [
    { id: 'created', name: 'Criadas', color: 'var(--viz-series-1)' },
    { id: 'completed', name: 'Concluídas', color: 'var(--viz-series-2)' }
];
const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

let lastData = null;
let resizeTimer = null;

/* =========================================
   Helpers de DOM
   ========================================= */

function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
        if (key === 'text') node.textContent = value;
        else if (key === 'className') node.className = value;
        else node.setAttribute(key, value);
    }
    for (const child of [].concat(children)) if (child) node.append(child);
    return node;
}

function svg(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
}

const fmt = (n) => n.toLocaleString('pt-BR');
const dateLabel = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

/** Coluna com topo arredondado (4px) e base reta */
function columnPath(x, y, w, h) {
    const r = Math.min(4, w / 2, h);
    return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

/* =========================================
   Tooltip (um por cartão; valores na frente, nomes depois)
   ========================================= */

function showTooltip(card, anchorRect, title, rows) {
    let tip = card.querySelector('.dash-tooltip');
    if (!tip) {
        tip = el('div', { className: 'dash-tooltip', role: 'status' });
        card.append(tip);
    }
    tip.replaceChildren(el('div', { className: 'dash-tooltip-title', text: title }));
    for (const row of rows) {
        const line = el('div', { className: 'dash-tooltip-row' });
        if (row.color) {
            const key = el('span', { className: 'dash-tooltip-key' });
            key.style.background = row.color;
            line.append(key);
        }
        line.append(el('strong', { text: row.value }), el('span', { text: row.label }));
        tip.append(line);
    }
    tip.hidden = false;
    const cardRect = card.getBoundingClientRect();
    const left = Math.min(anchorRect.left - cardRect.left + anchorRect.width / 2, cardRect.width - tip.offsetWidth / 2 - 8);
    tip.style.left = `${Math.max(tip.offsetWidth / 2 + 8, left)}px`;
    tip.style.top = `${Math.max(4, anchorRect.top - cardRect.top - tip.offsetHeight - 8)}px`;
}

function hideTooltip(card) {
    const tip = card.querySelector('.dash-tooltip');
    if (tip) tip.hidden = true;
}

function bindHover(target, card, getContent, onActive) {
    const show = () => {
        const { title, rows } = getContent();
        showTooltip(card, target.getBoundingClientRect(), title, rows);
        onActive?.(true);
    };
    const hide = () => { hideTooltip(card); onActive?.(false); };
    target.addEventListener('pointerenter', show);
    target.addEventListener('pointerleave', hide);
    target.addEventListener('focus', show);
    target.addEventListener('blur', hide);
}

/* =========================================
   Cartão com "Ver tabela"
   ========================================= */

let tableSeq = 0;

function card(title, subtitle, chart, table) {
    const tableId = `dashTable${++tableSeq}`;
    const toggle = el('button', {
        type: 'button', className: 'dash-table-toggle', 'aria-expanded': 'false', 'aria-controls': tableId, text: 'Ver tabela'
    });
    const tableWrap = el('div', { className: 'dash-table-wrap', id: tableId, hidden: '' }, table);
    toggle.addEventListener('click', () => {
        const open = toggle.getAttribute('aria-expanded') !== 'true';
        toggle.setAttribute('aria-expanded', String(open));
        toggle.textContent = open ? 'Ocultar tabela' : 'Ver tabela';
        tableWrap.hidden = !open;
    });
    return el('section', { className: 'dash-card' }, [
        el('div', { className: 'dash-card-head' }, [
            el('div', {}, [el('h3', { className: 'dash-card-title', text: title }), subtitle ? el('p', { className: 'dash-card-subtitle', text: subtitle }) : null]),
            toggle
        ]),
        chart,
        tableWrap
    ]);
}

function dataTable(headers, rows) {
    const thead = el('thead', {}, el('tr', {}, headers.map(h => el('th', { scope: 'col', text: h }))));
    const tbody = el('tbody', {}, rows.map(r => el('tr', {}, r.map((cell, i) => el(i === 0 ? 'th' : 'td', i === 0 ? { scope: 'row', text: cell } : { text: cell })))));
    return el('table', { className: 'dash-table' }, [thead, tbody]);
}

/* =========================================
   KPIs
   ========================================= */

function kpiRow(totals, activeNow) {
    const rate = totals.created ? `${Math.round((totals.completed / totals.created) * 100)}%` : '—';
    const tiles = [
        { label: 'Criadas no período', value: fmt(totals.created) },
        { label: 'Concluídas no período', value: fmt(totals.completed) },
        { label: 'Concluídas ÷ criadas', value: rate },
        { label: 'Ativas agora', value: fmt(activeNow) }
    ];
    return el('div', { className: 'dash-kpis' }, tiles.map(t =>
        el('div', { className: 'dash-kpi' }, [el('div', { className: 'dash-kpi-value', text: t.value }), el('div', { className: 'dash-kpi-label', text: t.label })])
    ));
}

/* =========================================
   Criadas × concluídas (colunas agrupadas)
   ========================================= */

function createdCompletedChart(series, width) {
    const rows = series.rows;
    const margin = { top: 22, right: 8, bottom: 26, left: 34 };
    const height = 220;
    const plotW = Math.max(120, width - margin.left - margin.right);
    const plotH = height - margin.top - margin.bottom;
    const maxValue = Math.max(0, ...rows.map(r => Math.max(r.created, r.completed)));
    const scale = niceScale(maxValue);
    const y = (v) => margin.top + plotH - (v / scale.max) * plotH;

    const groupW = plotW / rows.length;
    const barW = Math.max(2, Math.min(24, (groupW * 0.72 - 2) / 2));
    const chartBox = el('div', { className: 'dash-chart' });
    const root = svg('svg', {
        viewBox: `0 0 ${width} ${height}`, width: String(width), height: String(height),
        role: 'group', 'aria-label': `Notas criadas e concluídas por período: ${fmt(series.totals.created)} criadas e ${fmt(series.totals.completed)} concluídas no total`
    });

    // Grade e eixo Y
    for (let v = 0; v <= scale.max; v += scale.step) {
        root.append(svg('line', { x1: margin.left, x2: margin.left + plotW, y1: y(v), y2: y(v), class: v === 0 ? 'dash-axis' : 'dash-grid' }));
        const tick = svg('text', { x: margin.left - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'dash-tick' });
        tick.textContent = fmt(v);
        root.append(tick);
    }

    // Rótulos do eixo X (pula quando não cabem)
    const every = Math.max(1, Math.ceil(rows.length / Math.max(1, Math.floor(plotW / 52))));
    rows.forEach((r, i) => {
        if (i % every !== 0) return;
        const t = svg('text', { x: margin.left + i * groupW + groupW / 2, y: height - 8, 'text-anchor': 'middle', class: 'dash-tick' });
        t.textContent = r.label;
        root.append(t);
    });

    // Pico de cada série recebe rótulo direto quando há espaço
    const peaks = Object.fromEntries(SERIES.map(s => {
        const max = Math.max(...rows.map(r => r[s.id]));
        return [s.id, max > 0 ? rows.findIndex(r => r[s.id] === max) : -1];
    }));

    rows.forEach((r, i) => {
        const group = svg('g', { class: 'dash-col-group' });
        const x0 = margin.left + i * groupW + (groupW - (barW * 2 + 2)) / 2;
        SERIES.forEach((s, si) => {
            const value = r[s.id];
            if (!value) return;
            const x = x0 + si * (barW + 2);
            const top = y(value);
            const path = svg('path', { d: columnPath(x, top, barW, margin.top + plotH - top), class: 'dash-col' });
            path.style.fill = s.color;
            group.append(path);
            if (peaks[s.id] === i && barW >= 12) {
                const label = svg('text', { x: x + barW / 2, y: top - 5, 'text-anchor': 'middle', class: 'dash-value' });
                label.textContent = fmt(value);
                group.append(label);
            }
        });
        const hit = svg('rect', {
            x: margin.left + i * groupW, y: margin.top, width: groupW, height: plotH, class: 'dash-hit', tabindex: '0',
            role: 'img', 'aria-label': `${r.label}: ${r.created} criadas, ${r.completed} concluídas`
        });
        group.append(hit);
        root.append(group);
        bindHover(hit, chartBox, () => ({
            title: r.label,
            rows: SERIES.map(s => ({ value: fmt(r[s.id]), label: s.name.toLowerCase(), color: s.color }))
        }), (active) => group.classList.toggle('is-active', active));
    });

    const legend = el('div', { className: 'dash-legend' }, SERIES.map(s => {
        const swatch = el('span', { className: 'dash-swatch' });
        swatch.style.background = s.color;
        return el('span', { className: 'dash-legend-item' }, [swatch, s.name]);
    }));
    chartBox.append(legend, root);
    return chartBox;
}

/* =========================================
   Tempo médio em cada coluna (barras horizontais, ordem do Kanban)
   ========================================= */

function durationsChart(durations) {
    const withData = durations.filter(d => d.avgMs != null);
    if (!withData.length) {
        return el('p', { className: 'dash-empty', text: 'Ainda sem movimentações registradas. O tempo por coluna passa a ser medido a partir das próximas mudanças de coluna.' });
    }
    const max = Math.max(...withData.map(d => d.avgMs));
    const list = el('div', { className: 'dash-bars', role: 'list' });
    for (const d of durations) {
        const row = el('div', { className: 'dash-bar-row', role: 'listitem', tabindex: d.avgMs != null ? '0' : '-1' });
        const name = el('span', { className: 'dash-bar-name', text: d.title });
        const track = el('span', { className: 'dash-bar-track' });
        if (d.avgMs != null) {
            const bar = el('span', { className: 'dash-bar' });
            bar.style.width = `${Math.max(2, (d.avgMs / max) * 100)}%`;
            track.append(bar);
        }
        const value = el('span', { className: 'dash-bar-value', text: d.avgMs != null ? formatDuration(d.avgMs) : 'sem dados' });
        row.setAttribute('aria-label', d.avgMs != null
            ? `${d.title}: ${formatDuration(d.avgMs)} em média, ${d.count} passagem(ns)`
            : `${d.title}: sem dados`);
        row.append(name, track, value);
        list.append(row);
        if (d.avgMs != null) {
            bindHover(row, list, () => ({
                title: d.title,
                rows: [
                    { value: formatDuration(d.avgMs), label: 'em média', color: 'var(--viz-series-1)' },
                    { value: fmt(d.count), label: d.count === 1 ? 'passagem pela coluna' : 'passagens pela coluna' }
                ]
            }));
        }
    }
    return list;
}

/* =========================================
   Heatmap de atividade (semanas × dias)
   ========================================= */

function heatmapChart(counts, range) {
    const weeks = heatmapWeeks(counts, range);
    const levelOf = heatLevels([...counts.values()]);
    const cell = 12;
    const step = cell + 2;
    const left = 30;
    const top = 18;
    const width = left + weeks.length * step;
    const height = top + 7 * step;

    const box = el('div', { className: 'dash-chart' });
    const wrap = el('div', { className: 'dash-heatmap-scroll' });
    const total = [...counts.values()].reduce((s, v) => s + v, 0);
    const root = svg('svg', {
        viewBox: `0 0 ${width} ${height}`, width: String(width), height: String(height),
        role: 'img', 'aria-label': `Heatmap de atividade: ${fmt(total)} atividades em ${counts.size} dia(s) com atividade`
    });

    [0, 2, 4].forEach(d => {
        const t = svg('text', { x: left - 6, y: top + d * step + cell - 2, 'text-anchor': 'end', class: 'dash-tick' });
        t.textContent = WEEKDAYS[d];
        root.append(t);
    });

    let lastMonth = -1;
    let lastLabelX = -Infinity;
    weeks.forEach((week, wi) => {
        const first = week.find(Boolean);
        if (first && first.date.getMonth() !== lastMonth) {
            lastMonth = first.date.getMonth();
            const x = left + wi * step;
            // Mês que começa colado no anterior fica sem rótulo (não sobrepõe)
            if (x - lastLabelX >= 30) {
                const t = svg('text', { x, y: 11, class: 'dash-tick' });
                t.textContent = MONTHS[lastMonth];
                root.append(t);
                lastLabelX = x;
            }
        }
        week.forEach((day, di) => {
            if (!day) return;
            const rect = svg('rect', {
                x: left + wi * step, y: top + di * step, width: cell, height: cell, rx: 2,
                class: `dash-heat dash-heat-${levelOf(day.count)}`, 'data-date': day.key, 'data-count': String(day.count)
            });
            root.append(rect);
            bindHover(rect, box, () => ({
                title: dateLabel(day.date),
                rows: [{ value: fmt(day.count), label: day.count === 1 ? 'atividade' : 'atividades' }]
            }));
        });
    });

    const scale = el('div', { className: 'dash-heat-scale', 'aria-hidden': 'true' }, [
        el('span', { text: 'Menos' }),
        ...[0, 1, 2, 3, 4].map(l => el('span', { className: `dash-heat-swatch dash-heat-${l}` })),
        el('span', { text: 'Mais' })
    ]);
    wrap.append(root);
    box.append(wrap, scale);
    return box;
}

/* =========================================
   Montagem
   ========================================= */

async function loadData() {
    const range = periodRange(currentPeriod());
    const events = await loadNoteEvents(state.user.id, new Date(range.start.getTime() - 90 * DAY_MS));
    const ownNotes = state.notes.filter(n => !n.isShared);
    const doneIds = state.columns.filter(c => c.isDone).map(c => c.id);
    return {
        range,
        series: createdCompletedSeries(ownNotes, events, doneIds, range),
        durations: columnDurations(events, state.columns.filter(c => c.id !== 'compartilhadas')),
        activity: activityByDay(ownNotes, events, range),
        activeNow: ownNotes.filter(n => !doneIds.includes(n.status)).length,
        source: eventsSource()
    };
}

function currentPeriod() {
    const saved = localStorage.getItem(PERIOD_KEY);
    return PERIODS.some(p => p.value === saved) ? saved : '30d';
}

function render(data) {
    const content = document.getElementById('dashboardContent');
    const width = Math.max(280, (content.clientWidth || 640) - 34);
    const { series, durations, activity, range } = data;
    const periodLabel = PERIODS.find(p => p.value === currentPeriod()).label.toLowerCase();

    const createdCard = card(
        'Notas criadas e concluídas',
        `Por ${range.granularity === 'day' ? 'dia' : range.granularity === 'week' ? 'semana' : 'mês'}, ${periodLabel}`,
        createdCompletedChart(series, width),
        dataTable(['Período', 'Criadas', 'Concluídas'], series.rows.map(r => [r.label, fmt(r.created), fmt(r.completed)]))
    );
    const durationsCard = card(
        'Tempo médio em cada coluna',
        'Da entrada até a saída da coluna (colunas de conclusão não entram)',
        durationsChart(durations),
        dataTable(['Coluna', 'Tempo médio', 'Passagens'], durations.map(d => [d.title, formatDuration(d.avgMs), fmt(d.count)]))
    );
    const activeDays = [...activity.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    const heatCard = card(
        'Atividade',
        `Notas criadas e movimentações por dia, ${periodLabel}`,
        heatmapChart(activity, range),
        activeDays.length
            ? dataTable(['Dia', 'Atividades'], activeDays.map(([key, count]) => [key.split('-').reverse().join('/'), fmt(count)]))
            : el('p', { className: 'dash-empty', text: 'Nenhuma atividade no período.' })
    );

    const notes = [];
    if (series.approximated) {
        notes.push(`${series.approximated} conclusão(ões) sem registro de movimentação usam a data da última alteração da nota (aproximado).`);
    }
    if (data.source === 'local') {
        notes.push('O histórico de movimentações está só neste navegador: a tabela note_events ainda não existe no banco.');
    }

    content.replaceChildren(
        kpiRow(series.totals, data.activeNow),
        createdCard,
        el('div', { className: 'dash-grid-2' }, [durationsCard, heatCard]),
        ...notes.map(text => el('p', { className: 'dash-footnote', text }))
    );
}

async function refresh() {
    const content = document.getElementById('dashboardContent');
    content.classList.add('is-loading'); // segura o desenho anterior, sem piscar
    try {
        lastData = await loadData();
        render(lastData);
    } finally {
        content.classList.remove('is-loading');
    }
}

export async function openDashboard() {
    const select = document.getElementById('dashboardPeriod');
    if (!select.options.length) {
        PERIODS.forEach(p => select.append(new Option(p.label, p.value)));
        select.addEventListener('change', () => {
            localStorage.setItem(PERIOD_KEY, select.value);
            refresh();
        });
        window.addEventListener('resize', () => {
            if (!lastData || !document.getElementById('dashboardModal').classList.contains('show')) return;
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => render(lastData), 200);
        });
    }
    select.value = currentPeriod();
    document.getElementById('dashboardModal').classList.add('show');
    await refresh();
}

export function closeDashboard() {
    document.getElementById('dashboardModal').classList.remove('show');
}
