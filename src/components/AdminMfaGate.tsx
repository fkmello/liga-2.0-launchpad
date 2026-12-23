import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Loader2, ShieldCheck, ShieldAlert } from 'lucide-react';

type GateState = 'loading' | 'enroll' | 'challenge' | 'verified' | 'error';

const AdminMfaGate = ({ children }: { children: React.ReactNode }) => {
  const [state, setState] = useState<GateState>('loading');
  const [factorId, setFactorId] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    const initialize = async () => {
      try {
        const [{ data: factorsData, error: factorsError }, { data: assurance, error: assuranceError }] =
          await Promise.all([
            supabase.auth.mfa.listFactors(),
            supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
          ]);

        if (factorsError) throw factorsError;
        if (assuranceError) throw assuranceError;
        if (!active) return;

        if (assurance?.currentLevel === 'aal2') {
          setState('verified');
          return;
        }

        const verifiedFactor = factorsData.totp.find((factor) => factor.status === 'verified');
        if (verifiedFactor) {
          setFactorId(verifiedFactor.id);
          setState('challenge');
          return;
        }

        // Remove apenas fatores TOTP ainda não verificados, que não podem ser usados
        // para autenticar e podem ter ficado pendentes após uma configuração interrompida.
        for (const factor of factorsData.totp.filter((item) => item.status !== 'verified')) {
          const { error: removeError } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
          if (removeError) throw removeError;
        }

        const { data: enrollment, error: enrollmentError } = await supabase.auth.mfa.enroll({
          factorType: 'totp',
          friendlyName: 'Liga Jacarandás - Administrador',
        });
        if (enrollmentError) throw enrollmentError;
        if (!active) return;

        setFactorId(enrollment.id);
        setQrCode(enrollment.totp.qr_code);
        setSecret(enrollment.totp.secret);
        setState('enroll');
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Não foi possível iniciar a autenticação em duas etapas.');
        setState('error');
      }
    };

    void initialize();
    return () => { active = false; };
  }, []);

  const verifyCode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!factorId || !/^\d{6}$/.test(code.trim())) {
      setError('Digite o código de 6 números do aplicativo autenticador.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code: code.trim(),
      });
      if (verifyError) throw verifyError;

      const { data: assurance, error: assuranceError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) throw assuranceError;

      if (assurance.currentLevel !== 'aal2') {
        throw new Error('O Supabase não confirmou o segundo fator. Atualize a sessão e tente novamente.');
      }

      setState('verified');
      setCode('');
      setQrCode('');
      setSecret('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Código inválido ou expirado. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  if (state === 'verified') return <>{children}</>;

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-lg glass-card">
        <CardHeader className="text-center space-y-3">
          <div className="mx-auto w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
            {state === 'error' ? <ShieldAlert className="w-7 h-7 text-destructive" /> : <ShieldCheck className="w-7 h-7 text-primary" />}
          </div>
          <CardTitle className="text-2xl">Segurança do administrador</CardTitle>
          <CardDescription>
            Para acessar a administração da Liga Jacarandás, confirme sua identidade com um aplicativo autenticador.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {state === 'loading' && (
            <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              Preparando autenticação segura...
            </div>
          )}

          {state === 'enroll' && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Escaneie o QR Code com Google Authenticator, Microsoft Authenticator, 1Password ou outro app compatível com TOTP.
              </p>
              {qrCode && (
                <div className="flex justify-center rounded-lg bg-white p-4">
                  <img src={qrCode} alt="QR Code para configurar autenticação em duas etapas" className="h-52 w-52" />
                </div>
              )}
              <div className="space-y-2">
                <Label>Chave para configuração manual</Label>
                <div className="rounded-md border bg-muted p-3 text-sm font-mono break-all select-all">{secret}</div>
              </div>
              <p className="text-sm text-muted-foreground">
                Se possível, cadastre o mesmo QR Code em um segundo dispositivo seguro como cópia de segurança. Depois, digite o código de 6 números para confirmar. Não compartilhe a chave manual.
              </p>
            </div>
          )}

          {state === 'challenge' && (
            <p className="text-sm text-muted-foreground">
              Digite o código de 6 números do aplicativo autenticador para liberar o acesso administrativo.
            </p>
          )}

          {state === 'error' && (
            <Alert variant="destructive">
              <ShieldAlert className="h-4 w-4" />
              <AlertTitle>Não foi possível validar a segurança</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {(state === 'enroll' || state === 'challenge') && (
            <form onSubmit={verifyCode} className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="admin-mfa-code">Código de autenticação</Label>
                <Input
                  id="admin-mfa-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                  required
                />
              </div>
              {error && state !== 'error' && (
                <p className="text-sm text-destructive" role="alert">{error}</p>
              )}
              <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>
                {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Verificando...</> : 'Confirmar e acessar administração'}
              </Button>
            </form>
          )}

          {state === 'error' && (
            <Button className="w-full" variant="outline" onClick={() => window.location.reload()}>
              Tentar novamente
            </Button>
          )}
          <p className="text-xs text-center text-muted-foreground">
            Esta etapa é obrigatória somente para administradores. Os demais participantes continuam usando o login normal.
          </p>
          <Button
            type="button"
            className="w-full"
            variant="ghost"
            onClick={async () => {
              await supabase.auth.signOut();
              window.location.assign('/login');
            }}
          >
            Sair da conta
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminMfaGate;
