'use client'

import { useState } from 'react'
import { signIn } from '@/lib/auth-client'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Loader2, Lock, Mail, ShoppingCart, BarChart3, Boxes, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'

export function LoginScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const router = useRouter()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await signIn('credentials', {
        email,
        password,
        redirect: false,
      })
      if (res?.error) {
        toast.error('Credenciais inválidas ou conta bloqueada')
      } else {
        toast.success('Login realizado com sucesso!')
        router.refresh()
        setTimeout(() => router.refresh(), 300)
      }
    } catch {
      toast.error('Erro ao fazer login')
    } finally {
      setLoading(false)
    }
  }

  async function handleSeed() {
    setSeeding(true)
    try {
      const res = await fetch('/api/seed', { method: 'POST' })
      const data = await res.json()
      if (data.ok) {
        toast.success('Dados iniciais criados! Senha: Dhrico2026!')
      } else {
        toast.error('Falha ao criar dados iniciais')
      }
    } catch {
      toast.error('Erro ao criar dados iniciais')
    } finally {
      setSeeding(false)
    }
  }

  function quickLogin(mail: string) {
    setEmail(mail)
    setPassword('Dhrico2026!')
  }

  return (
    <div className="h-screen flex overflow-hidden">
      {/* Lado esquerdo: Branding com bandeira do Brasil */}
      <div className="hidden lg:flex lg:w-1/2 bg-br-gradient relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute -top-20 -right-20 w-96 h-96 rounded-full bg-br-yellow blur-3xl" />
          <div className="absolute bottom-10 left-10 w-72 h-72 rounded-full bg-br-green-light blur-3xl" />
        </div>

        <div className="relative z-10 flex flex-col justify-between p-12 text-white w-full">
          <div className="flex items-center gap-3">
            <img
              src="/logo-dhrico.png"
              alt="DHRICO I & E"
              className="h-14 w-auto rounded-lg bg-white p-1.5 shadow-lg"
            />
            <div>
              <h1 className="text-2xl font-bold leading-tight">DHRICO SalesPro</h1>
              <p className="text-white/80 text-sm">DHRICO I & E — Brasil</p>
            </div>
          </div>

          <div className="space-y-6">
            <h2 className="text-4xl font-bold leading-tight">
              Gestão de vendas e estoque multiusuário, <span className="text-br-yellow">pensa em cada papel</span>.
            </h2>
            <p className="text-white/85 text-lg">
              Super Admin, Admin, Contador, Vendedor e Almacenista — cada um com o nível de acesso certo, no ritmo do seu negócio.
            </p>

            <div className="grid grid-cols-2 gap-4 pt-4">
              <div className="rounded-xl bg-white/10 backdrop-blur-sm p-4 border border-white/15">
                <BarChart3 className="w-6 h-6 text-br-yellow mb-2" />
                <div className="font-semibold">Dashboard por papel</div>
                <div className="text-sm text-white/70">KPIs e tendências com visibilidade controlada</div>
              </div>
              <div className="rounded-xl bg-white/10 backdrop-blur-sm p-4 border border-white/15">
                <Boxes className="w-6 h-6 text-br-yellow mb-2" />
                <div className="font-semibold">Inventário inteligente</div>
                <div className="text-sm text-white/70">Movimentos, alertas e stock mínimo</div>
              </div>
              <div className="rounded-xl bg-white/10 backdrop-blur-sm p-4 border border-white/15">
                <ShoppingCart className="w-6 h-6 text-br-yellow mb-2" />
                <div className="font-semibold">POS ágil</div>
                <div className="text-sm text-white/70">Venda rápida com PDF e impressão</div>
              </div>
              <div className="rounded-xl bg-white/10 backdrop-blur-sm p-4 border border-white/15">
                <ShieldCheck className="w-6 h-6 text-br-yellow mb-2" />
                <div className="font-semibold">Auditoria completa</div>
                <div className="text-sm text-white/70">IP, dispositivo, quem fez o quê</div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-white/60 text-xs">
            <div className="flex gap-1">
              <span className="w-6 h-2 rounded-l-full bg-br-green" />
              <span className="w-6 h-2 bg-br-yellow" />
              <span className="w-6 h-2 rounded-r-full bg-br-blue" />
            </div>
            <span>Orgulhosamente brasileiro</span>
          </div>
        </div>
      </div>

      {/* Lado direito: formulário */}
      <div className="flex-1 flex items-center justify-center p-6 bg-background overflow-y-auto scrollbar-thin">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden text-center">
            <img
              src="/logo-dhrico.png"
              alt="DHRICO I & E"
              className="h-16 w-auto mx-auto mb-3 rounded-lg bg-white p-1.5 shadow-md"
            />
            <h1 className="text-2xl font-bold text-br-blue">DHRICO SalesPro</h1>
            <p className="text-muted-foreground text-sm">DHRICO I & E — Brasil</p>
          </div>

          <Card className="border-border shadow-xl">
            <CardHeader>
              <CardTitle className="text-br-blue">Acessar o sistema</CardTitle>
              <CardDescription>Entre com suas credenciais para continuar</CardDescription>
            </CardHeader>
            <form onSubmit={handleSubmit}>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email">E-mail</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="seu@email.com.br"
                      className="pl-9"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      autoComplete="email"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Senha</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="password"
                      type="password"
                      placeholder="••••••••"
                      className="pl-9"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                    />
                  </div>
                </div>
              </CardContent>
              <CardFooter className="flex flex-col gap-3">
                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-br-green hover:bg-br-green-dark text-white font-semibold"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  {loading ? 'Entrando...' : 'Entrar'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSeed}
                  disabled={seeding}
                  className="w-full border-br-blue/30 text-br-blue hover:bg-br-blue/5"
                >
                  {seeding ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  {seeding ? 'Criando dados...' : 'Criar dados iniciais (demo)'}
                </Button>
              </CardFooter>
            </form>
          </Card>

          <Card className="bg-muted/40 border-dashed">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-br-blue">Contas de demonstração</CardTitle>
              <CardDescription className="text-xs">Senha para todas: Dhrico2026!</CardDescription>
            </CardHeader>
            <CardContent className="pt-0 space-y-1.5">
              {[
                { role: 'SUPER_ADMIN', email: 'superadmin@dhrico.com.br', color: 'bg-br-blue' },
                { role: 'ADMIN', email: 'admin@dhrico.com.br', color: 'bg-br-green' },
                { role: 'CONTADOR', email: 'contador@dhrico.com.br', color: 'bg-br-yellow-dark' },
                { role: 'VENDEDOR', email: 'vendedor@dhrico.com.br', color: 'bg-br-green-light' },
                { role: 'ALMACENISTA', email: 'almacenista@dhrico.com.br', color: 'bg-br-blue-light' },
              ].map((u) => (
                <button
                  key={u.email}
                  type="button"
                  onClick={() => quickLogin(u.email)}
                  className="w-full flex items-center gap-2 text-xs px-3 py-1.5 rounded-md hover:bg-background transition-colors text-left"
                >
                  <span className={`w-2 h-2 rounded-full ${u.color}`} />
                  <span className="font-mono text-muted-foreground">{u.email}</span>
                  <Badge variant="outline" className="ml-auto text-[10px]">{u.role}</Badge>
                </button>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
