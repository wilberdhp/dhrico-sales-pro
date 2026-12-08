"use client";

/**
 * Infraestructura de carga diferida (lazy) para las tablas:
 *  - usePagedQuery: useQuery paginado server-side que conserva los datos de la
 *    página anterior mientras carga la siguiente (transición sin parpadeo)
 *  - useDebounced: retrasa el filtro de búsqueda para no consultar por tecla
 *  - TablePagination: controles de página + selector de tamaño
 */
import { useEffect, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface PagedResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function useDebounced(value: string, delay = 350): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/**
 * useQuery paginado server-side. `buildUrl(page, pageSize)` debe devolver la URL
 * con todos los filtros (el hook añade &page=&pageSize=). Normaliza el envelope
 * {data,total,...} de la API y también un array legacy.
 */
export function usePagedQuery<T>(
  key: readonly unknown[],
  buildUrl: (page: number, pageSize: number) => string,
  map: (raw: any) => T,
) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const query = useQuery({
    queryKey: [...key, page, pageSize],
    queryFn: async (): Promise<PagedResult<T>> => {
      const url = new URL(buildUrl(page, pageSize), window.location.origin);
      url.searchParams.set("page", String(page));
      url.searchParams.set("pageSize", String(pageSize));
      const res = await fetch(url.toString());
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Erro ao carregar dados");
      }
      const json = await res.json();
      if (Array.isArray(json)) {
        return {
          data: json.map(map),
          total: json.length,
          page: 1,
          pageSize: json.length,
          totalPages: 1,
        };
      }
      return {
        data: (json.data ?? []).map(map),
        total: json.total ?? 0,
        page: json.page ?? 1,
        pageSize: json.pageSize ?? 20,
        totalPages: json.totalPages ?? 1,
      };
    },
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  return {
    data: query.data?.data ?? ([] as T[]),
    total: query.data?.total ?? 0,
    totalPages: query.data?.totalPages ?? 1,
    page,
    pageSize,
    setPage,
    setPageSize,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
  };
}

export function TablePagination({
  page,
  pageSize,
  totalPages,
  total,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  totalPages: number;
  total: number;
  onPage: (p: number) => void;
  onPageSize: (s: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-2 text-sm text-muted-foreground">
      <div className="flex items-center gap-2">
        <span>
          {total} registro{total === 1 ? "" : "s"}
        </span>
        <select
          className="rounded-md border bg-background px-2 py-1 text-xs"
          value={pageSize}
          onChange={(e) => {
            onPageSize(Number(e.target.value));
            onPage(1);
          }}
          aria-label="Tamaño de página"
        >
          {[10, 20, 50, 100].map((s) => (
            <option key={s} value={s}>
              {s} / página
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPage(1)}
          disabled={page <= 1}
          aria-label="Primera página"
        >
          «
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          aria-label="Anterior"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="min-w-22.5 text-center text-xs">
          Página {page} de {Math.max(totalPages, 1)}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPage(page + 1)}
          disabled={page >= totalPages}
          aria-label="Siguiente"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPage(totalPages)}
          disabled={page >= totalPages}
          aria-label="Última página"
        >
          »
        </Button>
      </div>
    </div>
  );
}
