/* ============================================
   STATS — Métricas do dashboard de produtividade (puras, sem DOM)
   Datas sempre no fuso local do navegador. Testadas em tests/unit/stats.test.js
   ============================================ */

const DAY_MS = 24 * 60 * 60 * 1000;

export const PERIODS = [
    { value: '7d', label: 'Últimos 7 dias' },
    { value: '30d', label: 'Últimos 30 dias' },
    { value: '90d', label: 'Últimos 90 dias' },
    { value: '12m', label: 'Últimos 12 meses' }
];

const pad = (n) => String(n).padStart(2, '0');

export function startOfDay(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
}

/** Segunda-feira da semana da data */
export function startOfWeek(date) {
    const d = startOfDay(date);
    const offset = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - offset);
    return d;
}

export function dayKey(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Intervalo e granularidade de cada período (fim = agora) */
export function periodRange(period, now = new Date()) {
    const end = new Date(now);
    const today = startOfDay(now);
    switch (period) {
        case '7d': return { start: new Date(today.getTime() - 6 * DAY_MS), end, granularity: 'day' };
        case '90d': return { start: startOfWeek(new Date(today.getTime() - 89 * DAY_MS)), end, granularity: 'week' };
        case '12m': {
            const start = new Date(today.getFullYear(), today.getMonth() - 11, 1);
            return { start, end, granularity: 'month' };
        }
        case '30d':
        default:
            return { start: new Date(today.getTime() - 29 * DAY_MS), end, granularity: 'day' };
    }
}

export function bucketKey(date, granularity) {
    const d = new Date(date);
    if (granularity === 'month') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    if (granularity === 'week') return dayKey(startOfWeek(d));
    return dayKey(d);
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function bucketLabel(date, granularity) {
    if (granularity === 'month') return `${MONTHS[date.getMonth()]}/${String(date.getFullYear()).slice(2)}`;
    return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** Baldes do período, em ordem */
export function buildBuckets(range) {
    const buckets = [];
    const cursor = new Date(range.granularity === 'week' ? startOfWeek(range.start) : startOfDay(range.start));
    if (range.granularity === 'month') cursor.setDate(1);
    while (cursor <= range.end) {
        buckets.push({ key: bucketKey(cursor, range.granularity), label: bucketLabel(cursor, range.granularity), start: new Date(cursor) });
        if (range.granularity === 'month') cursor.setMonth(cursor.getMonth() + 1);
        else cursor.setDate(cursor.getDate() + (range.granularity === 'week' ? 7 : 1));
    }
    return buckets;
}

export function inRange(date, range) {
    const t = new Date(date).getTime();
    return t >= range.start.getTime() && t <= range.end.getTime();
}

/**
 * Conclusões: evento de entrada numa coluna de conclusão; nota concluída sem
 * evento usa a última alteração e conta como aproximada.
 * @returns {{ date: string, approximate: boolean }[]}
 */
export function completionDates(notes, events, doneIds) {
    const done = new Set(doneIds);
    const completions = events.filter(e => e.toStatus && done.has(e.toStatus));
    const items = completions.map(e => ({ date: e.at, approximate: false }));
    const withEvent = new Set(completions.map(e => e.noteId));
    for (const note of notes) {
        if (done.has(note.status) && !withEvent.has(note.id)) {
            items.push({ date: note.updatedAt || note.createdAt, approximate: true });
        }
    }
    return items;
}

/** Série criadas × concluídas por balde */
export function createdCompletedSeries(notes, events, doneIds, range) {
    const buckets = buildBuckets(range);
    const index = new Map(buckets.map((b, i) => [b.key, i]));
    const rows = buckets.map(b => ({ key: b.key, label: b.label, start: b.start, created: 0, completed: 0 }));
    for (const note of notes) {
        if (!note.createdAt || !inRange(note.createdAt, range)) continue;
        const i = index.get(bucketKey(note.createdAt, range.granularity));
        if (i !== undefined) rows[i].created++;
    }
    let approximated = 0;
    for (const { date, approximate } of completionDates(notes, events, doneIds)) {
        if (!date || !inRange(date, range)) continue;
        const i = index.get(bucketKey(date, range.granularity));
        if (i === undefined) continue;
        rows[i].completed++;
        if (approximate) approximated++;
    }
    return {
        rows,
        totals: { created: rows.reduce((s, r) => s + r.created, 0), completed: rows.reduce((s, r) => s + r.completed, 0) },
        approximated
    };
}

/**
 * Tempo médio em cada coluna (não conta colunas de conclusão), a partir dos
 * eventos de movimentação: o tempo numa coluna vai da entrada até a próxima saída.
 */
export function columnDurations(events, columns) {
    const byNote = new Map();
    for (const e of events) {
        if (!byNote.has(e.noteId)) byNote.set(e.noteId, []);
        byNote.get(e.noteId).push(e);
    }
    const totals = new Map();
    for (const list of byNote.values()) {
        list.sort((a, b) => new Date(a.at) - new Date(b.at));
        for (let i = 0; i < list.length - 1; i++) {
            const status = list[i].toStatus;
            if (!status) continue;
            const ms = new Date(list[i + 1].at) - new Date(list[i].at);
            if (ms < 0) continue;
            const t = totals.get(status) || { sum: 0, count: 0 };
            t.sum += ms;
            t.count++;
            totals.set(status, t);
        }
    }
    return [...columns]
        .filter(c => !c.isDone)
        .sort((a, b) => a.position - b.position)
        .map(c => {
            const t = totals.get(c.id);
            return { columnId: c.id, title: c.title, avgMs: t ? t.sum / t.count : null, count: t ? t.count : 0 };
        });
}

/** Atividade por dia: criação de nota + cada movimentação/exclusão registrada */
export function activityByDay(notes, events, range) {
    const counts = new Map();
    const add = (date) => {
        if (!date || !inRange(date, range)) return;
        const key = dayKey(date);
        counts.set(key, (counts.get(key) || 0) + 1);
    };
    notes.forEach(n => add(n.createdAt));
    events.filter(e => e.fromStatus).forEach(e => add(e.at));
    return counts;
}

/** Grade do heatmap: semanas (colunas) × 7 dias (seg..dom); fora do período = null */
export function heatmapWeeks(counts, range) {
    const weeks = [];
    const cursor = startOfWeek(range.start);
    const last = startOfDay(range.end);
    while (cursor <= last) {
        const week = [];
        for (let d = 0; d < 7; d++) {
            const day = new Date(cursor);
            day.setDate(cursor.getDate() + d);
            const inside = day >= startOfDay(range.start) && day <= last;
            week.push(inside ? { date: day, key: dayKey(day), count: counts.get(dayKey(day)) || 0 } : null);
        }
        weeks.push(week);
        cursor.setDate(cursor.getDate() + 7);
    }
    return weeks;
}

/** Nível 0–4 do heatmap pelos quartis dos dias com atividade */
export function heatLevels(values) {
    const sorted = values.filter(v => v > 0).sort((a, b) => a - b);
    if (!sorted.length) return () => 0;
    const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
    const t1 = q(0.25), t2 = q(0.5), t3 = q(0.75);
    return (v) => {
        if (!v) return 0;
        if (v <= t1) return 1;
        if (v <= t2) return 2;
        if (v <= t3) return 3;
        return 4;
    };
}

/** Escala do eixo: topo "redondo" e passos inteiros */
export function niceScale(max, ticks = 4) {
    if (!max || max <= 0) return { max: ticks, step: 1 };
    const rough = max / ticks;
    const magnitude = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 5, 10].map(m => m * magnitude).find(s => s >= rough) || 10 * magnitude;
    const niceStep = Math.max(1, Math.round(step));
    return { max: Math.ceil(max / niceStep) * niceStep, step: niceStep };
}

/** 1 h 30 min · 2,5 dias */
export function formatDuration(ms) {
    if (ms == null) return '—';
    const minutes = Math.round(ms / 60000);
    if (minutes < 60) return `${minutes} min`;
    const hours = ms / 3600000;
    if (hours < 24) {
        const h = Math.floor(hours);
        const m = Math.round((hours - h) * 60);
        return m ? `${h} h ${m} min` : `${h} h`;
    }
    const days = hours / 24;
    return `${days.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${days < 1.05 ? 'dia' : 'dias'}`;
}
