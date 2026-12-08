'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/lib/auth-client'
import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from 'sonner'
import { Plus, Pencil, Trash2, FolderTree, ArrowRight, Power, PowerOff } from 'lucide-react'

interface Category {
  id: string
  name: string
  slug: string
  description: string | null
  parentId: string | null
  active: boolean
  parent?: { id: string; name: string } | null
  _count?: { products: number; children: number }
}

export function CategoriesModule() {
  const qc = useQueryClient()
  const { data: session } = useSession()
  const isSuperAdmin = (session?.user as any)?.role === 'SUPER_ADMIN'
  const [editing, setEditing] = useState<Category | null>(null)
  const [open, setOpen] = useState(false)

  const { data: categories, isLoading } = useQuery<Category[]>({
    queryKey: ['categories'],
    queryFn: async () => {
      const res = await fetch('/api/categories')
      if (!res.ok) throw new Error('Falha ao carregar categorias')
      return res.json()
    },
  })

  const toggleMutation = useMutation({
    mutationFn: async ({ id, activate }: { id: string; activate: boolean }) => {
      const action = activate ? 'activate' : 'deactivate'
      const res = await fetch(`/api/categories?id=${id}&action=${action}`, { method: 'DELETE' })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error)
      }
    },
    onSuccess: (_d, vars) => {
      toast.success(vars.activate ? 'Categoria ativada' : 'Categoria desativada')
      qc.invalidateQueries({ queryKey: ['categories'] })
    },
    onError: (e: any) => toast.error(e.message),
  })

  const softDeleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/categories?id=${id}`, { method: 'DELETE' })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error)
      }
    },
    onSuccess: () => {
      toast.success('Categoria desativada')
      qc.invalidateQueries({ queryKey: ['categories'] })
    },
    onError: (e: any) => toast.error(e.message),
  })

  const hardDeleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/categories?id=${id}&hard=true`, { method: 'DELETE' })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error)
      }
    },
    onSuccess: () => {
      toast.success('Categoria excluída definitivamente')
      qc.invalidateQueries({ queryKey: ['categories'] })
    },
    onError: (e: any) => toast.error(e.message),
  })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Categorias e subcategorias do catálogo. Use ativar/desativar para preservar histórico.</p>
        <Button onClick={() => { setEditing(null); setOpen(true) }} className="bg-br-green hover:bg-br-green-dark text-white">
          <Plus className="w-4 h-4 mr-2" /> Nova categoria
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-40" />)
        ) : (
          categories?.map((c) => (
            <Card key={c.id} className={!c.active ? 'opacity-60 border-dashed' : 'card-hover'}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between mb-2">
                  <div className="w-9 h-9 rounded-lg bg-br-green/15 flex items-center justify-center text-br-green">
                    <FolderTree className="w-4.5 h-4.5" />
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge variant="outline" className="text-xs">{c._count?.products || 0} produtos</Badge>
                    {c.active ? (
                      <Badge className="text-[10px] bg-br-green/15 text-br-green hover:bg-br-green/15">Ativa</Badge>
                    ) : (
                      <Badge variant="secondary" className="text-[10px]">Inativa</Badge>
                    )}
                  </div>
                </div>
                <h3 className="font-semibold text-br-blue">{c.name}</h3>
                <p className="text-xs text-muted-foreground font-mono mb-1">{c.slug}</p>
                {c.description && <p className="text-xs text-muted-foreground line-clamp-2">{c.description}</p>}
                {c.parent && (
                  <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                    <ArrowRight className="w-3 h-3" /> {c.parent.name}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-1">
                  <Button
                    size="sm" variant="outline" className="h-7 text-xs"
                    onClick={() => { setEditing(c); setOpen(true) }}
                  >
                    <Pencil className="w-3 h-3 mr-1" /> Editar
                  </Button>
                  {c.active ? (
                    <Button
                      size="sm" variant="ghost" className="h-7 text-xs text-br-yellow-dark"
                      title="Desativar"
                      onClick={() => toggleMutation.mutate({ id: c.id, activate: false })}
                    >
                      <PowerOff className="w-3 h-3" />
                    </Button>
                  ) : (
                    <Button
                      size="sm" variant="ghost" className="h-7 text-xs text-br-green"
                      title="Ativar"
                      onClick={() => toggleMutation.mutate({ id: c.id, activate: true })}
                    >
                      <Power className="w-3 h-3" />
                    </Button>
                  )}
                  <Button
                    size="sm" variant="ghost" className="h-7 text-xs text-destructive"
                    title="Desativar (soft delete)"
                    onClick={() => { if (confirm(`Desativar ${c.name}?`)) softDeleteMutation.mutate(c.id) }}
                  >
                    <Trash2 className="w-3 h-3" />
                  </Button>
                  {isSuperAdmin && (
                    <Button
                      size="sm" variant="ghost" className="h-7 text-xs text-destructive hover:bg-destructive/10"
                      title="Excluir definitivamente (Super Admin)"
                      onClick={() => {
                        if (confirm(`EXCLUIR DEFINITIVAMENTE ${c.name}?\n\nEsta ação é irreversível. Só é possível se a categoria não tiver produtos ou subcategorias associadas.`)) {
                          hardDeleteMutation.mutate(c.id)
                        }
                      }}
                    >
                      <Trash2 className="w-3 h-3 text-red-700" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <CategoryDialog key={editing?.id || 'new'} open={open} onOpenChange={setOpen} category={editing} categories={categories || []} />
    </div>
  )
}

function CategoryDialog({
  open, onOpenChange, category, categories,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  category: Category | null
  categories: Category[]
}) {
  const qc = useQueryClient()
  const isEdit = !!category
  const [form, setForm] = useState(() => ({
    name: category?.name || '',
    slug: category?.slug || '',
    description: category?.description || '',
    parentId: category?.parentId || '',
    active: category?.active ?? true,
  }))

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = { ...form, parentId: form.parentId || null }
      const url = isEdit ? '/api/categories' : '/api/categories'
      const method = isEdit ? 'PUT' : 'POST'
      const body = isEdit ? { id: category!.id, ...payload } : payload
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Categoria atualizada' : 'Categoria criada')
      qc.invalidateQueries({ queryKey: ['categories'] })
      onOpenChange(false)
    },
    onError: (e: any) => toast.error(e.message),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-br-blue">{isEdit ? 'Editar categoria' : 'Nova categoria'}</DialogTitle>
          <DialogDescription>{isEdit ? 'Atualize os dados da categoria' : 'Crie uma nova categoria ou subcategoria'}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1.5">
            <Label>Nome *</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Slug (vazio para auto-gerar)</Label>
            <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="auto-gerado" />
          </div>
          <div className="space-y-1.5">
            <Label>Categoria pai (opcional)</Label>
            <Select value={form.parentId || 'none'} onValueChange={(v) => setForm({ ...form, parentId: v === 'none' ? '' : v })}>
              <SelectTrigger><SelectValue placeholder="Categoria raiz" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Categoria raiz</SelectItem>
                {categories.filter((c) => c.id !== category?.id).map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Descrição</Label>
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button className="bg-br-green hover:bg-br-green-dark text-white" disabled={!form.name || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Salvando...' : isEdit ? 'Salvar' : 'Criar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
