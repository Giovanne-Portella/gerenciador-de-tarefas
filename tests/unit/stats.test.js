import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    periodRange, buildBuckets, bucketKey, startOfWeek, dayKey, createdCompletedSeries, completionDates,
    columnDurations, activityByDay, heatmapWeeks, heatLevels, niceScale, formatDuration
} from '../../js/lib/stats.js';

// Datas no fuso local (o dashboard agrupa pelo dia local)
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
const NOW = new Date(2026, 11, 29, 15); // 29/12/2026 15h, terça

test('períodos e granularidade', () => {
    const d7 = periodRange('7d', NOW);
    assert.equal(dayKey(d7.start), '2026-12-23');
    assert.equal(d7.granularity, 'day');
    assert.equal(buildBuckets(d7).length, 7);
    const d30 = periodRange('30d', NOW);
    assert.equal(buildBuckets(d30).length, 30);
    const d90 = periodRange('90d', NOW);
    assert.equal(d90.granularity, 'week');
    assert.equal(d90.start.getDay(), 1, 'começa na segunda');
    const m12 = periodRange('12m', NOW);
    assert.deepEqual(buildBuckets(m12).map(b => b.key).slice(0, 2), ['2026-01', '2026-02']);
    assert.equal(buildBuckets(m12).length, 12);
});

test('bucketKey por dia, semana (segunda) e mês', () => {
    const d = new Date(2026, 11, 27, 10); // domingo
    assert.equal(bucketKey(d, 'day'), '2026-12-27');
    assert.equal(bucketKey(d, 'week'), '2026-12-21');
    assert.equal(bucketKey(d, 'month'), '2026-12');
    assert.equal(dayKey(startOfWeek(new Date(2026, 11, 21))), '2026-12-21');
});

const columns = [
    { id: 'to-do', title: 'A fazer', position: 0, isDone: false },
    { id: 'doing', title: 'Fazendo', position: 1, isDone: false },
    { id: 'done', title: 'Concluídas', position: 2, isDone: true }
];

test('criadas e concluídas por dia; conclusão sem evento é aproximada', () => {
    const notes = [
        { id: 'a', status: 'done', createdAt: at(2026, 12, 27), updatedAt: at(2026, 12, 28) },
        { id: 'b', status: 'done', createdAt: at(2026, 12, 28), updatedAt: at(2026, 12, 29) },
        { id: 'c', status: 'to-do', createdAt: at(2026, 12, 29) },
        { id: 'old', status: 'to-do', createdAt: at(2026, 10, 1) }
    ];
    const events = [{ noteId: 'b', fromStatus: 'doing', toStatus: 'done', at: at(2026, 12, 28, 18) }];
    const series = createdCompletedSeries(notes, events, ['done'], periodRange('7d', NOW));
    const byKey = Object.fromEntries(series.rows.map(r => [r.key, r]));
    assert.equal(byKey['2026-12-27'].created, 1);
    assert.equal(byKey['2026-12-28'].created, 1);
    assert.equal(byKey['2026-12-28'].completed, 2); // b pelo evento + a pela última alteração
    assert.equal(byKey['2026-12-29'].created, 1);
    assert.deepEqual(series.totals, { created: 3, completed: 2 });
    assert.equal(series.approximated, 1);
    assert.equal(completionDates(notes, events, ['done']).filter(c => c.approximate).length, 1);
});

test('tempo médio por coluna a partir dos eventos', () => {
    const events = [
        { noteId: 'a', fromStatus: null, toStatus: 'to-do', at: at(2026, 12, 1, 10) },
        { noteId: 'a', fromStatus: 'to-do', toStatus: 'doing', at: at(2026, 12, 3, 10) },  // 2 dias em to-do
        { noteId: 'a', fromStatus: 'doing', toStatus: 'done', at: at(2026, 12, 3, 16) },  // 6 h em doing
        { noteId: 'b', fromStatus: null, toStatus: 'to-do', at: at(2026, 12, 2, 10) },
        { noteId: 'b', fromStatus: 'to-do', toStatus: null, at: at(2026, 12, 6, 10) }      // 4 dias, excluída
    ];
    const result = columnDurations(events, columns);
    assert.deepEqual(result.map(r => r.columnId), ['to-do', 'doing'], 'coluna de conclusão fica fora');
    assert.equal(result[0].count, 2);
    assert.equal(result[0].avgMs, 3 * 24 * 3600 * 1000);
    assert.equal(result[1].avgMs, 6 * 3600 * 1000);
    assert.deepEqual(columnDurations([], columns).map(r => r.avgMs), [null, null]);
});

test('atividade por dia e grade do heatmap', () => {
    const range = periodRange('7d', NOW);
    const notes = [{ id: 'a', createdAt: at(2026, 12, 28) }, { id: 'b', createdAt: at(2026, 11, 1) }];
    const events = [
        { noteId: 'a', fromStatus: null, toStatus: 'to-do', at: at(2026, 12, 28) },   // criação não conta de novo
        { noteId: 'a', fromStatus: 'to-do', toStatus: 'done', at: at(2026, 12, 28, 20) }
    ];
    const counts = activityByDay(notes, events, range);
    assert.deepEqual([...counts.entries()], [['2026-12-28', 2]]);

    const weeks = heatmapWeeks(counts, range);
    assert.equal(weeks.length, 2); // semana de 21/12 e de 28/12
    assert.equal(weeks[0][0], null, 'segunda 21/12 está fora do período');
    assert.equal(weeks[1][0].key, '2026-12-28');
    assert.equal(weeks[1][0].count, 2);
    assert.equal(weeks[1][2], null, 'quinta 31/12 ainda não chegou');
});

test('níveis do heatmap por quartil', () => {
    const level = heatLevels([1, 2, 3, 4, 8, 0]);
    assert.equal(level(0), 0);
    assert.equal(level(1), 1);
    assert.equal(level(8), 4);
    assert.equal(heatLevels([])(5), 0);
});

test('escala do eixo e duração legível', () => {
    assert.deepEqual(niceScale(0), { max: 4, step: 1 });
    assert.deepEqual(niceScale(7), { max: 8, step: 2 });
    assert.deepEqual(niceScale(37), { max: 40, step: 10 });
    assert.equal(formatDuration(null), '—');
    assert.equal(formatDuration(25 * 60000), '25 min');
    assert.equal(formatDuration(90 * 60000), '1 h 30 min');
    assert.equal(formatDuration(2.5 * 24 * 3600000), '2,5 dias');
    assert.equal(formatDuration(24 * 3600000), '1 dia');
});
