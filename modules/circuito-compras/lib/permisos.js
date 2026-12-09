// ============================================================
//  Permisos de lectura del tablero (lógica pura, sin BD)
//
//  Replica el script de la vista "Solicitudes de compra" del ERP.
//  Las reglas (listas de grupos/usuarios) están en lib/reglas-visibilidad.js.
//  Los tres filtros se suman (AND):
//   1. General: "ver todo" por grupo o usuario; si no, gerente comercial
//      (Comercial/Ventas), cramin (PostVenta) o solo las propias.
//   2. Confidencial: SC de solicitantes del depto D23 solo para grupos habilitados.
//      Solicitante sin departamento NO es confidencial (igual que el ERP).
//   3. Solo gerencia: ciertos usuarios ven solo las SC de su gerencia
//      (gerencia del solicitante o gerencia de la SC). Sin gerencia → nada.
//  Y por columnas (regla propia del tablero):
//   4. Montos: solo los grupos habilitados reciben las columnas de montos de la OC.
//
//  meta de cada fila: { solicitanteUsuario, creadorUsuario, solGerenciaId,
//                       solGerenciaNombre, gerenciaScId, departamentoCodigo }
// ============================================================

const norm = v => String(v == null ? '' : v).trim().toLowerCase();
const mismoId = (a, b) => a != null && b != null && String(a) === String(b);
const enLista = (valor, lista) => (lista || []).map(norm).includes(norm(valor));
const algunGrupo = (grupos, lista) => (grupos || []).some(g => enLista(g, lista));

/**
 * @param {object} perfil { usuario, gerenciaId, gerencia, grupos: string[] }
 * @param {object} reglas lib/reglas-visibilidad.js
 */
function resolverAlcance(perfil, reglas) {
  if (!perfil || !perfil.usuario) {
    return { general: 'nada', veMontos: false, veConfidencial: false, columnasOcultas: reglas.columnasMontos || [] };
  }
  const usuario = norm(perfil.usuario);
  const grupos = perfil.grupos || [];

  // 1. General
  let general, gerenciasNombre = null;
  const usuarioFiltro = norm((reglas.alias || {})[usuario] || usuario);
  if (algunGrupo(grupos, reglas.gruposVerTodo) || enLista(usuario, reglas.usuariosVerTodo)) {
    general = 'todo';
  } else {
    const grupo = Object.keys(reglas.porGrupo || {}).find(g => algunGrupo(grupos, [g]));
    const porUsuario = Object.keys(reglas.porUsuario || {}).find(u => norm(u) === usuarioFiltro);
    if (grupo) { general = 'gerencias'; gerenciasNombre = reglas.porGrupo[grupo]; }
    else if (porUsuario) { general = 'gerencias'; gerenciasNombre = reglas.porUsuario[porUsuario]; }
    else general = 'propias';
  }

  // 2. Confidencial
  const veConfidencial = algunGrupo(grupos, reglas.gruposVerConfidencial)
    && !enLista(usuario, reglas.usuariosSinConfidencial);

  // 3. Solo gerencia (falla cerrado: sin gerencia no coincide con nada)
  const soloGerencia = enLista(usuario, reglas.usuariosSoloGerencia);

  // 4. Montos: columnas que no se envían a quien no está en un grupo habilitado
  const veMontos = algunGrupo(grupos, reglas.gruposVerMontos);

  return {
    general,
    veMontos,
    columnasOcultas: veMontos ? [] : (reglas.columnasMontos || []),
    usuarioFiltro,
    gerenciasNombre,
    veConfidencial,
    soloGerencia,
    gerenciaId: perfil.gerenciaId ?? null,
    gerencia: perfil.gerencia ?? null,
    departamentoConfidencial: reglas.departamentoConfidencial,
  };
}

function puedeVer(meta, a) {
  // 1. General
  switch (a.general) {
    case 'todo': break;
    case 'gerencias':
      if (!enLista(meta.solGerenciaNombre, a.gerenciasNombre)) return false;
      break;
    case 'propias':
      if (norm(meta.solicitanteUsuario) !== a.usuarioFiltro && norm(meta.creadorUsuario) !== a.usuarioFiltro) return false;
      break;
    default:
      return false;
  }
  // 2. Confidencial
  if (!a.veConfidencial && meta.departamentoCodigo != null
      && norm(meta.departamentoCodigo) === norm(a.departamentoConfidencial)) return false;
  // 3. Solo gerencia
  if (a.soloGerencia && !(mismoId(meta.solGerenciaId, a.gerenciaId) || mismoId(meta.gerenciaScId, a.gerenciaId))) return false;
  return true;
}

/** Texto para mostrar en la barra superior */
function describirAlcance(a) {
  if (!a || a.general === 'nada') return 'Sin acceso';
  let t = a.general === 'todo' ? 'Todas las solicitudes'
    : a.general === 'gerencias' ? `Gerencias: ${a.gerenciasNombre.join(', ')}`
    : 'Mis solicitudes';
  if (a.soloGerencia) t += ` · solo ${a.gerencia || 'mi gerencia'}`;
  if (!a.veConfidencial) t += ' · sin conf.';
  if (!a.veMontos) t += ' · sin montos';
  return t;
}

/**
 * Índices de las columnas que el usuario puede recibir.
 * @param {{nombre: string}[]} columnas
 */
function columnasPermitidas(columnas, a) {
  // Falla cerrado: sin alcance válido, no se envía ninguna columna
  if (!a || !Array.isArray(a.columnasOcultas)) return [];
  const ocultas = a.columnasOcultas.map(norm);
  return columnas.map((c, i) => i).filter(i => !ocultas.includes(norm(columnas[i].nombre)));
}

module.exports = { resolverAlcance, puedeVer, describirAlcance, columnasPermitidas };
