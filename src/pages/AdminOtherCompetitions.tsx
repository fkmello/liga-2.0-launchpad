import { Globe, Loader2, LockKeyhole, RefreshCw } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useCompetitionSettings } from '@/hooks/useCompetitionSettings';
import { COMPETITION_KEYS, type CompetitionSettingKey } from '@/config/competitionSettings';
import { toast } from 'sonner';

const options = [
  { key: COMPETITION_KEYS.champions, name: 'Champions League' },
  { key: COMPETITION_KEYS.worldCup, name: 'Copa do Mundo Seleções' },
  { key: COMPETITION_KEYS.clubWorldCup, name: 'Copa do Mundo de Clubes', blocked: true },
];

export default function AdminOtherCompetitions() {
  const { settings, ready, isError, refetch, update } = useCompetitionSettings();
  const save = (key: CompetitionSettingKey, enabled: boolean) => update.mutate({ key, enabled }, {
    onSuccess: () => toast.success('Configuração salva.'),
    onError: () => toast.error('Não foi possível salvar. Tente novamente.'),
  });
  return (
    <AppLayout>
      <div className="p-4 max-w-2xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Globe className="w-6 h-6 text-primary shrink-0" />
          <h1 className="text-xl font-bold text-foreground">Outras Competições</h1>
        </div>
        {!ready ? <Loader2 aria-label="Carregando" className="w-6 h-6 animate-spin text-primary mx-auto" /> : isError ? (
          <div className="space-y-3">
            <p className="text-sm text-destructive">Não foi possível carregar as configurações.</p>
            <Button variant="outline" onClick={() => void refetch()}><RefreshCw className="w-4 h-4" />Tentar novamente</Button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4 py-4 border-y border-border">
              <Label htmlFor="competition-switcher" className="text-sm font-semibold leading-relaxed flex-1">Ativar Janela de Troca de Competição</Label>
              <Switch id="competition-switcher" checked={settings[COMPETITION_KEYS.switcher]} disabled={update.isPending} onCheckedChange={enabled => save(COMPETITION_KEYS.switcher, enabled)} />
            </div>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium">Brasileirão</span><Badge variant="secondary">Padrão</Badge>
            </div>
            <div className="space-y-3">
              {options.map(option => (
                <div key={option.key} className="flex items-center justify-between gap-3 p-4 rounded-lg bg-card border border-border">
                  <div className="flex-1 min-w-0">
                    <Label htmlFor={option.key} className="text-sm font-semibold leading-relaxed">{option.name}</Label>
                    {option.blocked && <span className="flex items-center gap-1 mt-1 text-xs text-muted-foreground"><LockKeyhole className="w-3 h-3" />Indisponível</span>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-muted-foreground">{!option.blocked && settings[option.key] ? 'Ativo' : 'Inativo'}</span>
                    <Switch id={option.key} checked={!option.blocked && settings[option.key]} disabled={option.blocked || update.isPending} onCheckedChange={enabled => save(option.key, enabled)} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}