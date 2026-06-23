---
name: agent-orchestration
description: Framework, taxonomy, and protocols for AI agent orchestration in the Cafeteria QR system.
---

> RESTRICTED — INTERNAL USE ONLY Sistema de Cafetería QR AI Agent Orchestration Framework agents.md  ·  Versión 2.0.0

> Este documento es propiedad de la organización. Prohibida su distribución sin autorización expresa.

# 1. Propósito y Alcance
Este documento establece el marco normativo y operativo para la orquestación de agentes de inteligencia artificial en el Sistema de Cafetería QR. Define qué modelo utilizar, cuándo hacerlo, cómo responder ante fallos y cómo mantener este estándar actualizado.
Aplica a: todos los módulos activos del sistema (Backend, Frontend, Base de Datos, QA, Documentación).
Queda fuera del alcance: integraciones de terceros no gestionadas por este equipo, decisiones de infraestructura de hosting y configuraciones de entornos de CI/CD externos.

> ⚠  Importante:  Cualquier modificación estructural a este documento debe ser aprobada por el Engineering Lead y registrada en el historial de cambios (Sección 7).

# 2. Taxonomía de Agentes y Niveles de Capacidad
Los modelos se clasifican en dos tiers funcionales. La asignación de tiers es independiente del proveedor: si se migra de proveedor, los criterios de tier permanecen; solo cambia el modelo asignado a cada tier en la Sección 6 (Configuración de Proveedores).

## TIER 1 — Razonamiento Complejo (Pro)
Reservado para tareas que implican riesgo sistémico o requieren inferencia multi-archivo simultánea.
Diseño o refactorización de arquitectura del sistema.
Cambios de lógica que afecten simultáneamente Backend (WebSockets / Express) y Frontend (React).
Resolución de race conditions, problemas de estado o bugs de sincronización en WebSockets.
Diagnóstico de fallos aleatorios en pruebas E2E multi-usuario con análisis de logs complejos.
Planificación de esquema de base de datos con relaciones complejas o migraciones.
Tareas que requieran contexto simultáneo de más de cinco archivos.

## TIER 2 — Velocidad y Eficiencia (Flash)
Para tareas acotadas, predecibles y de bajo riesgo sistémico.
Implementación de estilos CSS (Glassmorphism, hover effects, responsive).
Creación de componentes frontend simples sin gestión de estado global.
Creación o edición de archivos de configuración (.gitignore, package.json, vite.config).
Generación o expansión de datos de prueba (fixtures, menú de cafetería).
Redacción de documentación técnica, comentarios y guías paso a paso.
Endpoints REST estáticos o middlewares simples en Express.
Tareas rutinarias de Git: mensajes de commit, creación de tags, changelogs.
Creación de scripts de simulación de carga o pruebas unitarias repetitivas.

# 3. Matriz de Decisiones por Módulo
La tabla siguiente es la referencia operativa principal. En caso de duda sobre el tier correcto, aplicar el principio de conservadurismo: escalar a Tier 1.

| Módulo / Componente | Tipo de Tarea | Tier | Justificación |
| --- | --- | --- | --- |
| Backend (server.js) | Flujo de estado WebSockets (mesas y pedidos) | TIER 1 | Sincronización exacta requerida. Un error puede corromper el estado de múltiples clientes en tiempo real. |
| Backend (server.js) | Nuevo endpoint REST estático o middleware simple | TIER 2 | Tarea directa y predecible de Express. Cambio aislado sin dependencias de estado global. |
| Frontend (frontend/) | Refactorización de gestión de estado global (Context / Redux) | TIER 1 | Alta probabilidad de ruptura de flujos si no se planea correctamente. |
| Frontend (frontend/) | Estilos, animaciones, iconos Lucide o ajustes visuales | TIER 2 | Cambios aislados de presentación. Bajo riesgo sistémico. |
| Base de Datos | Diseño de esquema o migraciones con relaciones complejas | TIER 1 | Impacto irreversible si se ejecuta incorrectamente en producción. |
| Base de Datos | Inserción de datos de prueba o fixtures | TIER 2 | Código repetitivo y estructurado, sin lógica de negocio. |
| QA / Pruebas | Diagnóstico de fallos E2E multi-usuario con análisis de logs | TIER 1 | Requiere correlación temporal entre múltiples trazas y eventos concurrentes. |
| QA / Pruebas | Scripts de carga o pruebas unitarias simples | TIER 2 | Código estructurado y repetitivo. |
| Documentación | Actualización de Memoria Técnica o agents.md | TIER 2 | Procesamiento de texto con estructura estándar. |

# 4. Protocolo Operativo del Agente
El agente ejecutor debe seguir este protocolo ante cada tarea recibida, en el orden indicado.

## 4.1 Evaluación Inicial
Clasificar la tarea — Determinar si la tarea es Tier 1 o Tier 2 consultando la Sección 3.
Verificar el modelo activo — Confirmar que el tier del modelo en uso coincide con el tier requerido por la tarea.
Ejecutar o escalar — Si hay coincidencia, ejecutar. Si no, aplicar el protocolo de auto-selección (Sección 4.2).
Monitorear complejidad en ejecución — Si una tarea Tier 2 escala en complejidad durante la ejecución, aplicar el protocolo de escalamiento (Sección 4.3).

## 4.2 Protocolo de Auto-selección
> Tier 1 requerido, modelo Flash activo:  Detener la ejecución. Notificar al usuario con el mensaje: [ESCALAMIENTO REQUERIDO] Esta tarea requiere Tier 1. Recomiendo cambiar al modelo Pro antes de continuar para evitar errores de lógica compleja. Esperar confirmación antes de proceder.

> Tier 2 requerido, modelo Pro activo:  Ejecutar la tarea. Mantener respuestas ultra-concisas para maximizar eficiencia. No es necesario notificar al usuario salvo que la tarea parezca mal clasificada.

## 4.3 Protocolo de Escalamiento en Ejecución
Si durante la ejecución de una tarea clasificada como Tier 2 el agente identifica que la complejidad supera el umbral Tier 2 (ejemplo: un ajuste de estilos que revela un problema de estado en WebSockets), debe:
Pausar la ejecución al finalizar el paso actual.
Notificar al usuario con el mensaje: [COMPLEJIDAD ESCALADA] La tarea derivó en un problema de Tier 1. Recomiendo continuar en modelo Pro.
No completar la sección Tier 1 sin autorización explícita del usuario.

## 4.4 Protocolo de Fallback por Indisponibilidad de Modelo
> Modelo Tier 1 no disponible:  Notificar al usuario. No ejecutar tareas Tier 1 con un modelo Tier 2 como sustituto. Documentar la incidencia en el log de sesión.

Si el modelo Tier 2 no está disponible, el modelo Tier 1 puede ejecutar sus tareas pero debe hacerlo con respuestas concisas y sin expandir el alcance de la tarea.

# 5. Gobierno del Documento

## 5.1 Ownership y Responsabilidades
| Rol | Responsabilidad | Acción requerida |
| --- | --- | --- |
| Engineering Lead | Owner del documento | Aprobación de cambios estructurales. Revisión trimestral. |
| Tech Lead / Arquitecto | Mantenimiento de contenido | Actualizar cuando se agregue tecnología o cambie estructura de comunicación. |
| Agente (cualquier tier) | Adherencia operativa | Seguir los protocolos. Sugerir actualizaciones cuando detecte inconsistencias. |
| QA Lead | Validación | Verificar que los criterios de tier sean coherentes con los resultados observados en pruebas. |

## 5.2 Ciclo de Revisión
Revisión ordinaria: trimestral (próxima: Septiembre 2026).
Revisión extraordinaria: obligatoria ante cambio de proveedor de modelo, incorporación de nueva tecnología core al sistema, o incidente de producción relacionado con clasificación incorrecta de tier.
Toda revisión debe actualizar la Sección 7 (Historial de Cambios) antes de publicar la nueva versión.

## 5.3 Criterio de Deprecación
Un tier o regla se considera candidata a deprecación cuando:
Ha quedado sin casos de uso activos por dos ciclos de revisión consecutivos.
El Engineering Lead y el Tech Lead están de acuerdo en que el criterio ya no aplica al estado actual del sistema.

# 6. Configuración de Proveedores de Modelos
Esta sección desacopla los tiers de los modelos concretos. Si se migra de proveedor, solo se actualiza esta sección; el resto del documento permanece vigente.

| Tier | Proveedor actual | Modelo asignado | Notas |
| --- | --- | --- | --- |
| TIER 1 | Google DeepMind | Gemini Pro (latest) | Revisar si nueva versión disponible en cada ciclo. |
| TIER 2 | Google DeepMind | Gemini Flash (latest) | Priorizar versión con mayor ventana de contexto disponible. |

# 7. Historial de Cambios

| Versión | Fecha | Autor | Descripción del cambio | Estado |
| --- | --- | --- | --- | --- |
| 1.0.0 | Inicio del proyecto | Engineering Lead | Versión inicial del documento. Definición de tiers Tier 1 / Tier 2 y matriz básica. | DEPRECADO |
| 2.0.0 | Junio 2026 | Engineering Lead | Refactorización completa: desacoplamiento de proveedores, protocolos de escalamiento y fallback, gobierno de documento, historial de cambios. | ACTIVO |

# 8. Glosario

| Término | Definición |
| --- | --- |
| Agente | Instancia de un modelo de lenguaje (LLM) configurado para ejecutar tareas en el contexto del proyecto. |
| Tier | Nivel funcional que agrupa modelos con capacidades similares para un tipo de tarea. Independiente del proveedor. |
| Escalamiento | Acción de cambiar a un modelo de mayor capacidad cuando la complejidad de una tarea supera el tier asignado. |
| Fallback | Protocolo de contingencia activado cuando el modelo requerido no está disponible. |
| Scope | Conjunto de módulos, componentes y responsabilidades cubiertas por este documento. |
| Race condition | Fallo de sincronización en el que el resultado de una operación depende del orden de ejecución de procesos concurrentes. |
| E2E | End-to-End: pruebas que simulan el flujo completo del sistema desde la interfaz del usuario hasta la base de datos. |
| Owner | Responsable último de la vigencia, exactitud y aprobación de cambios en este documento. |

> 📋  Mantenimiento del documento:  Si en el transcurso de cualquier sesión de desarrollo se agrega una nueva tecnología core, se modifica la arquitectura de comunicación o se detecta que una regla de tier produce clasificaciones incorrectas, el agente debe notificarlo al Engineering Lead para actualizar este documento antes del siguiente merge a la rama principal.
