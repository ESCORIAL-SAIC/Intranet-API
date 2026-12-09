const test = require('node:test');
const assert = require('node:assert');
const { resolverAlcance, puedeVer, describirAlcance, columnasPermitidas } = require('../lib/permisos');
const REGLAS = require('../lib/reglas-visibilidad');

const fila = (o = {}) => ({
  solicitanteUsuario: 'otro', creadorUsuario: 'otro',
  solGerenciaId: 'G-IND', solGerenciaNombre: 'Industrial', gerenciaScId: 'G-IND',
  departamentoCodigo: 'D10', ...o,
});
const ve = (perfil, f) => puedeVer(f, resolverAlcance(perfil, REGLAS));

// ── 1. General ──────────────────────────────────────────────
test('grupo "ver todo" ve todas (sin distinguir mayúsculas)', () => {
  assert.ok(ve({ usuario: 'x', grupos: ['ROL_JEFE_CALIDAD'] }, fila()));
});

test('usuario en la lista "ver todo" ve todas', () => {
  assert.ok(ve({ usuario: 'PSivori', grupos: [] }, fila()));
});

test('resto: ve las propias como solicitante', () => {
  assert.ok(ve({ usuario: 'juan', grupos: [] }, fila({ solicitanteUsuario: 'Juan' })));
});

test('resto: ve las propias como usuario que la cargó', () => {
  assert.ok(ve({ usuario: 'juan', grupos: [] }, fila({ creadorUsuario: 'juan' })));
});

test('resto: no ve las ajenas, aunque sean de su gerencia', () => {
  assert.ok(!ve({ usuario: 'juan', gerenciaId: 'G-IND', grupos: [] }, fila()));
});

test('gerente comercial ve Comercial y Ventas, no otras', () => {
  const p = { usuario: 'gc', grupos: ['rol_gerente_comercial'] };
  assert.ok(ve(p, fila({ solGerenciaNombre: 'Comercial' })));
  assert.ok(ve(p, fila({ solGerenciaNombre: 'VENTAS' })));
  assert.ok(!ve(p, fila({ solGerenciaNombre: 'Industrial' })));
});

test('cramin ve PostVenta', () => {
  const p = { usuario: 'cramin', grupos: [] };
  assert.ok(ve(p, fila({ solGerenciaNombre: 'PostVenta' })));
  assert.ok(!ve(p, fila({ solGerenciaNombre: 'Comercial' })));
});

test('test2 filtra como dbarja', () => {
  assert.ok(ve({ usuario: 'test2', grupos: [] }, fila({ solicitanteUsuario: 'dbarja' })));
  assert.ok(!ve({ usuario: 'test2', grupos: [] }, fila({ solicitanteUsuario: 'test2' })));
});

// ── 2. Confidencial RRHH (D23) ──────────────────────────────
test('"ver todo" sin grupo RRHH no ve D23', () => {
  assert.ok(!ve({ usuario: 'x', grupos: ['Compras'] }, fila({ departamentoCodigo: 'D23' })));
});

test('rol_comprador ve todo, D23 incluido (igual que el ERP; ej. fkuttler)', () => {
  const p = { usuario: 'fkuttler', gerenciaId: 'G-SC', grupos: ['rol_comprador'] };
  assert.ok(ve(p, fila()));
  assert.ok(ve(p, fila({ departamentoCodigo: 'd23' })));
});

test('compradores de otras unidades (rol_comprador) siguen sin ver D23', () => {
  for (const usuario of ['dferrari', 'cgarini', 'cgarini2', 'rmontero']) {
    const p = { usuario, gerenciaId: 'G-PV', grupos: ['rol_comprador'] };
    assert.ok(!ve(p, fila({ solGerenciaId: 'G-PV', departamentoCodigo: 'D23' })), usuario);
  }
});

test('lfernandez/rbalaguer (Planificación, rol_comprador): ven todo menos D23', () => {
  for (const usuario of ['lfernandez', 'RBalaguer']) {
    const p = { usuario, gerenciaId: 'G-SC', grupos: ['rol_comprador'] };
    assert.ok(ve(p, fila()), usuario);
    assert.ok(!ve(p, fila({ departamentoCodigo: 'D23' })), usuario);
    assert.equal(describirAlcance(resolverAlcance(p, REGLAS)), 'Todas las solicitudes · sin conf.');
  }
});

test('rol_jefe_compras ve todo, D23 incluido', () => {
  assert.ok(ve({ usuario: 'x', grupos: ['rol_jefe_compras'] }, fila({ departamentoCodigo: 'D23' })));
});

test('comprador que además está en un grupo de RRHH sí ve D23', () => {
  assert.ok(ve({ usuario: 'x', grupos: ['rol_comprador', 'rol_analista_rrhh'] }, fila({ departamentoCodigo: 'D23' })));
});

test('dferrari/cgarini: compradores, solo su gerencia, nunca D23', () => {
  for (const usuario of ['dferrari', 'cgarini']) {
    const p = { usuario, gerenciaId: 'G-PV', grupos: ['rol_comprador', 'rol_jefe_compras'] };
    assert.ok(ve(p, fila({ solGerenciaId: 'G-PV' })), usuario);
    assert.ok(!ve(p, fila()), usuario);
    assert.ok(!ve(p, fila({ solGerenciaId: 'G-PV', departamentoCodigo: 'D23' })), usuario);
  }
});

test('grupo rrhh (sin "ver todo") ve sus propias D23 pero no las ajenas', () => {
  const p = { usuario: 'ana', grupos: ['rrhh'] };
  assert.ok(ve(p, fila({ departamentoCodigo: 'D23', solicitanteUsuario: 'ana' })));
  assert.ok(!ve(p, fila({ departamentoCodigo: 'D23' })));
});

test('usuario bloqueado no ve D23 aunque esté en grupo habilitado', () => {
  assert.ok(!ve({ usuario: 'rmontero', gerenciaId: 'G-IND', grupos: ['rol_comprador'] }, fila({ departamentoCodigo: 'D23' })));
});

test('solicitante sin departamento NO es confidencial (igual que el ERP)', () => {
  assert.ok(ve({ usuario: 'x', grupos: ['Compras'] }, fila({ departamentoCodigo: null })));
});

test('las propias D23 tampoco se ven sin grupo habilitado (filtros AND)', () => {
  assert.ok(!ve({ usuario: 'juan', grupos: [] }, fila({ departamentoCodigo: 'D23', solicitanteUsuario: 'juan' })));
});

// ── 3. Solo gerencia ────────────────────────────────────────
test('solo gerencia: ve por gerencia del solicitante o de la SC', () => {
  const p = { usuario: 'asantoro', gerenciaId: 'G-PV', grupos: ['rol_comprador'] };
  assert.ok(ve(p, fila({ solGerenciaId: 'G-PV', gerenciaScId: 'G-IND' })));
  assert.ok(ve(p, fila({ solGerenciaId: 'G-IND', gerenciaScId: 'G-PV' })));
  assert.ok(!ve(p, fila()));
});

test('solo gerencia sin gerencia en el legajo: no ve nada', () => {
  const p = { usuario: 'asantoro', gerenciaId: null, grupos: ['rol_comprador'] };
  assert.ok(!ve(p, fila()));
  assert.ok(!ve(p, fila({ solGerenciaId: null, gerenciaScId: null })));
});

test('ids numéricos y string se comparan igual', () => {
  assert.ok(ve({ usuario: 'asantoro', gerenciaId: 7, grupos: ['rol_comprador'] }, fila({ solGerenciaId: '7' })));
});

// ── Otros ───────────────────────────────────────────────────
test('perfil nulo no ve nada', () => {
  assert.ok(!puedeVer(fila(), resolverAlcance(null, REGLAS)));
});

// ── 4. Montos ───────────────────────────────────────────────
const COLS = ['SC', 'PROVEEDOR', 'MONEDA', 'COTIZACION', 'PRECIO UNITARIO', 'MONTO BONIFICACION', 'PRECIO TOTAL',
  'CONDICION PAGO', 'SWIFT PAGADO', 'SEPAIMPO', 'OC'].map(nombre => ({ nombre }));
const nombresPermitidos = perfil => columnasPermitidas(COLS, resolverAlcance(perfil, REGLAS)).map(i => COLS[i].nombre);

test('grupos habilitados ven todas las columnas de montos', () => {
  for (const g of ['rol_comprador', 'Compras', 'rol_jefe_compras', 'rol_gerencia_cadena_de_suministros']) {
    assert.deepEqual(nombresPermitidos({ usuario: 'x', grupos: [g] }), COLS.map(c => c.nombre), g);
  }
});

test('el resto no recibe montos, moneda, cotización ni condiciones de pago', () => {
  for (const grupos of [[], ['rol_gerente_comercial'], ['rol_sistemas', 'Tesoreria']]) {
    assert.deepEqual(nombresPermitidos({ usuario: 'x', grupos }), ['SC', 'PROVEEDOR', 'OC'], grupos.join(','));
  }
});

test('perfil nulo no recibe montos', () => {
  assert.deepEqual(columnasPermitidas(COLS, resolverAlcance(null, REGLAS)).map(i => COLS[i].nombre), ['SC', 'PROVEEDOR', 'OC']);
});

test('describirAlcance', () => {
  assert.equal(describirAlcance(resolverAlcance({ usuario: 'x', grupos: ['rol_comprador'] }, REGLAS)), 'Todas las solicitudes');
  assert.equal(describirAlcance(resolverAlcance({ usuario: 'x', grupos: ['Compras'] }, REGLAS)), 'Todas las solicitudes · sin conf.');
  assert.equal(describirAlcance(resolverAlcance({ usuario: 'x', grupos: ['rol_jefe_compras'] }, REGLAS)), 'Todas las solicitudes');
  assert.equal(describirAlcance(resolverAlcance({ usuario: 'x', grupos: ['rol_sistemas'] }, REGLAS)), 'Todas las solicitudes · sin montos');
  assert.equal(describirAlcance(resolverAlcance({ usuario: 'juan', grupos: [] }, REGLAS)), 'Mis solicitudes · sin conf. · sin montos');
  assert.equal(describirAlcance(resolverAlcance({ usuario: 'asantoro', gerencia: 'PostVenta', grupos: ['rol_comprador'] }, REGLAS)),
    'Todas las solicitudes · solo PostVenta');
});
