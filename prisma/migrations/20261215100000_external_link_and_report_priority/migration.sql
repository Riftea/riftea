-- Contenido entregado por link externo (Mega, MediaFire, Drive…)
ALTER TABLE "products" ADD COLUMN "external_url" TEXT;

-- Prioridad de los mensajes de ayuda: la clasifica un admin
ALTER TABLE "reports" ADD COLUMN "priority" TEXT NOT NULL DEFAULT 'NORMAL';
