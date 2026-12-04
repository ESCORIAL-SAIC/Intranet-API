const test = require('node:test');
const assert = require('node:assert');
const { validarVista, validarNombre, ErrorVista } = require('../lib/vistas');

const VISTA = {
  columnas: ['SC', 'OC', 'PROVEEDOR'],
  filtros: [{ col: 'ESTADO OC', valor: ['Liberada', 'Cumplida'] }, { col: 'PROVEEDOR', valor: 'rule' }],
  orden: [{ col: 'FECHA SC', dir: 'desc' }],
  rapidos: ['urgentes'],
  busqueda: 'toner',
  agrupar: 'PROVEEDOR',
};


test('validarVista acepta una vista normal y devuelve una copia limpia', () => {
  const v = validarVista({ ...VISTA, extra: 'se descarta' });
  assert.deepEqual(v, VISTA);
  assert.ok(!('extra' in v));
});

test('validarVista completa valores por defecto', () => {
  assert.deepEqual(validarVista({ columnas: ['SC'] }), { columnas: ['SC'], filtros: [], orden: [], rapidos: [], busqueda: '', agrupar: '' });
});

test('validarVista rechaza datos inválidos', () => {
  const malas = [
    null, [], 'x',
    { columnas: 'SC' },
    { columnas: [1] },
    { columnas: ['SC'], rapidos: ['inventado'] },
    { columnas: ['SC'], orden: [{ col: 'SC', dir: 'arriba' }] },
    { columnas: ['SC'], filtros: [{ col: 'SC', valor: { a: 1 } }] },
    { columnas: ['SC'], busqueda: 'x'.repeat(201) },
    { columnas: Array(201).fill('SC') },
  ];
  for (const m of malas) assert.throws(() => validarVista(m), ErrorVista, JSON.stringify(m)?.slice(0, 60));
});

test('validarNombre', () => {
  assert.equal(validarNombre('  Mis urgentes  '), 'Mis urgentes');
  for (const n of ['', '   ', 'x'.repeat(61), '__proto__', 'constructor', 'a\nb', 5, null]) {
    assert.throws(() => validarNombre(n), ErrorVista, String(n));
  }
});

