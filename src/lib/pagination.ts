/**
 * Paginación server-side para las rutas GET de la API.
 *
 * Modo dual:
 *  - Sin ?page=  → comportamiento legacy: devuelve un array (compatibilidad con la suite)
 *  - Con ?page=N → devuelve el envelope { data, total, page, pageSize, totalPages }
 *    y la consulta usa skip/take para no cargar todos los datos de golpe.
 */
export interface PageParams {
  page: number
  pageSize: number
  skip: number
  take: number
}

export function parsePagination(url: URL): PageParams | null {
  const pageRaw = parseInt(url.searchParams.get('page') || '', 10)
  if (!Number.isFinite(pageRaw) || pageRaw < 1) return null
  const pageSizeRaw = parseInt(url.searchParams.get('pageSize') || '20', 10)
  const pageSize = Math.min(Math.max(Number.isFinite(pageSizeRaw) ? pageSizeRaw : 20, 1), 100)
  const page = pageRaw
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize }
}

export function paginated<T>(data: T[], total: number, p: PageParams) {
  return {
    data,
    total,
    page: p.page,
    pageSize: p.pageSize,
    totalPages: Math.max(1, Math.ceil(total / p.pageSize)),
  }
}

/** Página efectiva para el cliente: si pide más allá del final, devuelve la última. */
export function clampPage(page: number, totalPages: number): number {
  return Math.max(1, Math.min(page, totalPages))
}
