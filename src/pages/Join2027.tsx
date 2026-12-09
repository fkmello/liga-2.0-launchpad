import { useState } from "react";
import { useNavigate } from "react-router-dom";
import AppLayout from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { ArrowLeft, CheckCircle2, Loader2, Ticket } from "lucide-react";
import { PENDING_MANAGER_INVITE_KEY } from "@/components/PendingManagerInviteRedeemer";

type AuthMode = "login" | "signup";

const Join2027 = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { session } = useAuth();
  const [code, setCode] = useState("");
  const [validated, setValidated] = useState(false);
  const [validating, setValidating] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [emailConfirmation, setEmailConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [message, setMessage] = useState("");

  const normalizedCode = code.trim().toUpperCase().replace(/[\s-]/g, "");
  const baseUrl = import.meta.env.VITE_SUPABASE_URL;
  const apiKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  const validateCode = async () => {
    if (!normalizedCode) {
      toast({ variant: "destructive", title: "Informe o código do convite." });
      return;
    }
    setValidating(true);
    setMessage("");
    try {
      const response = await fetch(`${baseUrl}/functions/v1/manager-registration?action=validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: apiKey },
        body: JSON.stringify({ code: normalizedCode }),
      });
      const data = await response.json();
      if (!response.ok || !data.valid) throw new Error(data.error || "Código inválido ou expirado.");
      setValidated(true);
      toast({ title: "Convite válido", description: "Agora entre ou crie sua conta para vincular as equipes." });
    } catch (error) {
      setValidated(false);
      toast({ variant: "destructive", title: "Não foi possível validar", description: error instanceof Error ? error.message : "Tente novamente." });
    } finally {
      setValidating(false);
    }
  };

  const redeemWithToken = async (accessToken: string) => {
    localStorage.setItem(PENDING_MANAGER_INVITE_KEY, normalizedCode);
    const response = await fetch(`${baseUrl}/functions/v1/manager-registration?action=redeem`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
        apikey: apiKey,
      },
      body: JSON.stringify({ code: normalizedCode }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Não foi possível vincular as equipes.");
    localStorage.removeItem(PENDING_MANAGER_INVITE_KEY);
    toast({ title: "Cadastro 2027 concluído", description: "Suas equipes foram vinculadas à sua conta." });
    navigate("/dashboard", { replace: true });
  };

  const redeemCurrentAccount = async () => {
    if (!session?.access_token) return;
    setAuthLoading(true);
    try {
      await redeemWithToken(session.access_token);
    } catch (error) {
      toast({ variant: "destructive", title: "Falha ao vincular", description: error instanceof Error ? error.message : "Tente novamente." });
    } finally {
      setAuthLoading(false);
    }
  };

  const authenticate = async () => {
    const normalizedEmail = email.trim();
    const normalizedEmailConfirmation = emailConfirmation.trim();
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalizedEmail) || password.length < 6) {
      toast({ variant: "destructive", title: "Confira seus dados", description: "Informe um e-mail válido e uma senha com pelo menos 6 caracteres." });
      return;
    }
    if (authMode === "signup" && normalizedEmail.toLowerCase() !== normalizedEmailConfirmation.toLowerCase()) {
      toast({ variant: "destructive", title: "Os e-mails não conferem", description: "Digite o mesmo endereço de e-mail nos dois campos." });
      return;
    }
    setAuthLoading(true);
    setMessage("");
    localStorage.setItem(PENDING_MANAGER_INVITE_KEY, normalizedCode);
    try {
      if (authMode === "login") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error) throw error;
        if (data.session) setMessage("Login confirmado. Estamos vinculando suas equipes.");
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
        });
        if (error) throw error;
        if (data.session) {
          setMessage("Conta criada. Estamos vinculando suas equipes.");
        } else {
          setMessage("Conta criada, mas o aplicativo não recebeu uma sessão automaticamente. A configuração de confirmação de e-mail do Supabase precisa ser conferida antes de concluir o vínculo.");
        }
      }
    } catch (error) {
      toast({ variant: "destructive", title: "Não foi possível continuar", description: error instanceof Error ? error.message : "Verifique os dados e tente novamente." });
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-xl space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/login")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Entrar na Liga Jacarandás 2027</h1>
            <p className="text-sm text-muted-foreground">Use o código recebido do administrador.</p>
          </div>
        </div>

        <Card className="glass-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Ticket className="h-5 w-5 text-primary" /> Código do convite
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Código recebido</Label>
              <Input
                value={code}
                onChange={(event) => { setCode(event.target.value); setValidated(false); }}
                placeholder="Digite o código do convite"
                autoCapitalize="characters"
                disabled={validated}
                className="font-mono tracking-widest"
              />
            </div>
            {!validated ? (
              <Button className="w-full" onClick={validateCode} disabled={validating || !normalizedCode}>
                {validating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Validar convite
              </Button>
            ) : (
              <div className="flex items-center gap-2 text-sm text-green-600">
                <CheckCircle2 className="h-4 w-4" /> Convite válido. Continue com sua conta.
              </div>
            )}
          </CardContent>
        </Card>

        {validated && (
          <Card className="glass-card">
            <CardHeader><CardTitle className="text-lg">Vincular suas equipes</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {session ? (
                <>
                  <p className="text-sm text-muted-foreground">Você já está conectado. Use esta conta para concluir o cadastro.</p>
                  <Button className="w-full" onClick={redeemCurrentAccount} disabled={authLoading}>
                    {authLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Vincular equipes à minha conta
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={async () => {
                      await supabase.auth.signOut();
                      setMessage("Entre com a conta que deve receber as equipes deste convite.");
                    }}
                  >
                    Sair e usar outra conta
                  </Button>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant={authMode === "login" ? "default" : "outline"} onClick={() => setAuthMode("login")}>Já tenho conta</Button>
                    <Button variant={authMode === "signup" ? "default" : "outline"} onClick={() => setAuthMode("signup")}>Criar conta</Button>
                  </div>
                  <div className="space-y-2">
                    <Label>E-mail</Label>
                    <Input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="seu@email.com" />
                  </div>
                  {authMode === "signup" && (
                    <div className="space-y-2">
                      <Label>Confirme seu e-mail</Label>
                      <Input type="email" autoComplete="email" value={emailConfirmation} onChange={(event) => setEmailConfirmation(event.target.value)} placeholder="Digite novamente seu e-mail" />
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label>Senha</Label>
                    <Input type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Mínimo de 6 caracteres" />
                  </div>
                  <Button className="w-full" onClick={authenticate} disabled={authLoading}>
                    {authLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    {authMode === "login" ? "Entrar e vincular equipes" : "Criar conta e vincular equipes"}
                  </Button>
                  {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
                </>
              )}
              <p className="text-xs text-muted-foreground">Se o convite já estiver associado a uma conta específica, será necessário entrar com essa conta. As equipes não podem ser transferidas para outro técnico.</p>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
};

export default Join2027;
