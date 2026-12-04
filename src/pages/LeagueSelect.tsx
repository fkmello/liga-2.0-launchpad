import { Navigate, useNavigate } from 'react-router-dom';
import { Trophy, Globe } from 'lucide-react';
import { useAppLeague, type AppLeague } from '@/contexts/AppLeagueContext';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';

interface LeagueOption {
  id: AppLeague;
  title: string;
  subtitle: string;
  icon: typeof Trophy;
  disabled?: boolean;
}

const LEAGUES: LeagueOption[] = [
  { id: 'brasileirao', title: 'Brasileirão', subtitle: 'Séries A, B, C, Copas e Continentais', icon: Trophy },
  { id: 'campeoes', title: 'Champions League', subtitle: 'Fase de Liga e Mata-mata', icon: Trophy },
  { id: 'copa_mundo', title: 'Copa do Mundo Seleções', subtitle: 'Fase de grupos e mata-mata', icon: Globe },
];

const LeagueSelect = () => {
  const navigate = useNavigate();
  const { setLeague, ready, switcherEnabled, availableLeagues } = useAppLeague();

  const handleSelect = (id: AppLeague) => {
    setLeague(id);
    navigate('/dashboard', { replace: true });
  };

  if (!ready) return <div className="min-h-screen flex items-center justify-center"><Loader2 aria-label="Carregando" className="w-6 h-6 animate-spin text-primary" /></div>;
  if (!switcherEnabled) return <Navigate to="/dashboard" replace />;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-background">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold text-foreground">Escolha sua competição</h1>
          <p className="text-sm text-muted-foreground">
            Você pode trocar a qualquer momento no perfil.
          </p>
        </div>

        <div className="space-y-3">
          {LEAGUES.filter(opt => availableLeagues.includes(opt.id)).map((opt) => {
            const Icon = opt.icon;
            return (
              <Button
                key={opt.id}
                variant="outline"
                onClick={() => handleSelect(opt.id)}
                className="w-full h-auto p-4 gap-4 text-left whitespace-normal justify-start bg-card border-border hover:border-primary/60"
              >
                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <Icon className="w-6 h-6 text-primary" />
                    </div>
                    <div className="flex-1">
                      <p className="text-base font-semibold text-foreground">{opt.title}</p>
                      <p className="text-xs text-muted-foreground">{opt.subtitle}</p>
                    </div>
              </Button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default LeagueSelect;
