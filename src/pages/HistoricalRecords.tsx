import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AppLayout from '@/components/layout/AppLayout';
import { supabase } from '@/integrations/supabase/client';
import { ArrowLeft, Award, Loader2, Search, Shield, Trophy, Users } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Entry = {
  id: string; archive_id: string; competition_id: string; season_team_record_id: string;
  technician_id: string | null; position: number; original_team_name: string;
  original_technician_name: string;
};
type Archive = { id: string; season: number };
type Competition = { id: string; archive_id: string; tournament_name: string; edition_number: number | null };
type TeamRecord = { id: string; archive_id: string; team_id: string; original_team_name: string };
type Team = { id: string; cartola_team_id: string | null; source_key: string | null };
type Technician = { id: string; display_name: string; identity_key: string };
type HistoryItem = Entry & { season: number; tournament_name: string; edition_number: number | null; team_id: string; cartola_team_id: string | null; source_key: string | null };

const HistoricalRecords = () => {
  const [entries, setEntries] = useState<HistoryItem[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [search, setSearch] = useState('');
  const [selectedTechnician, setSelectedTechnician] = useState('');
  const [selectedTeam, setSelectedTeam] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      const [entryResult, archiveResult, competitionResult, recordResult, teamResult, technicianResult] = await Promise.all([
        (supabase as any).from('season_competition_entries').select('id, archive_id, competition_id, season_team_record_id, technician_id, position, original_team_name, original_technician_name'),
        (supabase as any).from('season_archives').select('id, season').eq('league', 'liga-jacarandas').eq('status', 'archived').gte('season', 2018).lte('season', 2025),
        (supabase as any).from('season_archive_competitions').select('id, archive_id, tournament_name, edition_number'),
        (supabase as any).from('season_team_records').select('id, archive_id, team_id, original_team_name'),
        (supabase as any).from('teams').select('id, cartola_team_id, source_key'),
        (supabase as any).from('technicians').select('id, display_name, identity_key'),
      ]);
      if (!active) return;
      const failed = [entryResult, archiveResult, competitionResult, recordResult, teamResult, technicianResult].find(result => result.error);
      if (failed) {
        setError('Não foi possível carregar os registros históricos. Tente novamente mais tarde.');
        setEntries([]);
        setTechnicians([]);
        setLoading(false);
        return;
      }
      const archives = new Map((archiveResult.data as Archive[]).map(row => [row.id, row]));
      const competitions = new Map((competitionResult.data as Competition[]).map(row => [row.id, row]));
      const records = new Map((recordResult.data as TeamRecord[]).map(row => [row.id, row]));
      const teams = new Map((teamResult.data as Team[]).map(row => [row.id, row]));
      const hydrated = (entryResult.data as Entry[]).flatMap(entry => {
        const archive = archives.get(entry.archive_id);
        const competition = competitions.get(entry.competition_id);
        const record = records.get(entry.season_team_record_id);
        const team = record ? teams.get(record.team_id) : undefined;
        if (!archive || !competition || !record || !team) return [];
        return [{ ...entry, season: archive.season, tournament_name: competition.tournament_name,
          edition_number: competition.edition_number, team_id: record.team_id,
          cartola_team_id: team.cartola_team_id, source_key: team.source_key }];
      });
      setEntries(hydrated.sort((a, b) => b.season - a.season || a.position - b.position));
      setTechnicians((technicianResult.data as Technician[]).sort((a, b) => a.display_name.localeCompare(b.display_name, 'pt-BR')));
      setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, []);

  const technicianSummaries = useMemo(() => technicians.map(technician => {
    const records = entries.filter(entry => entry.technician_id === technician.id);
    return { ...technician, records, titles: records.filter(entry => entry.position === 1).length,
      podiums: records.length, seasons: [...new Set(records.map(entry => entry.season))].sort((a, b) => a - b) };
  }), [technicians, entries]);

  const teamSummaries = useMemo(() => {
    const groups = new Map<string, HistoryItem[]>();
    entries.forEach(entry => {
      const key = entry.cartola_team_id ? 'cartola:' + entry.cartola_team_id : 'source:' + entry.source_key;
      groups.set(key, [...(groups.get(key) ?? []), entry]);
    });
    return [...groups.entries()].map(([key, records]) => ({
      key, name: records[0].original_team_name, cartolaId: records[0].cartola_team_id,
      records, titles: records.filter(entry => entry.position === 1).length,
      podiums: records.length, seasons: [...new Set(records.map(entry => entry.season))].sort((a, b) => a - b),
    })).sort((a, b) => b.titles - a.titles || b.podiums - a.podiums || a.name.localeCompare(b.name, 'pt-BR'));
  }, [entries]);

  const filteredTechnicians = technicianSummaries.filter(item => item.display_name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')));
  const filteredTeams = teamSummaries.filter(item => item.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')) || (item.cartolaId ?? '').includes(search));
  const currentTechnician = technicianSummaries.find(item => item.id === selectedTechnician);
  const currentTeam = teamSummaries.find(item => item.key === selectedTeam);
  const formatCompetition = (entry: HistoryItem) => entry.tournament_name + (entry.edition_number && entry.edition_number > 1 ? ' · Edição ' + entry.edition_number : '');

  return (
    <AppLayout>
      <div className="space-y-4 p-4">
        <header className="space-y-2">
          <Link to="/history" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Voltar à História da Liga</Link>
          <div className="flex items-center gap-3">
            <Users className="h-6 w-6 text-primary" />
            <div><h1 className="text-xl font-bold">Técnicos e equipes</h1><p className="text-sm text-muted-foreground">Trajetórias e conquistas registradas entre 2018 e 2025</p></div>
          </div>
        </header>

        <Alert><AlertDescription>O histórico reúne pódios registrados, não a lista completa de participantes. Perfis de técnicos só são consolidados quando a identidade foi confirmada; nomes ainda não vinculados permanecem separados nos registros originais.</AlertDescription></Alert>

        {loading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : error ? (
          <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
        ) : (
          <Tabs defaultValue="technicians" onValueChange={() => { setSearch(''); setSelectedTechnician(''); setSelectedTeam(''); }}>
            <TabsList className="grid w-full grid-cols-2"><TabsTrigger value="technicians">Técnicos</TabsTrigger><TabsTrigger value="teams">Equipes</TabsTrigger></TabsList>
            <TabsContent value="technicians" className="space-y-3">
              <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={event => { setSearch(event.target.value); setSelectedTechnician(''); }} placeholder="Buscar técnico confirmado..." className="pl-9" /></div>
              {currentTechnician ? (
                <div className="space-y-3">
                  <button onClick={() => setSelectedTechnician('')} className="text-sm text-primary">← Voltar à lista</button>
                  <Card><CardHeader><CardTitle>{currentTechnician.display_name}</CardTitle><p className="text-sm text-muted-foreground">Identidade consolidada por confirmação explícita</p></CardHeader>
                    <CardContent className="grid grid-cols-3 gap-2 text-center">
                      <div><p className="text-2xl font-bold">{currentTechnician.titles}</p><p className="text-xs text-muted-foreground">Títulos</p></div>
                      <div><p className="text-2xl font-bold">{currentTechnician.podiums}</p><p className="text-xs text-muted-foreground">Pódios</p></div>
                      <div><p className="text-2xl font-bold">{currentTechnician.seasons.length}</p><p className="text-xs text-muted-foreground">Temporadas</p></div>
                    </CardContent>
                  </Card>
                  <h2 className="font-semibold">Trajetória registrada</h2>
                  {currentTechnician.records.map(entry => <RecordCard key={entry.id} entry={entry} formatCompetition={formatCompetition} />)}
                </div>
              ) : filteredTechnicians.map(item => <button key={item.id} onClick={() => setSelectedTechnician(item.id)} className="w-full text-left">
                <Card className="transition-colors hover:border-primary"><CardContent className="flex items-center gap-3 p-3"><Shield className="h-8 w-8 text-primary" /><div className="min-w-0 flex-1"><p className="font-semibold">{item.display_name}</p><p className="text-xs text-muted-foreground">{item.podiums} pódios · {item.titles} títulos</p></div><Badge variant="secondary">{item.seasons.length} temp.</Badge></CardContent></Card>
              </button>)}
              {filteredTechnicians.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Nenhum técnico confirmado encontrado.</p>}
              <p className="text-xs text-muted-foreground">Registros sem vínculo confirmado não aparecem como perfis individuais nesta lista, evitando unir pessoas diferentes por nomes semelhantes.</p>
            </TabsContent>
            <TabsContent value="teams" className="space-y-3">
              <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={event => { setSearch(event.target.value); setSelectedTeam(''); }} placeholder="Buscar equipe ou ID Cartola..." className="pl-9" /></div>
              {currentTeam ? (
                <div className="space-y-3">
                  <button onClick={() => setSelectedTeam('')} className="text-sm text-primary">← Voltar à lista</button>
                  <Card><CardHeader><CardTitle>{currentTeam.name}</CardTitle><p className="text-sm text-muted-foreground">{currentTeam.cartolaId ? 'ID Cartola: ' + currentTeam.cartolaId : 'Identificador histórico sem ID Cartola informado'}</p></CardHeader>
                    <CardContent className="grid grid-cols-3 gap-2 text-center">
                      <div><p className="text-2xl font-bold">{currentTeam.titles}</p><p className="text-xs text-muted-foreground">Títulos</p></div>
                      <div><p className="text-2xl font-bold">{currentTeam.podiums}</p><p className="text-xs text-muted-foreground">Pódios</p></div>
                      <div><p className="text-2xl font-bold">{currentTeam.seasons.length}</p><p className="text-xs text-muted-foreground">Temporadas</p></div>
                    </CardContent>
                  </Card>
                  <h2 className="font-semibold">Conquistas registradas</h2>
                  {currentTeam.records.map(entry => <RecordCard key={entry.id} entry={entry} formatCompetition={formatCompetition} />)}
                </div>
              ) : filteredTeams.map(item => <button key={item.key} onClick={() => setSelectedTeam(item.key)} className="w-full text-left">
                <Card className="transition-colors hover:border-primary"><CardContent className="flex items-center gap-3 p-3"><Trophy className="h-8 w-8 text-primary" /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{item.name}</p><p className="text-xs text-muted-foreground">{item.podiums} pódios · {item.titles} títulos</p></div><Badge variant="secondary">{item.seasons.length} temp.</Badge></CardContent></Card>
              </button>)}
              {filteredTeams.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma equipe encontrada.</p>}
            </TabsContent>
          </Tabs>
        )}
      </div>
    </AppLayout>
  );
};

const RecordCard = ({ entry, formatCompetition }: { entry: HistoryItem; formatCompetition: (entry: HistoryItem) => string }) => (
  <Card><CardContent className="flex items-center gap-3 p-3">
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted font-bold">{entry.position}º</div>
    <div className="min-w-0 flex-1"><p className="font-semibold">{formatCompetition(entry)}</p><p className="text-xs text-muted-foreground">{entry.season} · {entry.original_team_name}</p><p className="text-xs text-muted-foreground">{entry.original_technician_name}</p></div>
    {entry.position === 1 && <Award className="h-5 w-5 text-primary" />}
  </CardContent></Card>
);

export default HistoricalRecords;
