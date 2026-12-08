"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  usePagedQuery,
  useDebounced,
  TablePagination,
} from "@/lib/table-pagination";
import { useSession } from "@/lib/auth-client";
import { useState, useMemo } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Package,
  AlertTriangle,
  DollarSign,
  Tag,
  Barcode,
  Loader2,
} from "lucide-react";
import type { UserRole } from "@prisma/client";
import { useBranch } from "@/components/shell/branch-context";

interface Product {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string | null;
  costPrice?: number;
  salePrice: number;
  wholesalePrice?: number;
  minStock: number;
  maxStock: number;
  currentStock: number;
  imageUrl: string | null;
  active: boolean;
  allowNegative: boolean;
  categoryId: string | null;
  category: { id: string; name: string } | null;
  branchId: string | null;
}

interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  parentId: string | null;
  active: boolean;
  _count?: { products: number; children: number };
}

export function ProductsModule() {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role as UserRole;
  const canSeeCost = role !== "VENDEDOR";
  const canEdit = ["SUPER_ADMIN", "ADMIN", "ALMACENISTA"].includes(role);
  const { activeBranchId } = useBranch();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [editing, setEditing] = useState<Product | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const qc = useQueryClient();

  // Carga diferida: solo la página visible, con búsqueda debounced
  const {
    data: products,
    total,
    totalPages,
    page,
    pageSize,
    setPage,
    setPageSize,
    isLoading,
  } = usePagedQuery<Product>(
    ["products", debouncedSearch, categoryFilter, activeBranchId],
    (p, ps) => {
      const params = new URLSearchParams({ search: debouncedSearch });
      if (categoryFilter !== "all") params.set("categoryId", categoryFilter);
      if (activeBranchId) params.set("branchId", activeBranchId);
      void p;
      void ps; // page/pageSize las añade el hook
      return `/api/products?${params}`;
    },
    (raw) => raw as Product,
  );

  const { data: categories } = useQuery<Category[]>({
    queryKey: ["categories"],
    queryFn: async () => {
      const res = await fetch("/api/categories");
      if (!res.ok) return [];
      return res.json();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/products?id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Falha ao excluir");
      }
    },
    onSuccess: () => {
      toast.success("Produto desativado");
      qc.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const filtered = useMemo(() => {
    if (!products) return [];
    return products;
  }, [products]);

  function handleEdit(p: Product) {
    setEditing(p);
    setDialogOpen(true);
  }

  function handleNew() {
    setEditing(null);
    setDialogOpen(true);
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="flex flex-1 gap-2">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por SKU, código ou nome..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Categoria" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as categorias</SelectItem>
              {categories?.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {canEdit && (
          <Button
            onClick={handleNew}
            className="bg-br-green hover:bg-br-green-dark text-white"
          >
            <Plus className="w-4 h-4 mr-2" />
            Novo produto
          </Button>
        )}
      </div>

      {/* Stats */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MiniStat
          label="Total de produtos"
          value={String(total)}
          icon={<Package className="w-4 h-4" />}
          color="bg-br-green/15 text-br-green"
        />
        <MiniStat
          label="Estoque baixo"
          value={String(
            filtered.filter((p) => p.currentStock <= p.minStock).length,
          )}
          icon={<AlertTriangle className="w-4 h-4" />}
          color="bg-br-yellow/25 text-br-yellow-dark"
        />
        <MiniStat
          label="Estoque total"
          value={String(filtered.reduce((s, p) => s + p.currentStock, 0))}
          icon={<Barcode className="w-4 h-4" />}
          color="bg-br-blue/15 text-br-blue"
        />
        {canSeeCost && (
          <MiniStat
            label="Valor de custo"
            value={`R$ ${filtered.reduce((s, p) => s + (p.costPrice || 0) * p.currentStock, 0).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`}
            icon={<DollarSign className="w-4 h-4" />}
            color="bg-br-green-light/20 text-br-green-dark"
          />
        )}
      </div>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">
              <Package className="w-10 h-10 mx-auto mb-2 opacity-40" />
              Nenhum produto encontrado
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>SKU</TableHead>
                    <TableHead>Produto</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead className="text-right">Preço venda</TableHead>
                    {canSeeCost && (
                      <TableHead className="text-right">Custo</TableHead>
                    )}
                    {canSeeCost && (
                      <TableHead className="text-right">Atacado</TableHead>
                    )}
                    <TableHead className="text-center">Estoque</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                    {canEdit && (
                      <TableHead className="text-right">Ações</TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((p) => {
                    const lowStock = p.currentStock <= p.minStock;
                    return (
                      <TableRow
                        key={p.id}
                        className={!p.active ? "opacity-50" : ""}
                      >
                        <TableCell className="font-mono text-xs">
                          {p.sku}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{p.name}</div>
                          {p.barcode && (
                            <div className="text-xs text-muted-foreground">
                              {p.barcode}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          {p.category ? (
                            <Badge variant="outline" className="text-xs">
                              {p.category.name}
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              —
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-br-green">
                          R$ {p.salePrice.toFixed(2)}
                        </TableCell>
                        {canSeeCost && (
                          <TableCell className="text-right text-muted-foreground">
                            R$ {p.costPrice?.toFixed(2)}
                          </TableCell>
                        )}
                        {canSeeCost && (
                          <TableCell className="text-right text-muted-foreground">
                            R$ {p.wholesalePrice?.toFixed(2)}
                          </TableCell>
                        )}
                        <TableCell className="text-center">
                          <span
                            className={`font-bold ${lowStock ? "text-br-yellow-dark" : "text-foreground"}`}
                          >
                            {p.currentStock}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            /{p.minStock} mín
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          {p.active ? (
                            <Badge className="bg-br-green/15 text-br-green hover:bg-br-green/15">
                              Ativo
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Inativo</Badge>
                          )}
                        </TableCell>
                        {canEdit && (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => handleEdit(p)}
                                aria-label="Editar"
                              >
                                <Pencil className="w-4 h-4" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="text-destructive hover:text-destructive"
                                onClick={() => {
                                  if (confirm(`Desativar ${p.name}?`))
                                    deleteMutation.mutate(p.id);
                                }}
                                aria-label="Excluir"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <TablePagination
                page={page}
                pageSize={pageSize}
                totalPages={totalPages}
                total={total}
                onPage={setPage}
                onPageSize={setPageSize}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {canEdit && (
        <ProductDialog
          key={editing?.id || "new"}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          product={editing}
          categories={categories || []}
        />
      )}
    </div>
  );
}

function MiniStat({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  color: string;
}) {
  return (
    <Card>
      <CardContent className="p-4 flex items-center gap-3">
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center ${color}`}
        >
          {icon}
        </div>
        <div>
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="font-bold text-br-blue">{value}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function ProductDialog({
  open,
  onOpenChange,
  product,
  categories,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  product: Product | null;
  categories: Category[];
}) {
  const qc = useQueryClient();
  const { activeBranchId, userBranchId } = useBranch();
  const isEdit = !!product;

  const [form, setForm] = useState(() => ({
    sku: product?.sku || "",
    barcode: product?.barcode || "",
    name: product?.name || "",
    description: product?.description || "",
    costPrice: product?.costPrice || 0,
    salePrice: product?.salePrice || 0,
    wholesalePrice: product?.wholesalePrice || 0,
    minStock: product?.minStock || 0,
    maxStock: product?.maxStock || 0,
    currentStock: product?.currentStock || 0,
    categoryId: product?.categoryId || "",
    branchId: product?.branchId || "",
    active: product?.active ?? true,
    allowNegative: product?.allowNegative ?? false,
  }));

  const mutation = useMutation({
    mutationFn: async () => {
      const effectiveBranchId = isEdit
        ? form.branchId ||
          product?.branchId ||
          activeBranchId ||
          userBranchId ||
          null
        : form.branchId || activeBranchId || userBranchId || null;
      const payload = {
        ...form,
        categoryId: form.categoryId || null,
        branchId: effectiveBranchId,
      };
      if (isEdit) {
        const res = await fetch("/api/products", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: product!.id, ...payload }),
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error);
        }
      } else {
        const res = await fetch("/api/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error);
        }
      }
    },
    onSuccess: () => {
      toast.success(isEdit ? "Produto atualizado" : "Produto criado");
      qc.invalidateQueries({ queryKey: ["products"] });
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto scrollbar-thin">
        <DialogHeader>
          <DialogTitle className="text-br-blue">
            {isEdit ? "Editar produto" : "Novo produto"}
          </DialogTitle>
          <DialogDescription>Preencha os dados do produto</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>SKU *</Label>
              <Input
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                disabled={isEdit}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Código de barras</Label>
              <Input
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Nome *</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Descrição</Label>
            <Textarea
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
              rows={2}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1">
                <DollarSign className="w-3 h-3" /> Custo
              </Label>
              <Input
                type="number"
                step="0.01"
                value={form.costPrice}
                onChange={(e) =>
                  setForm({
                    ...form,
                    costPrice: parseFloat(e.target.value) || 0,
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1">
                <Tag className="w-3 h-3" /> Venda
              </Label>
              <Input
                type="number"
                step="0.01"
                value={form.salePrice}
                onChange={(e) =>
                  setForm({
                    ...form,
                    salePrice: parseFloat(e.target.value) || 0,
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Atacado</Label>
              <Input
                type="number"
                step="0.01"
                value={form.wholesalePrice}
                onChange={(e) =>
                  setForm({
                    ...form,
                    wholesalePrice: parseFloat(e.target.value) || 0,
                  })
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Estoque atual</Label>
              <Input
                type="number"
                value={form.currentStock}
                onChange={(e) =>
                  setForm({
                    ...form,
                    currentStock: parseInt(e.target.value) || 0,
                  })
                }
                disabled={isEdit}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Estoque mínimo</Label>
              <Input
                type="number"
                value={form.minStock}
                onChange={(e) =>
                  setForm({ ...form, minStock: parseInt(e.target.value) || 0 })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Estoque máximo</Label>
              <Input
                type="number"
                value={form.maxStock}
                onChange={(e) =>
                  setForm({ ...form, maxStock: parseInt(e.target.value) || 0 })
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Categoria</Label>
              <Select
                value={form.categoryId || "none"}
                onValueChange={(v) =>
                  setForm({ ...form, categoryId: v === "none" ? "" : v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sem categoria" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem categoria</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-4 pb-2">
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={form.active}
                  onCheckedChange={(v) => setForm({ ...form, active: v })}
                />
                Ativo
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={form.allowNegative}
                  onCheckedChange={(v) =>
                    setForm({ ...form, allowNegative: v })
                  }
                />
                Permitir negativo
              </label>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            className="bg-br-green hover:bg-br-green-dark text-white"
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending || !form.sku || !form.name}
          >
            {mutation.isPending
              ? "Salvando..."
              : isEdit
                ? "Salvar alterações"
                : "Criar produto"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
