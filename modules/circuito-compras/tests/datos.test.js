const test = require('node:test');
const assert = require('node:assert');
const { transformar, normFecha, normNum } = require('../lib/datos');

test('normFecha acepta los formatos del ERP', () => {
  assert.equal(normFecha('20260315093000'), '2026-03-15');
  assert.equal(normFecha('2026-03-15'), '2026-03-15');
  assert.equal(normFecha('2026-03-15 10:00:00'), '2026-03-15');
  assert.equal(normFecha(new Date(2026, 2, 5)), '2026-03-05');
  assert.equal(normFecha(null), null);
  assert.equal(normFecha(''), null);
  assert.equal(normFecha('sin fecha'), 'sin fecha');
});

test('normNum convierte numeric de pg (string) a número', () => {
  assert.equal(normNum('12.50'), 12.5);
  assert.equal(normNum(null), null);
  assert.equal(normNum('abc'), null);
});

test('transformar separa columnas internas y tipa', () => {
  const r = transformar({
    fields: [
      { name: 'SC', dataTypeID: 1043 },
      { name: 'FECHA SC', dataTypeID: 1082 },
      { name: 'FECHA NECESIDAD', dataTypeID: 1043 },
      { name: 'PRECIO TOTAL', dataTypeID: 1700 },
      { name: '_solicitante_usuario', dataTypeID: 1043 },
      { name: '_creador_usuario', dataTypeID: 1043 },
      { name: '_sol_gerencia_id', dataTypeID: 2950 },
      { name: '_sol_gerencia_nombre', dataTypeID: 1043 },
      { name: '_gerencia_sc_id', dataTypeID: 2950 },
      { name: '_departamento_codigo', dataTypeID: 1043 },
      { name: '_otra', dataTypeID: 1043 },
    ],
    rows: [['SC-1', '2026-01-02', '20260210', '100.5', 'juan', 'ana', 'g1', 'Industrial', 'g2', 'D23', 'x']],
  });
  assert.deepEqual(r.columnas, [
    { nombre: 'SC', tipo: 'texto' },
    { nombre: 'FECHA SC', tipo: 'fecha' },
    { nombre: 'FECHA NECESIDAD', tipo: 'fecha' },
    { nombre: 'PRECIO TOTAL', tipo: 'num' },
  ]);
  assert.deepEqual(r.filas[0], ['SC-1', '2026-01-02', '2026-02-10', 100.5]);
  assert.deepEqual(r.meta[0], {
    solicitanteUsuario: 'juan', creadorUsuario: 'ana', solGerenciaId: 'g1',
    solGerenciaNombre: 'Industrial', gerenciaScId: 'g2', departamentoCodigo: 'D23',
  });
});
