import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import AppLayout from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Copy, Loader2, Plus, RefreshCw, Trash2, UserRoundPlus } from "lucide-react";
import { useNavigate } from "react-router-dom";

type Series = "A" | "B" | "C";
interface TeamDraft {
  team_name: string;
  cartola_team_id: string;
  serie: Series;
}
interface AccountOption {
  user_id: string;
  email: string;
  cartoleiro_name: string;
  team_name: string;
}
interface Invite {
  id: string;
  status: "awaiting" | "expired" | "superseded" | "revoked" | "used";
  expires_at: string;
  created_at: string;
}
interface TeamRecord {
  id: string;
  team_name_snapshot: string;
  cartola_team_record_id: string;
  cartola_team_id: string | null;
  serie: Series;
}
interface ManagerSeason {
  id: string;
  season: number;
  status: "pending" | "registered" | "closed";
  teams: TeamRecord[];
  invites: Invite[];
}
interface ManagerRecord {
  id: string;
  display_name: string;
  auth_user_id: string | null;
  seasons: ManagerSeason[];
}

const emptyTeam = (): TeamDraft => ({ team_name: "", cartola_team_id: "", serie: "A" });
const statusLabel: Record<Invite["status"], string> = {
  awaiting: "Aguardando",
  expired: "Expirado",
  superseded: "Substituído",
  revoked: "Revogado",
  used: "Utilizado",
};

const AdminManagerRegistrations = () => {
  const { session } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [selectedAccount, setSelectedAccount] = useState("none");
  const [teams, setTeams] = useState<TeamDraft[]>([emptyTeam()]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountPage, setAccountPage] = useState(1);
  const [accountsHasMore, setAccountsHasMore] = useState(false);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [managers, setManagers] = useState<ManagerRecord[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [issuedCode, setIssuedCode] = useState<{ code: string; expires_at: string } | null>(null);

  const baseUrl = import.meta.env.VITE_SUPABASE_URL;
  const apiKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${session?.access_token || ""}`,
    apikey: apiKey,
  };

  const loadManagers = useCallback(async (targetPage = page) => {
    setLoading(true);
    try {
      const response = await fetch(
        `${baseUrl}/functions/v1/manager-registration?action=list&page=${targetPage}&per_page=20`,
        { headers },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Falha ao carregar técnicos.");
      setManagers(data.managers || []);
      setTotal(data.total || 0);
    } catch (error) {
      toast({ variant: "destructive", title: "Erro", description: error instanceof Error ? error.message : "Falha ao carregar técnicos." });
    } finally {
      setLoading(false);
    }
  }, [baseUrl, session?.access_token, page]);

  const loadAccounts = async (targetPage = 1, append = false) => {
    setLoadingAccounts(true);
    try {
      const response = await fetch(
        `${baseUrl}/functions/v1/manager-registration?action=accounts&page=${targetPage}&per_page=100`,
        { headers },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Falha ao carregar contas.");
      setAccounts((current) => append ? [...current, ...(data.accounts || [])] : (data.accounts || []));
      setAccountPage(targetPage);
      setAccountsHasMore(Boolean(data.has_more));
    } catch (error) {
      toast({ variant: "destructive", title: "Erro", description: error instanceof Error ? error.message : "Falha ao carregar contas." });
    } finally {
      setLoadingAccounts(false);
    }
  };

  useEffect(() => {
    loadManagers(1);
    loadAccounts(1);
  }, []);

  const updateTeam = (index: number, patch: Partial<TeamDraft>) => {
    setTeams((current) => current.map((team, i) => i === index ? { ...team, ...patch } : team));
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast({ title: "Código copiado", description: "Envie o convite ao técnico pelo WhatsApp." });
    } catch {
      toast({ variant: "destructive", title: "Não foi possível copiar", description: "Selecione e copie o código manualmente." });
    }
  };

  const createManager = async () => {
    if (!displayName.trim() || teams.some((team) => !team.team_name.trim() || !team.cartola_team_id.trim())) {
      toast({ variant: "destructive", title: "Dados incompletos", description: "Informe o nome do técnico e nome e ID Cartola de todas as equipes." });
      return;
    }
    setSaving(true);
    setIssuedCode(null);
    try {
      const response = await fetch(`${baseUrl}/functions/v1/manager-registration?action=create`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          display_name: displayName,
          season: 2027,
          auth_user_id: selectedAccount === "none" ? null : selectedAccount,
          teams,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível cadastrar o técnico.");
      setIssuedCode({ code: data.code, expires_at: data.expires_at });
      setDisplayName("");
      setSelectedAccount("none");
      setTeams([emptyTeam()]);
      setPage(1);
      await loadManagers(1);
      toast({ title: "Cadastro criado", description: "O convite foi gerado. Copie o código e envie ao técnico." });
    } catch (error) {
      toast({ variant: "destructive", title: "Erro no cadastro", description: error instanceof Error ? error.message : "Falha inesperada." });
    } finally {
      setSaving(false);
    }
  };

  const renewInvite = async (managerSeasonId: string) => {
    setBusyId(managerSeasonId);
    try {
      const response = await fetch(`${baseUrl}/functions/v1/manager-registration?action=renew`, {
        method: "POST",
        headers,
        body: JSON.stringify({ manager_season_id: managerSeasonId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível renovar o convite.");
      setIssuedCode({ code: data.code, expires_at: data.expires_at });
      await loadManagers(page);
      toast({ title: "Novo convite gerado", description: "O código anterior foi substituído. Envie o novo código ao técnico." });
    } catch (error) {
      toast({ variant: "destructive", title: "Erro", description: error instanceof Error ? error.message : "Falha inesperada." });
    } finally {
      setBusyId(null);
    }
  };

  const revokeInvite = async (inviteId: string) => {
    if (!window.confirm("Deseja revogar este convite?")) return;
    setBusyId(inviteId);
    try {
      const response = await fetch(`${baseUrl}/functions/v1/manager-registration?action=revoke`, {
        method: "POST",
        headers,
        body: JSON.stringify({ invite_id: inviteId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível revogar o convite.");
      await loadManagers(page);
      toast({ title: "Convite revogado" });
    } catch (error) {
      toast({ variant: "destructive", title: "Erro", description: error instanceof Error ? error.message : "Falha inesperada." });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/admin")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Técnicos e equipes 2027</h1>
            <p className="text-sm text-muted-foreground">Cadastro antecipado e controle dos convites da nova temporada.</p>
          </div>
        </div>

        <Card className="glass-card">
          <CardHeader><CardTitle className="text-lg">Cadastrar técnico</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Nome do técnico</Label>
              <Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Nome completo" />
            </div>
            <div className="space-y-2">
              <Label>Conta existente (opcional)</Label>
              <select
                value={selectedAccount}
                onChange={(event) => setSelectedAccount(event.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="none">Ainda não possui conta / vincular depois</option>
                {accounts.map((account) => (
                  <option key={account.user_id} value={account.user_id}>
                    {account.email} — {account.cartoleiro_name || account.team_name || "Conta sem nome"}
                  </option>
                ))}
              </select>
              {loadingAccounts ? <p className="text-xs text-muted-foreground">Carregando contas...</p> : null}
              {accountsHasMore && (
                <Button type="button" size="sm" variant="outline" disabled={loadingAccounts} onClick={() => loadAccounts(accountPage + 1, true)}>
                  {loadingAccounts ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Carregar mais contas
                </Button>
              )}
              <p className="text-xs text-muted-foreground">Contas já vinculadas a outro técnico não aparecem nesta lista.</p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Equipes do técnico</Label>
                <Button type="button" size="sm" variant="outline" onClick={() => setTeams((current) => [...current, emptyTeam()])}>
                  <Plus className="mr-1 h-4 w-4" /> Adicionar equipe
                </Button>
              </div>
              {teams.map((team, index) => (
                <div key={index} className="grid grid-cols-1 gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_1fr_110px_auto]">
                  <div className="space-y-1">
                    <Label>Nome da equipe</Label>
                    <Input value={team.team_name} onChange={(event) => updateTeam(index, { team_name: event.target.value })} placeholder="Nome no Cartola" />
                  </div>
                  <div className="space-y-1">
                    <Label>ID Cartola</Label>
                    <Input value={team.cartola_team_id} onChange={(event) => updateTeam(index, { cartola_team_id: event.target.value })} placeholder="ID numérico" />
                  </div>
                  <div className="space-y-1">
                    <Label>Série</Label>
                    <select
                      value={team.serie}
                      onChange={(event) => updateTeam(index, { serie: event.target.value as Series })}
                      className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="A">Série A</option>
                      <option value="B">Série B</option>
                      <option value="C">Série C</option>
                    </select>
                  </div>
                  <div className="flex items-end">
                    <Button type="button" size="icon" variant="ghost" disabled={teams.length === 1} onClick={() => setTeams((current) => current.filter((_, i) => i !== index))} aria-label="Remover equipe">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <Button className="w-full" onClick={createManager} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserRoundPlus className="mr-2 h-4 w-4" />}
              Criar cadastro e gerar convite
            </Button>

            {issuedCode && (
              <div className="space-y-2 rounded-lg border border-primary/30 bg-secondary p-4">
                <p className="text-sm font-medium">Código do convite — copie e envie pelo WhatsApp</p>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-xl font-bold tracking-widest">{issuedCode.code}</span>
                  <Button size="sm" variant="outline" onClick={() => copyCode(issuedCode.code)}>
                    <Copy className="mr-2 h-4 w-4" /> Copiar
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Validade até {new Date(issuedCode.expires_at).toLocaleString("pt-BR")}.</p>
                <p className="text-xs text-muted-foreground">Por segurança, o código completo só é exibido nesta confirmação.</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-lg">Técnicos cadastrados</CardTitle>
            <Button size="sm" variant="outline" onClick={() => loadManagers(page)} disabled={loading}>
              <RefreshCw className="mr-2 h-4 w-4" /> Atualizar
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
            ) : managers.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Nenhum técnico cadastrado nesta página.</p>
            ) : managers.map((manager) => (
              <div key={manager.id} className="space-y-3 rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-foreground">{manager.display_name}</p>
                    <p className="text-xs text-muted-foreground">{manager.auth_user_id ? "Conta já vinculada" : "Aguardando criação/vínculo de conta"}</p>
                  </div>
                  <Badge variant="outline">{manager.seasons.length} temporada(s)</Badge>
                </div>
                {manager.seasons.map((season) => {
                  const latestInvite = season.invites[0];
                  const hasUsedInvite = season.invites.some((invite) => invite.status === "used");
                  const canRenew = season.status !== "registered" && !hasUsedInvite;
                  return (
                    <div key={season.id} className="space-y-2 rounded-md bg-secondary/40 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium">Temporada {season.season} · {season.status === "registered" ? "Cadastro concluído" : season.status === "closed" ? "Encerrada" : "Pendente"}</p>
                        {canRenew && (
                          <Button size="sm" variant="outline" disabled={busyId === season.id} onClick={() => renewInvite(season.id)}>
                            {busyId === season.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                            Gerar novo código
                          </Button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {season.teams.map((team) => (
                          <Badge key={team.id} variant="secondary">{team.team_name_snapshot} · Série {team.serie} · ID {team.cartola_team_id || "—"}</Badge>
                        ))}
                      </div>
                      {latestInvite ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span>Último convite: <strong>{statusLabel[latestInvite.status]}</strong> · vence {new Date(latestInvite.expires_at).toLocaleDateString("pt-BR")}</span>
                          {latestInvite.status === "awaiting" && (
                            <Button size="sm" variant="ghost" disabled={busyId === latestInvite.id} onClick={() => revokeInvite(latestInvite.id)}>
                              Revogar
                            </Button>
                          )}
                        </div>
                      ) : <p className="text-xs text-muted-foreground">Nenhum convite emitido.</p>}
                    </div>
                  );
                })}
              </div>
            ))}
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">{total} técnico(s) cadastrados</p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => { const next = page - 1; setPage(next); loadManagers(next); }}>Anterior</Button>
                <Button size="sm" variant="outline" disabled={page * 20 >= total || loading} onClick={() => { const next = page + 1; setPage(next); loadManagers(next); }}>Próxima</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
};

export default AdminManagerRegistrations;
