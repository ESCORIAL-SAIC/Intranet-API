-- Módulo "Circuito de compras" — vistas guardadas por usuario del tablero.
-- Ejecutar manualmente contra la base ESCORIAL (schema web) antes de habilitar la solapa.
--
-- El tablero en sí es de solo lectura sobre el ERP (sql/circuito_compras.sql). Lo único que
-- guarda son las vistas de cada usuario (columnas, filtros, orden, agrupado), que antes vivían
-- en archivos JSON del tablero independiente (repo ngerez/Compras, data/vistas/).
--
-- usuario: usuario de la intranet en minúsculas (= ud_empleado.usuario_sistema).
-- vista:   la vista ya validada por modules/circuito-compras/lib/vistas.js.
-- inicial: a lo sumo una por usuario: el tablero abre con esa vista.
CREATE TABLE web.circuito_compras_vistas (
    usuario     varchar(100)  NOT NULL,
    nombre      varchar(60)   NOT NULL,
    vista       jsonb         NOT NULL,
    inicial     boolean       NOT NULL DEFAULT false,
    creado      timestamptz   NOT NULL DEFAULT now(),
    actualizado timestamptz   NOT NULL DEFAULT now(),
    PRIMARY KEY (usuario, nombre)
);

CREATE UNIQUE INDEX circuito_compras_vistas_inicial_uq
    ON web.circuito_compras_vistas (usuario) WHERE inicial;

-- Si la API se conecta con un rol distinto del dueño de la tabla:
-- GRANT SELECT, INSERT, UPDATE, DELETE ON web.circuito_compras_vistas TO <rol_api>;
