// ============================================================
//  Reglas de visibilidad — COPIA del script de la vista
//  "Solicitudes de compra (cabecera)" del ERP Calipso.
//
//  Si cambian en el ERP, cambiarlas acá (y correr npm test).
//  Diferencias deliberadas con el ERP: marcadas con "DIFERENCIA CON EL ERP".
//  Usuarios en minúsculas; grupos y gerencias se comparan sin
//  distinguir mayúsculas.
// ============================================================

module.exports = {
  // ── 1. Visibilidad general ───────────────────────────────
  gruposVerTodo: [
    'rol_comprador',
    'Solicitud de compra - Ver todo',
    'rol_jefe_matriceria',
    'Solicitud de compra - Aprobador',
    'Compras',
    'administradores',
    'Tesoreria',
    'Contaduria',
    'Recepción',
    'rol_jefe_rrhh',
    'rol_solicitud_compra',
    'rol_sistemas',
    'rol_jefe_produccion_25demayo',
    'rol_jefe_expedicion',
    'rol_jefe_calidad',
    'rol_jefe_compras',
    'Rol_Gerencia_Cadena_de_Suministros',
    'rol_jefe_servicio_tecnico',
    'rol_jefe_mantenimiento_suipacha',
    'Rol_Jefe_Uet',
    'rol_jefe_marketing',
  ],
  usuariosVerTodo: [
    'psivori', 'pgonzalez', 'pben', 'lcarbonell', 'igracia', 'mmessana', 'dgarcia', 'aalberti',
    'nkrecul', 'pagonzalez', 'nzitelli', 'lpaiva', 'hguido', 'mbottinelli', 'ldandrea', 'drojas',
    'edelafuente', 'mfernandez', 'lilopez', 'acamara', 'fbrunetta', 'gsuarez', 'rportela',
    'adelpiero', 'jalarcon', 'sdamilo', 'anoya', 'lmontoya', 'rgalindo', 'hgarcia', 'ffortini', 'mpozzi',
  ],
  // Sin "ver todo": por grupo o usuario ven las SC cuyo SOLICITANTE es de estas gerencias
  porGrupo:   { rol_gerente_comercial: ['Comercial', 'Ventas'] },
  porUsuario: { cramin: ['PostVenta'] },
  // Usuario de prueba que filtra como otro
  alias: { test2: 'dbarja' },
  // El resto: solo las propias (solicitante o usuario que la cargó)

  // ── 2. Confidencial RRHH ─────────────────────────────────
  // SC de solicitantes de este departamento: solo las ven estos grupos
  departamentoConfidencial: 'D23',
  gruposVerConfidencial: [
    'rrhh',
    'rol_analista_rrhh',
    'rol_jefe_rrhh',
    'Aprobadores RRHH',
    'Contaduria',
    'Tesoreria',
    'rol_analista_tesoreria',
    'rol_comprador',     // compradores de Supply Chain; los de otras unidades se bloquean abajo
    'rol_jefe_compras',
    'rol_sistemas',
  ],
  usuariosSinConfidencial: [
    'dferrari', 'cgarini', 'cgarini2', 'rmontero',
    'lfernandez', 'rbalaguer',   // DIFERENCIA CON EL ERP (pedido 04/12/2026): Planificación, en rol_comprador
  ],

  // ── 3. Compradores de otra unidad de negocio ─────────────
  // Solo SC de su gerencia (la del solicitante o la de la SC). Sin gerencia → nada.
  usuariosSoloGerencia: ['dferrari', 'cgarini', 'cgarini2', 'rmontero', 'asantoro'],

  // ── 4. Montos de las OC (regla propia del tablero, no está en el ERP) ──
  // Solo estos grupos ven las columnas de montos; al resto no se le envían.
  gruposVerMontos: [
    'rol_comprador',
    'Compras',
    'rol_jefe_compras',
    'Rol_Gerencia_Cadena_de_Suministros',
  ],
  columnasMontos: [
    'PRECIO UNITARIO',
    'MONTO BONIFICACION',
    'PRECIO TOTAL',
    'MONEDA',
    'COTIZACION',
    'CONDICION PAGO',
    'SWIFT PAGADO',
    'SEPAIMPO',
  ],
};
