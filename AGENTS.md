# Architecture rules

- Competition-switcher settings use independent rows in tournament_settings and a shared React Query hook; this keeps navigation controls separate from tournament synchronization and lifecycle settings.
- Resolve unavailable or disabled league selections centrally in AppLeagueContext; this prevents stale browser preferences from reopening disabled competitions.
- Unimplemented competitions remain non-selectable until a real data flow exists; do not route them through a different competition's provider.