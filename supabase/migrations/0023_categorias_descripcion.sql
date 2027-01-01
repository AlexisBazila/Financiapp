-- Qué incluye cada categoría (ej. "oliva, coco, Fritolim, Hellmanns, sal, jugo de limón"), como ayuda
-- para elegirla al cargar: se muestra en la lista y el buscador de categorías también busca ahí.

alter table public.categorias
  add column descripcion text not null default '' check (char_length(descripcion) <= 300);
