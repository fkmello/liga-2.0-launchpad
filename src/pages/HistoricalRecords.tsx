import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AppLayout from '@/components/layout/AppLayout';
import { supabase } from '@/integrations/supabase/client';
import { ArrowLeft, Award, Loader2, Search, Shield, Trophy, Users } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Entry = {
  id: string; season: number; tournament_slug: string; tournament_name: string;
  edition_number: number; podium_places: number; position: number;
  technician_name: string; technician_identity_key: string | null;
  team_name: string; cartola_team_id: string | null; team_key: string;
};

const HistoricalRecords = () => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [season, setSeason] = useState('2025');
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
      const { data, error: queryError } = await (supabase as any)
        .from('historical_competition_podiums')
        .select('id, season, tournament_slug, tournament_name, edition_number, podium_places, position, technician_name, technician_identity_key, team_name, cartola_team_id, team_key')
        .gte('season', 2018).lte('season', 2025)
        .order('season', { ascending: false }).order('position', { ascending: true });
      if (!active) return;
      if (queryError) {
        setError('Não foi possível carregar os pódios históricos. Tente novamente mais tarde.');
        setEntries([]);
      } else {
        setEntries((data ?? []) as Entry[]);
      }
      setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, []);

  const seasons = useMemo(() => [...new Set(entries.map(row => row.season))].sort((a,b) => b-a), [entries]);
  const competitions = useMemo(() => {
    const groups = new Map<string, Entry[]>();
    entries.filter(row => row.season === Number(season)).forEach(row => {
      const key = row.tournament_slug + ':' + row.edition_number;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    });
    return [...groups.values()].sort((a,b) => a[0].tournament_name.localeCompare(b[0].tournament_name, 'pt-BR') || a[0].edition_number-b[0].edition_number);
  }, [entries, season]);

  const technicians = useMemo(() => {
    const confirmedNames: Record<string, { key: string; name: string; currentTeams?: string[] }> = {
       'henrique lunz': { key: 'henrique_lunz', name: 'Henrique Lunz', currentTeams: ['Tatu Frito'] },
      'juninho manga rosa': { key: 'juninho_manga_rosa', name: 'Juninho Manga Rosa', currentTeams: ['J3D 03/22'] },
      'leonardo misse': { key: 'leonardo_misse', name: 'Leonardo Misse', currentTeams: ['SAF Milionários FC'] },
      'patricio': { key: 'patricio', name: 'Patricio', currentTeams: ['Furion 77 FC'] },
      'mauro': { key: 'mauro', name: 'Mauro', currentTeams: ['FONTINHA FC'] },
      'cezar augusto': { key: 'cezar_augusto', name: 'Cézar Augusto', currentTeams: ['CB Kvra FC'] },
      'jordan lopes': { key: 'jordan_lopes', name: 'Jordan Lopes', currentTeams: ['Exterminador de Patos 40'] },
      'dayvson soares': { key: 'dayvson_soares', name: 'Dayvson Soares', currentTeams: ['Ousadia Sport C.', 'E.C. Águia Negra RB'] },
      'francisco camello': { key: 'francisco_camello', name: 'Francisco Camello', currentTeams: ['SC JACARANDAS'] },
      'marcao pereira': { key: 'marcao_pereira', name: 'Marcão Pereira', currentTeams: ['SAF CHOPP PIZZA'] },
      'xandao': { key: 'xandao', name: 'Xandao', currentTeams: ['PORCOOPRESSOR26'] },
    };
    const groups = new Map<string, Entry[]>();
    entries.forEach(row => {
      const normalizedName = row.technician_name.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
      const confirmed = confirmedNames[normalizedName];
      const key = confirmed?.key ?? row.technician_identity_key ?? 'name:' + normalizedName;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    });
    return [...groups.entries()].map(([key, records]) => {
      const normalizedName = records[0].technician_name.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
      const confirmed = confirmedNames[normalizedName];
      const teamNames = [...new Set([...records.map(row => row.team_name), ...(confirmed?.currentTeams ?? [])])].sort((a,b) => a.localeCompare(b, 'pt-BR'));
      return {
        key, name: confirmed?.name ?? records[0].technician_name, records, teamNames,
        titles: records.filter(row => row.position === 1).length,
        podiums: records.length,
        seasons: new Set(records.map(row => row.season)).size,
      };
    }).sort((a,b) => b.titles-a.titles || b.podiums-a.podiums || a.name.localeCompare(b.name,'pt-BR'));
  }, [entries]);

  const teams = useMemo(() => {
    const groups = new Map<string, Entry[]>();
    entries.forEach(row => groups.set(row.team_key, [...(groups.get(row.team_key) ?? []), row]));
    return [...groups.entries()].map(([key, records]) => ({
      key, name: records.slice().sort((a,b)=>b.season-a.season)[0].team_name,
      cartolaId: records[0].cartola_team_id, records,
      titles: records.filter(row=>row.position===1).length,
      podiums: records.length, seasons: new Set(records.map(row=>row.season)).size,
    })).sort((a,b)=>b.titles-a.titles || b.podiums-a.podiums || a.name.localeCompare(b.name,'pt-BR'));
  }, [entries]);

  const currentTechnician = technicians.find(row=>row.key===selectedTechnician);
  const currentTeam = teams.find(row=>row.key===selectedTeam);
  const filteredTechnicians = technicians.filter(row=>row.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')));
  const filteredTeams = teams.filter(row=>row.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')) || (row.cartolaId ?? '').includes(search));
  const competitionLabel = (row: Entry) => row.tournament_name + (row.edition_number > 1 ? ' · Edição ' + row.edition_number : '');
  const placeLabel = (position: number) => position === 1 ? 'Campeão' : position === 2 ? 'Vice-campeão' : '3º lugar';

  return (
    <AppLayout>
      <div className="space-y-4 p-4">
        <header className="space-y-2">
          <Link to="/history" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Voltar à História da Liga</Link>
          <div className="flex items-center gap-3"><Trophy className="h-6 w-6 text-primary" /><div><h1 className="text-xl font-bold">Histórico de 2018 a 2025</h1><p className="text-sm text-muted-foreground">Pódios registrados das competições da Liga Jacarandás</p></div></div>
        </header>
        <Alert><AlertDescription>Este arquivo reúne os pódios registrados, não a classificação completa nem a lista de todos os participantes de cada temporada. Os nomes históricos foram preservados.</AlertDescription></Alert>
        {loading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : error ? (
          <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
        ) : entries.length === 0 ? (
          <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">Nenhum registro histórico encontrado.</CardContent></Card>
        ) : (
          <Tabs defaultValue="seasons" onValueChange={() => { setSearch(''); setSelectedTechnician(''); setSelectedTeam(''); }}>
            <TabsList className="grid w-full grid-cols-3"><TabsTrigger value="seasons">Temporadas</TabsTrigger><TabsTrigger value="technicians">Técnicos</TabsTrigger><TabsTrigger value="teams">Equipes</TabsTrigger></TabsList>
            <TabsContent value="seasons" className="space-y-3">
              <div className="space-y-2"><label className="text-sm font-medium">Temporada</label><Select value={season} onValueChange={setSeason}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{seasons.map(year=><SelectItem key={year} value={String(year)}>{year}</SelectItem>)}</SelectContent></Select></div>
              <div className="flex items-center justify-between"><h2 className="font-semibold">Pódios de {season}</h2><Badge variant="secondary">{competitions.length} competições</Badge></div>
              {competitions.map(group => <Card key={group[0].tournament_slug + ':' + group[0].edition_number}>
                <CardHeader className="pb-2"><CardTitle className="text-base">{competitionLabel(group[0])}</CardTitle></CardHeader>
                <CardContent className="space-y-3">{group.sort((a,b)=>a.position-b.position).map(row=><div key={row.id} className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold">{row.position}º</div>
                  <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{row.team_name}</p><p className="text-xs text-muted-foreground">{placeLabel(row.position)} · {row.technician_name}</p></div>
                  {row.position===1 && <Award className="h-5 w-5 text-primary" />}
                </div>)}</CardContent>
              </Card>)}
            </TabsContent>
            <TabsContent value="technicians" className="space-y-3">
              <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={event=>{setSearch(event.target.value);setSelectedTechnician('');}} placeholder="Buscar qualquer técnico histórico..." className="pl-9" /></div>
              {currentTechnician ? <div className="space-y-3"><button onClick={()=>setSelectedTechnician('')} className="text-sm text-primary">← Voltar à lista</button><Card><CardHeader><CardTitle>{currentTechnician.name}</CardTitle><p className="text-sm text-muted-foreground">Equipes: {currentTechnician.teamNames.join(", ")}</p></CardHeader><CardContent className="grid grid-cols-3 gap-2 text-center"><div><p className="text-2xl font-bold">{currentTechnician.titles}</p><p className="text-xs text-muted-foreground">Títulos</p></div><div><p className="text-2xl font-bold">{currentTechnician.podiums}</p><p className="text-xs text-muted-foreground">Pódios</p></div><div><p className="text-2xl font-bold">{currentTechnician.seasons}</p><p className="text-xs text-muted-foreground">Temporadas</p></div></CardContent></Card>{currentTechnician.records.slice().sort((a,b)=>b.season-a.season || a.position-b.position).map(row=><RecordCard key={row.id} row={row} />)}</div> : filteredTechnicians.map(row=><button key={row.key} onClick={()=>setSelectedTechnician(row.key)} className="w-full text-left"><Card className="transition-colors hover:border-primary"><CardContent className="flex items-center gap-3 p-3"><Shield className="h-8 w-8 text-primary" /><div className="min-w-0 flex-1"><p className="font-semibold">{row.name}</p><p className="text-xs text-muted-foreground">{row.podiums} pódios · {row.titles} títulos</p></div><Badge variant="secondary">{row.seasons} temp.</Badge></CardContent></Card></button>)}
              {filteredTechnicians.length===0 && !currentTechnician && <p className="py-6 text-center text-sm text-muted-foreground">Nenhum técnico encontrado.</p>}
              <p className="text-xs text-muted-foreground">A lista inclui todos os técnicos identificados nos pódios históricos, mesmo sem cadastro no aplicativo. Identidades confirmadas foram reunidas; os demais nomes são mantidos individualmente.</p>
            </TabsContent>
            <TabsContent value="teams" className="space-y-3">
              <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={event=>{setSearch(event.target.value);setSelectedTeam('');}} placeholder="Buscar equipe ou ID Cartola..." className="pl-9" /></div>
              {currentTeam ? <div className="space-y-3"><button onClick={()=>setSelectedTeam('')} className="text-sm text-primary">← Voltar à lista</button><Card><CardHeader><CardTitle>{currentTeam.name}</CardTitle><p className="text-sm text-muted-foreground">{currentTeam.cartolaId ? 'ID Cartola: '+currentTeam.cartolaId : 'Sem ID Cartola informado'}</p></CardHeader><CardContent className="grid grid-cols-3 gap-2 text-center"><div><p className="text-2xl font-bold">{currentTeam.titles}</p><p className="text-xs text-muted-foreground">Títulos</p></div><div><p className="text-2xl font-bold">{currentTeam.podiums}</p><p className="text-xs text-muted-foreground">Pódios</p></div><div><p className="text-2xl font-bold">{currentTeam.seasons}</p><p className="text-xs text-muted-foreground">Temporadas</p></div></CardContent></Card>{currentTeam.records.slice().sort((a,b)=>b.season-a.season || a.position-b.position).map(row=><RecordCard key={row.id} row={row} />)}</div> : filteredTeams.map(row=><button key={row.key} onClick={()=>setSelectedTeam(row.key)} className="w-full text-left"><Card className="transition-colors hover:border-primary"><CardContent className="flex items-center gap-3 p-3"><Users className="h-8 w-8 text-primary" /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{row.name}</p><p className="text-xs text-muted-foreground">{row.podiums} pódios · {row.titles} títulos</p></div><Badge variant="secondary">{row.seasons} temp.</Badge></CardContent></Card></button>)}
              {filteredTeams.length===0 && !currentTeam && <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma equipe encontrada.</p>}
            </TabsContent>
          </Tabs>
        )}
      </div>
    </AppLayout>
  );
};

const RecordCard = ({ row }: { row: Entry }) => (
  <Card><CardContent className="flex items-center gap-3 p-3"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted font-bold">{row.position}º</div><div className="min-w-0 flex-1"><p className="font-semibold">{row.tournament_name}{row.edition_number>1 ? ' · Edição '+row.edition_number : ''}</p><p className="text-xs text-muted-foreground">{row.season} · {row.team_name}</p><p className="text-xs text-muted-foreground">{row.technician_name}</p></div>{row.position===1 && <Award className="h-5 w-5 text-primary" />}</CardContent></Card>
);

export default HistoricalRecords;
