// ============================================================
//  Datos y usuarios DEMO — solo con MODO_LOCAL + DATOS_DEMO.
//  Permiten probar la interfaz y los permisos sin acceso a la BD.
//  Usuarios (cualquier contraseña): demo.jefecompras, demo.comprador, demo.compras,
//  demo.comercial, demo.solicitante, demo.solger
// ============================================================

const COLUMNAS = [
  'SC', 'FECHA SC', 'FECHA LIB SC', 'COMPRADOR SC', 'ESTADO SC', 'DESCRIPCION SC', 'URGENTE', 'CRITICIDAD',
  'JUSTIFICACION_CRITICIDAD', 'CODIGO SC', 'DESCRIPCION CODIGO', 'CANTIDAD SC', 'SALDADO SC', 'SOLICITANTE',
  'DEPTO SOLICITANTE', 'GERENCIA SOLICITANTE', 'FECHA NECESIDAD', 'codigoproyecto', 'descripproyecto', 'OC',
  'FECHA OC', 'FECHA LIB OC', 'ESTADO OC', 'DIGITALIZADA', 'COMPRADOR', 'PROVEEDOR', 'SWIFT PAGADO', 'SEPAIMPO',
  'MONEDA', 'COTIZACION', 'CANTIDAD OC', 'SALDADO OC', 'CANT OC VS SC', 'PRECIO UNITARIO', 'MONTO BONIFICACION',
  'PRECIO TOTAL', 'FECHA ENTREGA', 'CONDICION PAGO', 'CLASIFICACION DE OC', 'FECHA LIB OC-COMPRAS',
  'FECHA LIB OC-GERENCIA', 'FECHA LIB OC-DIRECCION', 'FECHA RECEPCION', 'CSC', 'FECHA CSC', 'FECHA CSC CUMPLIDA',
  'ESTADO CSC', 'CANTIDAD CSC', 'CANT OC VS CSC', 'CENTRO COSTOS',
];
const NUMERICAS = new Set(['CANTIDAD SC', 'COTIZACION', 'CANTIDAD OC', 'CANT OC VS SC', 'PRECIO UNITARIO',
  'MONTO BONIFICACION', 'PRECIO TOTAL', 'CANTIDAD CSC', 'CANT OC VS CSC']);

// Cada usuario demo ejercita una regla de lib/reglas-visibilidad.js
const USUARIOS = {
  'demo.jefecompras': { nombre: 'Demo Jefe Compras',   gerenciaId: 'G-CS',  gerencia: 'Cadena de Suministros', grupos: ['rol_jefe_compras'] },    // todo + RRHH + montos
  'demo.comprador':   { nombre: 'Demo Comprador',      gerenciaId: 'G-CS',  gerencia: 'Cadena de Suministros', grupos: ['rol_comprador'] },       // todo sin RRHH + montos
  'demo.compras':     { nombre: 'Demo Grupo Compras',  gerenciaId: 'G-CS',  gerencia: 'Cadena de Suministros', grupos: ['Compras'] },             // todo sin RRHH + montos
  'demo.comercial':   { nombre: 'Demo Ger. Comercial', gerenciaId: 'G-COM', gerencia: 'Comercial',             grupos: ['rol_gerente_comercial'] }, // Comercial + Ventas
  'demo.solicitante': { nombre: 'Demo Solicitante',    gerenciaId: 'G-IND', gerencia: 'Industrial',            grupos: [] },                      // solo las propias
  'demo.solger':      { nombre: 'Demo Solo Gerencia',  gerenciaId: 'G-PV',  gerencia: 'PostVenta',             grupos: ['rol_comprador'] },       // todo, solo PostVenta
};
// En demo se suma demo.solger a la lista "solo gerencia" (las reglas reales no se tocan)
const reglasDemo = r => ({ ...r, usuariosSoloGerencia: [...r.usuariosSoloGerencia, 'demo.solger'] });

const DEPTOS = [
  { codigo: 'D10', nombre: 'MANTENIMIENTO', gid: 'G-IND', ger: 'Industrial' },
  { codigo: 'D11', nombre: 'PRODUCCION',    gid: 'G-IND', ger: 'Industrial' },
  { codigo: 'D23', nombre: 'RRHH',          gid: 'G-ADM', ger: 'RRHH, ADM Y SISTEMAS' },
  { codigo: 'D24', nombre: 'SISTEMAS',      gid: 'G-ADM', ger: 'RRHH, ADM Y SISTEMAS' },
  { codigo: 'D30', nombre: 'VENTAS',        gid: 'G-VEN', ger: 'Ventas' },
  { codigo: 'D31', nombre: 'MARKETING',     gid: 'G-COM', ger: 'Comercial' },
  { codigo: 'D40', nombre: 'SERVICE',       gid: 'G-PV',  ger: 'PostVenta' },
];
const SOLICITANTES = [['jlopez', 'Juan López'], ['adiaz', 'Ana Díaz'], ['pruiz', 'Pedro Ruiz'], ['demo.solicitante', 'Demo Solicitante']];

function generar(n = 1500) {
  let seed = 42;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const hoy = new Date();
  const fecha = diasAtras => {
    const d = new Date(hoy); d.setDate(d.getDate() - diasAtras);
    return d.toISOString().slice(0, 10);
  };

  const filas = [], meta = [];
  for (let i = 0; i < n; i++) {
    const dep = pick(DEPTOS);
    const dSc = Math.floor(rnd() * 360);
    const conOc = rnd() > 0.25;
    const recibido = conOc && rnd() > 0.4;
    const cant = Math.ceil(rnd() * 50);
    const precio = Math.round(rnd() * 500000) / 100;
    const urgente = rnd() > 0.85;
    const [solUsuario, solNombre] = pick(SOLICITANTES);
    const creador = rnd() > 0.9 ? 'demo.solicitante' : pick(['jperez', 'mgomez']);
    const v = {
      'SC': `SC-${String(1000 + Math.floor(i / 2)).padStart(6, '0')}`,
      'FECHA SC': fecha(dSc),
      'FECHA LIB SC': fecha(Math.max(dSc - 2, 0)),
      'COMPRADOR SC': pick(['jperez', 'mgomez', 'lrodriguez']),
      'ESTADO SC': pick(['Liberada', 'Liberada', 'Pendiente Liberacion', 'Cumplida']),
      'DESCRIPCION SC': pick(['Repuestos línea', 'Insumos oficina', 'Servicio externo', 'Herramientas', 'Capacitación']),
      'URGENTE': urgente ? 'SI' : 'NO',
      'CRITICIDAD': urgente ? pick(['ALTA', 'MEDIA']) : null,
      'JUSTIFICACION_CRITICIDAD': urgente ? 'Parada de línea' : null,
      'CODIGO SC': `ART-${Math.floor(rnd() * 9000 + 1000)}`,
      'DESCRIPCION CODIGO': pick(['RODAMIENTO 6204', 'TORNILLO M8', 'GUANTES NITRILO', 'TONER HP', 'CORREA A-42', 'CURSO SEGURIDAD']),
      'CANTIDAD SC': cant,
      'SALDADO SC': recibido ? 'SI' : 'NO',
      'SOLICITANTE': solNombre,
      'DEPTO SOLICITANTE': dep.nombre,
      'GERENCIA SOLICITANTE': dep.ger,
      'FECHA NECESIDAD': fecha(dSc - 30),
      'codigoproyecto': null, 'descripproyecto': null,
      'OC': conOc ? `OC-${String(5000 + i).padStart(6, '0')}` : null,
      'FECHA OC': conOc ? fecha(Math.max(dSc - 5, 0)) : null,
      'FECHA LIB OC': conOc ? fecha(Math.max(dSc - 7, 0)) : null,
      'ESTADO OC': conOc ? pick(['Liberada', 'Pendiente Liberacion Compras', 'Pendiente Liberacion Gerencia', 'Cumplida']) : null,
      'DIGITALIZADA': conOc ? pick(['SI', 'NO']) : 'NO',
      'COMPRADOR': conOc ? pick(['jperez', 'mgomez', 'lrodriguez']) : null,
      'PROVEEDOR': conOc ? pick(['RULEMANES SA', 'FERRETERIA NORTE', 'OFICINA TOTAL SRL', 'SERVICIOS IND. SA']) : null,
      'SWIFT PAGADO': null, 'SEPAIMPO': null,
      'MONEDA': conOc ? pick(['PESOS', 'PESOS', 'DOLARES']) : null,
      'COTIZACION': conOc ? 1 : null,
      'CANTIDAD OC': conOc ? cant : null,
      'SALDADO OC': recibido ? 'SI' : 'NO',
      'CANT OC VS SC': conOc ? 0 : cant,
      'PRECIO UNITARIO': conOc ? precio : null,
      'MONTO BONIFICACION': conOc ? 0 : null,
      'PRECIO TOTAL': conOc ? Math.round(precio * cant * 100) / 100 : null,
      'FECHA ENTREGA': conOc ? fecha(dSc - 20) : null,
      'CONDICION PAGO': conOc ? pick(['30 días FF', 'Contado', '60 días FF']) : null,
      'CLASIFICACION DE OC': conOc ? pick(['Productiva', 'No productiva']) : null,
      'FECHA LIB OC-COMPRAS': null, 'FECHA LIB OC-GERENCIA': null, 'FECHA LIB OC-DIRECCION': null,
      'FECHA RECEPCION': recibido ? fecha(Math.max(dSc - 25, 0)) : null,
      'CSC': recibido ? `CSC-${String(9000 + i).padStart(6, '0')}` : null,
      'FECHA CSC': recibido ? fecha(Math.max(dSc - 25, 0)) : null,
      'FECHA CSC CUMPLIDA': null,
      'ESTADO CSC': recibido ? 'Cumplida' : null,
      'CANTIDAD CSC': recibido ? cant : null,
      'CANT OC VS CSC': recibido ? 0 : (conOc ? cant : null),
      'CENTRO COSTOS': `${dep.codigo}-01`,
    };
    filas.push(COLUMNAS.map(c => v[c] ?? null));
    meta.push({
      solicitanteUsuario: solUsuario, creadorUsuario: creador,
      solGerenciaId: dep.gid, solGerenciaNombre: dep.ger,
      gerenciaScId: dep.gid, departamentoCodigo: dep.codigo,
    });
  }
  const columnas = COLUMNAS.map(nombre => ({
    nombre,
    tipo: NUMERICAS.has(nombre) ? 'num' : /^FECHA/.test(nombre) ? 'fecha' : 'texto',
  }));
  return { columnas, filas, meta };
}

module.exports = { USUARIOS, reglasDemo, generar };
