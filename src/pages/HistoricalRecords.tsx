import { useEffect, useMemo, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { supabase } from '@/integrations/supabase/client';
import { Award, Loader2, Search, Shield, Trophy, UserRound } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Entry = {
  id: string;
  season: number;
  tournament_slug: string;
  tournament_name: string;
  edition_number: number;
  position: number;
  technician_name: string | null;
  technician_identity_key: string | null;
  team_name: string;
  badge_url?: string | null;
  cartola_team_id: string | null;
  team_key: string;
};

type Archive = { id: string; season: number };
type ArchiveCompetition = {
  id: string; archive_id: string; season: number; tournament_slug: string; tournament_name: string; status: string;
  champion_name: string | null; champion_badge_url: string | null;
  runner_up_name: string | null; runner_up_badge_url: string | null;
  third_place_name: string | null; third_place_badge_url: string | null;
  champion_manager_name?: string | null; runner_up_manager_name?: string | null; third_place_manager_name?: string | null;
  source_snapshot: Record<string, any> | null;
};
type ArchiveStanding = { archive_id: string; season: number; position: number; team_name: string; cartola_team_id: string | null; manager_name: string | null; badge_url: string | null; total_points: number };

const normalize = (value: string) => value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');

const TECHNICIAN_BY_2026_TEAM: Record<string, { name: string; key: string }> = {
  'jktrimundial': { name: 'João Kennedy', key: 'joao_kennedy' },
  'negocorrea10': { name: 'Jailson Silva', key: 'jailson_silva' },
  'riverao fc': { name: 'Elivelton Santana', key: 'elivelton_santana' },
  'seffrin f.c': { name: 'Eduardo Seffrim', key: 'eduardo_seffrim' },
  'seffrin fc': { name: 'Eduardo Seffrim', key: 'eduardo_seffrim' },
  'animus necandi s/a': { name: 'André Lesa', key: 'andre_lesa' },
  'exterminador de patos 40': { name: 'Jordan Lopes', key: 'jordan_lopes' },
  'ferre-ira fc': { name: 'Lucival', key: 'lucival' },
  'red label sfx': { name: 'Hyan Santos', key: 'hyan_santos' },
  'tampinha fc7': { name: 'Luiz Fhelipe Mariano', key: 'luiz_fhelipe_mariano' },
  'carne de sal prime': { name: 'Francisco da Silva', key: 'francisco_da_silva' },
  'riverao b': { name: 'Elivelton Santana', key: 'elivelton_santana' },
  'jaca - champions': { name: 'Francisco Camello', key: 'francisco_camello' },
  'vs7 cclube': { name: 'Evandro Luis', key: 'evandro_luis' },
  'fontinha fc': { name: 'Mauro', key: 'mauro' },
  'tatu frito': { name: 'Henrique Lunz', key: 'henrique_lunz' },
  'porcoopressor26': { name: 'Xandao', key: 'xandao' },
};

const HISTORICAL_TECHNICIAN_KEYS: Record<string, { key: string; name: string; currentTeams?: string[] }> = {
  'henrique lunz': { key: 'henrique_lunz', name: 'Henrique Lunz', currentTeams: ['Tatu Frito'] },
  'juninho manga rosa': { key: 'juninho_manga_rosa', name: 'Juninho Manga Rosa', currentTeams: ['J3D 03/22'] },
  'leonardo misse': { key: 'leonardo_misse', name: 'Leonardo Misse', currentTeams: ['SAF Milionários FC'] },
  'patricio': { key: 'patricio', name: 'Patricio', currentTeams: ['Furion 77 FC'] },
  'mauro': { key: 'mauro', name: 'Mauro', currentTeams: ['FONTINHA FC'] },
  'cezar augusto': { key: 'cezar_augusto', name: 'Cézar Augusto', currentTeams: ['CB Kvra FC'] },
  'jordan lopes': { key: 'jordan_lopes', name: 'Jordan Lopes', currentTeams: ['Exterminador de Patos 40'] },
  'dayvson soares': { key: 'dayvson_soares', name: 'Dayvson Soares', currentTeams: ['Ousadia Sport C.', 'E.C. Águia Negra RB'] },
  'francisco camello': { key: 'francisco_camello', name: 'Francisco Camello', currentTeams: ['SC JACARANDAS', 'Jaca - Champions'] },
  'marcao pereira': { key: 'marcao_pereira', name: 'Marcão Pereira', currentTeams: ['SAF CHOPP PIZZA'] },
  'xandao': { key: 'xandao', name: 'Xandao', currentTeams: ['PORCOOPRESSOR26'] },
  'alexandre (xandao)': { key: 'xandao', name: 'Xandao', currentTeams: ['PORCOOPRESSOR26'] },
  'patricio b fiorim': { key: 'patricio', name: 'Patricio', currentTeams: ['Furion 77 FC'] },
  'lucival': { key: 'lucival', name: 'Lucival', currentTeams: ['Luciluci FC', 'ferre-ira fc'] },
  'lucival': { key: 'lucival', name: 'Lucival', currentTeams: ['Luciluci FC', 'ferre-ira fc'] },
  'hyan santos': { key: 'hyan_santos', name: 'Hyan Santos', currentTeams: ['Red Label FC 77', 'Red Label SFX'] },
  'elivelton santana': { key: 'elivelton_santana', name: 'Elivelton Santana', currentTeams: ['Riverao FC', 'Riverão B'] },
  'joao kennedy': { key: 'joao_kennedy', name: 'João Kennedy', currentTeams: ['JkTrimundial'] },
  'jailson silva': { key: 'jailson_silva', name: 'Jailson Silva', currentTeams: ['Negocorrea10'] },
  'eduardo seffrim': { key: 'eduardo_seffrim', name: 'Eduardo Seffrim', currentTeams: ['SEFFRIN F.C', 'Seffrin F.C'] },
  'andre lesa': { key: 'andre_lesa', name: 'André Lesa', currentTeams: ['Animus Necandi S/A'] },
  'luiz fhelipe mariano': { key: 'luiz_fhelipe_mariano', name: 'Luiz Fhelipe Mariano', currentTeams: ['Tampinha FC7'] },
  'evandro luis': { key: 'evandro_luis', name: 'Evandro Luis', currentTeams: ['Vandin Leicester FC', 'VS7 CCLUBE'] },
  'francisco da silva': { key: 'francisco_da_silva', name: 'Francisco da Silva', currentTeams: ['Carne de Sal prime'] },
};

const HistoricalRecords = () => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [archivedCompetitions, setArchivedCompetitions] = useState<ArchiveCompetition[]>([]);
  const [archivedStandings, setArchivedStandings] = useState<ArchiveStanding[]>([]);
  const [season, setSeason] = useState('');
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
      const [historicalResult, archivesResult] = await Promise.all([
        (supabase as any).from('historical_competition_podiums')
          .select('id, season, tournament_slug, tournament_name, edition_number, position, technician_name, technician_identity_key, team_name, badge_url, cartola_team_id, team_key')
          .gte('season', 2018).lte('season', 2025)
          .order('season', { ascending: false }).order('position', { ascending: true }),
        (supabase as any).from('season_archives')
          .select('id, season').eq('status', 'archived').eq('league', 'liga-jacarandas')
          .order('season', { ascending: false }),
      ]);
      if (!active) return;
      if (historicalResult.error || archivesResult.error) {
        setError('Não foi possível carregar o histórico completo. Tente novamente mais tarde.');
        setEntries([]);
        setLoading(false);
        return;
      }

      const historical = ((historicalResult.data ?? []) as Entry[]).map(row => {
        const confirmed = HISTORICAL_TECHNICIAN_KEYS[normalize(row.technician_name)];
        return {
          ...row,
          technician_identity_key: confirmed?.key ?? row.technician_identity_key ?? (row.technician_name ? 'name:' + normalize(row.technician_name) : null),
          technician_name: confirmed?.name ?? row.technician_name,
        };
      });
      const archives = (archivesResult.data ?? []) as Archive[];
      let archivedEntries: Entry[] = [];
      if (archives.length) {
        const archiveIds = archives.map(row => row.id);
        const [competitionResult, standingResult] = await Promise.all([
          (supabase as any).from('season_archive_competitions')
            .select('id, archive_id, tournament_slug, tournament_name, status, champion_name, champion_badge_url, runner_up_name, runner_up_badge_url, third_place_name, third_place_badge_url, champion_manager_name, runner_up_manager_name, third_place_manager_name, source_snapshot')
            .in('archive_id', archiveIds),
          (supabase as any).from('season_archive_standings')
            .select('archive_id, position, team_name, cartola_team_id, manager_name, badge_url, total_points').in('archive_id', archiveIds),
        ]);
        if (!active) return;
        if (competitionResult.error || standingResult.error) {
          setError('Não foi possível carregar os pódios das temporadas arquivadas.');
          setEntries([]);
          setArchivedCompetitions([]);
          setArchivedStandings([]);
          setLoading(false);
          return;
        }
        const yearByArchive = new Map(archives.map(row => [row.id, row.season]));
        setArchivedCompetitions(((competitionResult.data ?? []) as Omit<ArchiveCompetition, 'season'>[]).map(row => ({ ...row, season: yearByArchive.get(row.archive_id) ?? 0 })));
        setArchivedStandings(((standingResult.data ?? []) as Omit<ArchiveStanding, 'season'>[]).map(row => ({ ...row, season: yearByArchive.get(row.archive_id) ?? 0 })));
        const standingByArchiveAndName = new Map<string, ArchiveStanding>();
        const standingByArchiveAndId = new Map<string, ArchiveStanding>();
        for (const row of (standingResult.data ?? []) as ArchiveStanding[]) {
          standingByArchiveAndName.set(row.archive_id + ':' + normalize(row.team_name), row);
          if (row.cartola_team_id) standingByArchiveAndId.set(row.archive_id + ':' + row.cartola_team_id, row);
        }
        archivedEntries = ((competitionResult.data ?? []) as ArchiveCompetition[]).flatMap(competition => {
          const year = yearByArchive.get(competition.archive_id);
          if (!year || competition.status !== 'complete') return [];
          const placements = [
            { position: 1, teamName: competition.champion_name, badgeUrl: competition.champion_badge_url, managerName: competition.champion_manager_name },
            { position: 2, teamName: competition.runner_up_name, badgeUrl: competition.runner_up_badge_url, managerName: competition.runner_up_manager_name },
            { position: 3, teamName: competition.third_place_name, badgeUrl: competition.third_place_badge_url, managerName: competition.third_place_manager_name },
          ];
          return placements.filter(place => Boolean(place.teamName)).map(place => {
            const teamName = place.teamName as string;
            const sourceRows = competition.source_snapshot?.selected?.dados_externos?.rows ?? competition.source_snapshot?.selected?.externalRows ?? [];
            const sourceTeam = Array.isArray(sourceRows) ? sourceRows.find((row: any) => Array.isArray(row)
              ? normalize(String(row[0] ?? '')) === normalize(teamName)
              : normalize(String(row?.team_name ?? '')) === normalize(teamName)) : null;
            const sourceCartolaId = Array.isArray(sourceTeam)
              ? (sourceTeam[1] != null ? String(sourceTeam[1]) : null)
              : (sourceTeam?.id_cartola != null ? String(sourceTeam.id_cartola) : null);
            const standing = standingByArchiveAndName.get(competition.archive_id + ':' + normalize(teamName))
              ?? (sourceCartolaId ? standingByArchiveAndId.get(competition.archive_id + ':' + sourceCartolaId) : undefined);
            const confirmed2026 = year === 2026 ? TECHNICIAN_BY_2026_TEAM[normalize(teamName)] : undefined;
            const technicianName = place.managerName ?? standing?.manager_name ?? confirmed2026?.name ?? null;
            const technicianKey = confirmed2026?.key ?? (technicianName ? HISTORICAL_TECHNICIAN_KEYS[normalize(technicianName)]?.key ?? 'name:' + normalize(technicianName) : null);
            return {
              id: competition.id + ':' + place.position,
              season: year,
              tournament_slug: competition.tournament_slug,
              tournament_name: competition.tournament_name,
              edition_number: 1,
              position: place.position,
              technician_name: technicianName,
              technician_identity_key: technicianKey,
              team_name: teamName,
              badge_url: place.badgeUrl ?? null,
              cartola_team_id: standing?.cartola_team_id ?? sourceCartolaId,
              team_key: standing?.cartola_team_id || sourceCartolaId ? 'cartola:' + (standing?.cartola_team_id ?? sourceCartolaId) : 'name:' + normalize(teamName),
            };
          });
        });
      }
      if (!active) return;
      if (!archives.length) { setArchivedCompetitions([]); setArchivedStandings([]); }
      const combined = [...historical, ...archivedEntries];
      setEntries(combined);
      const availableSeasons = [...new Set(combined.map(row => row.season))].sort((a, b) => b - a);
      setSeason(current => availableSeasons.includes(Number(current)) ? current : String(availableSeasons[0] ?? ''));
      setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, []);

  const seasons = useMemo(() => [...new Set(entries.map(row => row.season))].sort((a, b) => b - a), [entries]);
  const competitions = useMemo(() => {
    const groups = new Map<string, Entry[]>();
    entries.filter(row => row.season === Number(season)).forEach(row => {
      const key = row.tournament_slug + ':' + row.edition_number;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    });
    return [...groups.values()].sort((a, b) =>
      a[0].tournament_name.localeCompare(b[0].tournament_name, 'pt-BR') || a[0].edition_number - b[0].edition_number
    );
  }, [entries, season]);

  const technicians = useMemo(() => {
    const groups = new Map<string, Entry[]>();
    entries.filter(row => row.technician_name && row.technician_identity_key).forEach(row => {
      const key = row.technician_identity_key as string;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    });
    return [...groups.entries()].map(([key, records]) => {
      const name = records.find(row => row.technician_name)?.technician_name ?? 'Técnico';
      const confirmed = HISTORICAL_TECHNICIAN_KEYS[normalize(name)];
      const teamNames = [...new Set([...records.map(row => row.team_name), ...(confirmed?.currentTeams ?? [])])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
      return {
        key, name, records, teamNames,
        titles: records.filter(row => row.position === 1).length,
        podiums: records.length,
      };
    }).sort((a, b) => b.titles - a.titles || b.podiums - a.podiums || a.name.localeCompare(b.name, 'pt-BR'));
  }, [entries]);

  const teams = useMemo(() => {
    const groups = new Map<string, Entry[]>();
    entries.forEach(row => groups.set(row.team_key, [...(groups.get(row.team_key) ?? []), row]));
    return [...groups.entries()].map(([key, records]) => {
      const newestRecords = records.slice().sort((a, b) => b.season - a.season || a.position - b.position);
      return {
        key,
        name: newestRecords[0].team_name,
        cartolaId: records.find(row => row.cartola_team_id)?.cartola_team_id ?? null,
        badgeUrl: newestRecords.find(row => row.badge_url)?.badge_url ?? null,
        records,
        titles: records.filter(row => row.position === 1).length,
        podiums: records.length,
      };
    }).sort((a, b) => b.titles - a.titles || b.podiums - a.podiums || a.name.localeCompare(b.name, 'pt-BR'));
  }, [entries]);

  const currentTechnician = technicians.find(row => row.key === selectedTechnician);
  const currentTeam = teams.find(row => row.key === selectedTeam);
  const filteredTechnicians = technicians.filter(row => row.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')));
  const filteredTeams = teams.filter(row => row.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')) || (row.cartolaId ?? '').includes(search));
  const selectedArchiveCompetitions = archivedCompetitions.filter(row => row.season === Number(season));
  const selectedStandings = archivedStandings.filter(row => row.season === Number(season)).sort((a, b) => a.position - b.position);
  const formatPoints = (value: number) => Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const competitionLabel = (row: Entry) => row.tournament_name + (row.edition_number > 1 ? ' · Edição ' + row.edition_number : '');
  const placeLabel = (position: number) => position === 1 ? 'Campeão' : position === 2 ? 'Vice-campeão' : '3º lugar';

  return (
    <AppLayout>
      <div className="space-y-4 p-4">
        <header className="space-y-2">
          <div className="flex items-center gap-3"><Trophy className="h-6 w-6 text-primary" /><div><h1 className="text-xl font-bold">História da Liga</h1><p className="text-sm text-muted-foreground">Pódios, técnicos e equipes · 2018 em diante</p></div></div>
        </header>
        {loading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : error ? (
          <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
        ) : entries.length === 0 ? (
          <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">Nenhum registro histórico encontrado.</CardContent></Card>
        ) : (
          <Tabs defaultValue="seasons" onValueChange={() => { setSearch(''); setSelectedTechnician(''); setSelectedTeam(''); }}>
            <TabsList className="grid w-full grid-cols-3"><TabsTrigger value="seasons">Temporadas</TabsTrigger><TabsTrigger value="technicians">Técnicos</TabsTrigger><TabsTrigger value="teams">Equipes</TabsTrigger></TabsList>
            <TabsContent value="seasons" className="space-y-3">
              <div className="space-y-2"><label className="text-sm font-medium">Temporada</label><Select value={season} onValueChange={setSeason}><SelectTrigger><SelectValue placeholder="Escolha uma temporada" /></SelectTrigger><SelectContent>{seasons.map(year => <SelectItem key={year} value={String(year)}>{year}</SelectItem>)}</SelectContent></Select></div>
              <div className="flex items-center justify-between"><h2 className="font-semibold">Pódios de {season}</h2><Badge variant="secondary">{competitions.length} competições</Badge></div>
              {competitions.map(group => <Card key={group[0].tournament_slug + ':' + group[0].edition_number}>
                <CardHeader className="pb-2"><CardTitle className="text-base">{competitionLabel(group[0])}</CardTitle></CardHeader>
                <CardContent className="space-y-3">{group.slice().sort((a, b) => a.position - b.position).map(row => <div key={row.id} className="flex items-center gap-3">
                  {row.badge_url ? <img src={row.badge_url} alt="" className="h-9 w-9 shrink-0 object-contain" loading="lazy" /> : <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold">{row.position}º</div>}
                  <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{row.team_name}</p><p className="text-xs text-muted-foreground">{placeLabel(row.position)} · {row.technician_name ?? 'Técnico não identificado'}</p></div>
                  {row.position === 1 && <Award className="h-5 w-5 text-primary" />}
                </div>)}</CardContent>
              </Card>)}
              {selectedArchiveCompetitions.filter(item => item.status !== 'complete').map(item => <Card key={item.id}><CardHeader className="pb-2"><div className="flex items-center justify-between gap-2"><CardTitle className="text-base">{item.tournament_name}</CardTitle><Badge variant="secondary">{item.status === 'not_played' ? 'Não disputado' : 'Pendente'}</Badge></div></CardHeader><CardContent className="text-sm text-muted-foreground">{item.status === 'not_played' ? 'Esta edição não foi disputada nesta temporada.' : 'Resultado ainda não confirmado no arquivo da temporada.'}</CardContent></Card>)}
              {selectedStandings.length > 0 && <Card><CardHeader className="pb-3"><CardTitle className="text-base">Classificação final — {season}</CardTitle></CardHeader><CardContent className="space-y-2">{selectedStandings.map(row => <div key={row.archive_id + ':' + row.position} className="flex items-center gap-3 rounded-lg border p-2"><span className="w-7 text-center font-bold text-muted-foreground">{row.position}º</span>{row.badge_url ? <img src={row.badge_url} alt="" className="h-8 w-8 object-contain" loading="lazy" /> : <div className="h-8 w-8 rounded-full bg-muted" />}<div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{row.team_name}</p></div><span className="text-sm font-semibold tabular-nums">{formatPoints(row.total_points)}</span></div>)}</CardContent></Card>}
            </TabsContent>
            <TabsContent value="technicians" className="space-y-3">
              <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={event => { setSearch(event.target.value); setSelectedTechnician(''); }} placeholder="Buscar qualquer técnico histórico..." className="pl-9" /></div>
              {currentTechnician ? <div className="space-y-3"><button onClick={() => setSelectedTechnician('')} className="text-sm text-primary">← Voltar à lista</button><Card><CardHeader><CardTitle>{currentTechnician.name}</CardTitle><p className="text-sm text-muted-foreground">Equipes: {currentTechnician.teamNames.join(', ')}</p></CardHeader><CardContent className="grid grid-cols-2 gap-2 text-center"><div><p className="text-2xl font-bold">{currentTechnician.titles}</p><p className="text-xs text-muted-foreground">Títulos</p></div><div><p className="text-2xl font-bold">{currentTechnician.podiums}</p><p className="text-xs text-muted-foreground">Pódios</p></div></CardContent></Card>{currentTechnician.records.slice().sort((a, b) => b.season - a.season || a.position - b.position).map(row => <RecordCard key={row.id} row={row} />)}</div> : filteredTechnicians.map(row => <button key={row.key} onClick={() => setSelectedTechnician(row.key)} className="w-full text-left"><Card className="transition-colors hover:border-primary"><CardContent className="flex items-center gap-3 p-3"><UserRound className="h-8 w-8 shrink-0 text-primary" /><div className="min-w-0 flex-1"><p className="font-semibold">{row.name}</p><p className="text-xs text-muted-foreground">{row.podiums} pódios · {row.titles} títulos</p></div></CardContent></Card></button>)}
              {filteredTechnicians.length === 0 && !currentTechnician && <p className="py-6 text-center text-sm text-muted-foreground">Nenhum técnico encontrado.</p>}
              <p className="text-xs text-muted-foreground">A lista reúne os técnicos identificados nos pódios registrados. Registros sem identificação permanecem contabilizados para as equipes.</p>
            </TabsContent>
            <TabsContent value="teams" className="space-y-3">
              <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={event => { setSearch(event.target.value); setSelectedTeam(''); }} placeholder="Buscar equipe ou ID Cartola..." className="pl-9" /></div>
              {currentTeam ? <div className="space-y-3"><button onClick={() => setSelectedTeam('')} className="text-sm text-primary">← Voltar à lista</button><Card><CardHeader><div className="flex items-center gap-3">{currentTeam.badgeUrl ? <img src={currentTeam.badgeUrl} alt="" className="h-12 w-12 shrink-0 object-contain" loading="lazy" /> : <Shield className="h-10 w-10 shrink-0 text-primary" />}<div className="min-w-0"><CardTitle>{currentTeam.name}</CardTitle><p className="text-sm text-muted-foreground">{currentTeam.cartolaId ? 'ID Cartola: ' + currentTeam.cartolaId : 'Sem ID Cartola informado'}</p></div></div></CardHeader><CardContent className="grid grid-cols-2 gap-2 text-center"><div><p className="text-2xl font-bold">{currentTeam.titles}</p><p className="text-xs text-muted-foreground">Títulos</p></div><div><p className="text-2xl font-bold">{currentTeam.podiums}</p><p className="text-xs text-muted-foreground">Pódios</p></div></CardContent></Card>{currentTeam.records.slice().sort((a, b) => b.season - a.season || a.position - b.position).map(row => <RecordCard key={row.id} row={row} />)}</div> : filteredTeams.map(row => <button key={row.key} onClick={() => setSelectedTeam(row.key)} className="w-full text-left"><Card className="transition-colors hover:border-primary"><CardContent className="flex items-center gap-3 p-3">{row.badgeUrl ? <img src={row.badgeUrl} alt="" className="h-10 w-10 shrink-0 object-contain" loading="lazy" /> : <Shield className="h-8 w-8 shrink-0 text-primary" />}<div className="min-w-0 flex-1"><p className="truncate font-semibold">{row.name}</p><p className="text-xs text-muted-foreground">{row.podiums} pódios · {row.titles} títulos</p></div></CardContent></Card></button>)}
              {filteredTeams.length === 0 && !currentTeam && <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma equipe encontrada.</p>}
            </TabsContent>
          </Tabs>
        )}
      </div>
    </AppLayout>
  );
};

const RecordCard = ({ row }: { row: Entry }) => (
  <Card><CardContent className="flex items-center gap-3 p-3"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted font-bold">{row.position}º</div>{row.badge_url ? <img src={row.badge_url} alt="" className="h-9 w-9 shrink-0 object-contain" loading="lazy" /> : <div className="h-9 w-9 shrink-0" />}<div className="min-w-0 flex-1"><p className="font-semibold">{row.tournament_name}{row.edition_number > 1 ? ' · Edição ' + row.edition_number : ''}</p><p className="text-xs text-muted-foreground">{row.season} · {row.team_name}</p><p className="text-xs text-muted-foreground">{row.technician_name ?? 'Técnico não identificado'}</p></div>{row.position === 1 && <Award className="h-5 w-5 text-primary" />}</CardContent></Card>
);

export default HistoricalRecords;
