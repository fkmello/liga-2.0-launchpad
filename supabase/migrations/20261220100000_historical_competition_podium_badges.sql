-- Escudos para os pódios históricos de 2018 a 2025.
-- Reaproveita os escudos do arquivo 2026 pelo ID Cartola, sem associar por nome.
ALTER TABLE public.historical_competition_podiums
  ADD COLUMN IF NOT EXISTS badge_url text;

WITH archive_2026 AS (
  SELECT id
  FROM public.season_archives
  WHERE league = 'liga-jacarandas'
    AND season = 2026
    AND status = 'archived'
  ORDER BY archived_at DESC NULLS LAST
  LIMIT 1
),
badges_2026 AS (
  SELECT DISTINCT ON (s.cartola_team_id)
    s.cartola_team_id,
    s.badge_url
  FROM public.season_archive_standings s
  JOIN archive_2026 a ON a.id = s.archive_id
  WHERE s.cartola_team_id IS NOT NULL
    AND NULLIF(BTRIM(s.badge_url), '') IS NOT NULL
  ORDER BY s.cartola_team_id, s.position
)
UPDATE public.historical_competition_podiums h
SET badge_url = b.badge_url
FROM badges_2026 b
WHERE h.season BETWEEN 2018 AND 2025
  AND h.cartola_team_id = b.cartola_team_id
  AND NULLIF(BTRIM(h.badge_url), '') IS NULL;

-- Escudos enviados pelo administrador para equipes sem ID Cartola no histórico.
UPDATE public.historical_competition_podiums
SET badge_url = 'https://qibuwyrzeqazafknkiqm.supabase.co/storage/v1/object/public/team-badges/lovel-united.png'
WHERE season BETWEEN 2018 AND 2025
  AND cartola_team_id IS NULL
  AND team_name = 'Lovel United';

UPDATE public.historical_competition_podiums
SET badge_url = 'https://qibuwyrzeqazafknkiqm.supabase.co/storage/v1/object/public/team-badges/malafamorobol-hd.webp'
WHERE season BETWEEN 2018 AND 2025
  AND cartola_team_id IS NULL
  AND team_name = 'Malafamorobol HD';

-- Escudos consultados na API oficial do Cartola para os 37 IDs sem badge no arquivo 2026.
-- O vínculo é exclusivamente pelo ID Cartola; os nomes históricos não são alterados.
WITH cartola_badges(cartola_team_id, badge_url) AS (
  VALUES
    ('10760344', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_212/escudo/2e/37/56/00f765447f-4f26-4c27-874d-aad470119b2e20230330173756'),
    ('12052527', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_211/escudo/80/44/48/00f7581bcc-417f-44cb-96f1-93b544ebb38020230316154448'),
    ('1218947', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_239/escudo/2d/25/51/00a31e403f-2286-4dc6-9c87-d756eb1b4a2d20250329152551'),
    ('12820052', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_2/escudo/21/19/34/00986754f1-03d0-4fd4-b8a0-099d338cc52120260113221934'),
    ('13469844', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_224/escudo/c2/48/47/008b38f6f1-b254-4ee1-8efc-2e6a5c55fcc220240411074847'),
    ('13575192', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_3/escudo/40/29/17/00d72ecfdd-f936-43f8-a05b-b44a3bd5f84020260125222917'),
    ('13988759', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_222/escudo/6a/07/22/00f47db44d-a8b4-4b57-8fc2-fd63a9885c6a20240314230722'),
    ('144637', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_103/escudo/10/23/35/00efdf2351-2cc8-4077-8578-dfe22dda411020180328222335'),
    ('16424389', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_222/escudo/60/36/03/00298b884e-c992-4463-8483-ae20ed26f66020240314183603'),
    ('18102069', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_4/escudo/c0/23/34/00aae3be12-87e4-429e-9e0f-cdbfc7ee7fc020260128122334'),
    ('18295318', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_135/escudo/2e/39/27/00c94b0cf8-bc27-4afc-869f-98a48f3bab2e20190406143927'),
    ('18331260', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_212/escudo/05/39/34/00280f9082-ec2e-464b-89ab-ae51420bfb0520230331153934'),
    ('19821950', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_3/escudo/69/56/19/0023bc6baa-ccff-4095-87a5-e2ba311d916920260123125619'),
    ('25290974', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_236/escudo/5e/10/50/00e1a3b01d-f3b9-4bbd-81a4-cc59ef818a5e20250312091050'),
    ('25581731', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_199/escudo/20/41/42/00f080313f-724c-4171-a038-991967656b2020220310134142'),
    ('26057145', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_181/escudo/32/56/07/0073b3942f-5a19-4304-a63f-c2434d01d93220201104185607'),
    ('26208131', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_2/escudo/80/34/52/0020845352-71b5-42da-88e7-68f16973cd8020260113123452'),
    ('26445005', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_187/escudo/4e/35/23/004c999634-425a-4185-9a75-fb2a5964b24e20210517163523'),
    ('28492063', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_6/escudo/50/56/20/00351e4b5c-393c-4463-afb1-70cd2000f35020260727135620'),
    ('28686699', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_2/escudo/ed/53/11/00f9772c47-f20d-47ed-9fe2-3fe759e273ed20260113125311'),
    ('3040775', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_2/escudo/7d/30/51/0072fb190a-6a19-461c-96c2-7eedce21487d20260115083051'),
    ('3468578', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_2/escudo/3b/55/45/00d886edfd-a07a-4d16-85fb-be8a1f53b93b20260114145545'),
    ('3712463', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_2/escudo/e3/18/09/009e0da58d-1dda-4b7c-b327-36cb4433b1e320260121151809'),
    ('3753461', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_183/escudo/29/20/33/00615dd5ad-9a28-4f2a-99c3-b2957c865d2920210428152033'),
    ('44572319', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_212/escudo/63/36/24/0044dfe18b-b612-401f-a328-bb58d744f56320230402213624'),
    ('49226978', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_2/escudo/0b/39/36/00e3d79261-57f7-4008-8168-d7348d4ac70b20260113143936'),
    ('49643744', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_2/escudo/2b/55/36/00549b11d5-de80-4968-b6c2-1a6ad5b6132b20260115135536'),
    ('722412', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_110/escudo/cf/36/09/007b894e31-1e68-4dc4-989c-231cd21516cf20180413183609'),
    ('7274', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_236/escudo/0f/19/39/0055631c38-f909-4961-a577-ed63b0c5ed0f20250312221939'),
    ('7875716', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_223/escudo/d3/31/05/00b225af28-18e3-420f-9f7d-ef2afab123d320240402133105'),
    ('792593', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_4/escudo/72/31/19/00de7ecd9f-1fa8-468e-8a01-2dcc152bbc7220260128173119'),
    ('7937870', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_201/escudo/06/34/39/002027d741-8a1c-4b10-8ba8-ea94df1d610620220401143439'),
    ('798616', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_239/escudo/40/20/37/00e1bd38f7-366c-45cf-841e-48ac07c69f4020250329102037'),
    ('85287', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_188/escudo/9d/15/49/00fad0f931-8019-4a6c-b6ee-e86c05da0a9d20210524081549'),
    ('9013579', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_svg_222/escudo/44/39/58/00951e6c8e-2903-4bd1-baff-d79c79ee0c4420240318183958'),
    ('906290', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_2/escudo/a2/54/40/008b8ccf85-4b85-47a5-9949-a29fa9bd6fa220260116155440'),
    ('968063', ''https://s3.glbimg.com/v1/AUTH_58d78b787ec34892b5aaa0c7a146155f/cartola_assets_3/escudo/55/08/13/008d442e1e-56d8-47a3-8801-be8f9b216a5520260122190813')
)
UPDATE public.historical_competition_podiums h
SET badge_url = b.badge_url
FROM cartola_badges b
WHERE h.season BETWEEN 2018 AND 2025
  AND h.cartola_team_id = b.cartola_team_id
  AND NULLIF(BTRIM(h.badge_url), '') IS NULL;
