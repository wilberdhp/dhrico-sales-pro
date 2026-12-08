'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from 'sonner'
import { Building2, Save, Shield, Clock, Lock } from 'lucide-react'

export function SettingsModule() {
  const { data, isLoading } = useQuery<any>({
    queryKey: ['settings'],
    queryFn: async () => {
      const res = await fetch('/api/settings')
      if (!res.ok) return null
      return res.json()
    },
  })

  if (isLoading || !data) {
    return <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-48" />)}</div>
  }

  return <SettingsForm initial={data} />
}

function SettingsForm({ initial }: { initial: any }) {
  const qc = useQueryClient()
  const [form, setForm] = useState<any>(initial)

  const mutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error)
    },
    onSuccess: () => {
      toast.success('Configurações salvas')
      qc.invalidateQueries({ queryKey: ['settings'] })
    },
    onError: (e: any) => toast.error(e.message),
  })

  return (
    <div className="space-y-4 max-w-4xl">
      {/* Dados da empresa */}
      <Card>
        <CardHeader>
          <CardTitle className="text-br-blue flex items-center gap-2">
            <Building2 className="w-5 h-5 text-br-green" /> Dados da empresa
          </CardTitle>
          <CardDescription>Informações que aparecem em faturas e relatórios</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Nome comercial</Label>
            <Input value={form.companyName || ''} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Razão social</Label>
            <Input value={form.legalName || ''} onChange={(e) => setForm({ ...form, legalName: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>CNPJ / NIT</Label>
            <Input value={form.taxId || ''} onChange={(e) => setForm({ ...form, taxId: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Prefixo de factura</Label>
            <Input value={form.invoicePrefix || ''} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })} maxLength={5} />
          </div>
          <div className="space-y-1.5">
            <Label>Moeda (código)</Label>
            <Input value={form.currency || ''} onChange={(e) => setForm({ ...form, currency: e.target.value })} maxLength={5} />
          </div>
          <div className="space-y-1.5">
            <Label>Símbolo da moeda</Label>
            <Input value={form.currencySymbol || ''} onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })} maxLength={3} />
          </div>
          <div className="space-y-1.5">
            <Label>Imposto padrão (%)</Label>
            <Input
              type="number" step="0.01"
              value={form.defaultTaxPct ?? 0}
              onChange={(e) => setForm({ ...form, defaultTaxPct: parseFloat(e.target.value) || 0 })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>URL do logotipo</Label>
            <Input value={form.logoUrl || ''} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} placeholder="https://..." />
          </div>
        </CardContent>
      </Card>

      {/* Restrições operacionais */}
      <Card>
        <CardHeader>
          <CardTitle className="text-br-blue flex items-center gap-2">
            <Shield className="w-5 h-5 text-br-green" /> Regras operacionais
          </CardTitle>
          <CardDescription>Controle de estoque e segurança</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-start justify-between gap-3 cursor-pointer">
            <div>
              <div className="font-medium text-sm">Permitir estoque negativo</div>
              <p className="text-xs text-muted-foreground">Permite vender mesmo sem estoque suficiente (gera alerta de reposição).</p>
            </div>
            <Switch checked={!!form.allowNegativeStock} onCheckedChange={(v) => setForm({ ...form, allowNegativeStock: v })} />
          </label>
          <Separator />
          <label className="flex items-start justify-between gap-3 cursor-pointer">
            <div>
              <div className="font-medium text-sm">Forçar horário laboral</div>
              <p className="text-xs text-muted-foreground">Bloqueia o POS para vendedores fora do horário configurado.</p>
            </div>
            <Switch checked={!!form.enforceWorkHours} onCheckedChange={(v) => setForm({ ...form, enforceWorkHours: v })} />
          </label>
          {form.enforceWorkHours && (
            <div className="grid grid-cols-2 gap-3 pl-1">
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1"><Clock className="w-3 h-3" /> Início</Label>
                <Input type="time" value={form.workStart || ''} onChange={(e) => setForm({ ...form, workStart: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1"><Clock className="w-3 h-3" /> Fim</Label>
                <Input type="time" value={form.workEnd || ''} onChange={(e) => setForm({ ...form, workEnd: e.target.value })} />
              </div>
            </div>
          )}
          <Separator />
          <label className="flex items-start justify-between gap-3 cursor-pointer">
            <div>
              <div className="font-medium text-sm">Exigir aprovação manual de novas contas</div>
              <p className="text-xs text-muted-foreground">Novos usuários só entram após aprovação de um administrador.</p>
            </div>
            <Switch checked={!!form.requireApproval} onCheckedChange={(v) => setForm({ ...form, requireApproval: v })} />
          </label>
          <Separator />
          <label className="flex items-start justify-between gap-3 cursor-pointer">
            <div>
              <div className="font-medium text-sm">Alertas de estoque baixo</div>
              <p className="text-xs text-muted-foreground">Mostra alertas no dashboard para produtos abaixo do mínimo.</p>
            </div>
            <Switch checked={!!form.lowStockAlerts} onCheckedChange={(v) => setForm({ ...form, lowStockAlerts: v })} />
          </label>
        </CardContent>
      </Card>

      {/* Segurança de login */}
      <Card>
        <CardHeader>
          <CardTitle className="text-br-blue flex items-center gap-2">
            <Lock className="w-5 h-5 text-br-green" /> Segurança de login
          </CardTitle>
          <CardDescription>Política de tentativas e bloqueio</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Tentativas máximas antes do bloqueio</Label>
            <Input
              type="number" min="1" max="20"
              value={form.maxLoginAttempts ?? 5}
              onChange={(e) => setForm({ ...form, maxLoginAttempts: parseInt(e.target.value) || 5 })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Duração do bloqueio (minutos)</Label>
            <Input
              type="number" min="1" max="1440"
              value={form.lockMinutes ?? 15}
              onChange={(e) => setForm({ ...form, lockMinutes: parseInt(e.target.value) || 15 })}
            />
          </div>
        </CardContent>
      </Card>

      <div className="sticky bottom-0 flex justify-end gap-2 py-3 bg-background/95 backdrop-blur border-t border-border">
        <Button variant="outline" onClick={() => setForm(initial)}>Descartar</Button>
        <Button className="bg-br-green hover:bg-br-green-dark text-white" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          <Save className="w-4 h-4 mr-2" />
          {mutation.isPending ? 'Salvando...' : 'Salvar configurações'}
        </Button>
      </div>
    </div>
  )
}
