/**
 * Pure domain helpers for the Jacarandás 2027 manager-registration flow.
 * No Supabase calls, database writes, or legacy invite-code behavior.
 */

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITE_BYTES = 16; // 128 bits of cryptographic entropy
const INVITE_LENGTH = 26;

export type ManagerInviteStatus =
  | "awaiting"
  | "expired"
  | "superseded"
  | "revoked"
  | "used";

export interface ManagerInviteState {
  expires_at: string;
  superseded_at?: string | null;
  revoked_at?: string | null;
  used_at?: string | null;
}

export type ManagerBrasileiraoSeries = "A" | "B" | "C";

export interface ManagerRegistrationTeamInput {
  team_name: string;
  cartola_team_id: string;
  serie: ManagerBrasileiraoSeries;
}

export interface ManagerRegistrationInput {
  display_name: string;
  season: number;
  auth_user_id?: string | null;
  teams: ManagerRegistrationTeamInput[];
}

export function normalizeManagerInviteCode(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]/g, "");
}

/** Generates a human-readable code containing 128 random bits. */
export function generateManagerInviteCode(): string {
  const bytes = new Uint8Array(INVITE_BYTES);
  crypto.getRandomValues(bytes);

  let buffer = 0;
  let bits = 0;
  let output = "";

  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      bits -= 5;
      output += INVITE_ALPHABET[(buffer >>> bits) & 31];
    }
  }

  if (bits > 0) {
    output += INVITE_ALPHABET[(buffer << (5 - bits)) & 31];
  }

  if (output.length !== INVITE_LENGTH) {
    throw new Error("Falha ao gerar código de convite.");
  }

  return output;
}

/** Returns only the SHA-256 hex digest; callers must never persist the raw code. */
export async function hashManagerInviteCode(value: string): Promise<string> {
  const normalized = normalizeManagerInviteCode(value);

  if (
    normalized.length !== INVITE_LENGTH ||
    !new RegExp(`^[${INVITE_ALPHABET}]+$`).test(normalized)
  ) {
    throw new Error("Código de convite inválido.");
  }

  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalized),
  );

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

export function getManagerInviteStatus(
  invite: ManagerInviteState,
  now: Date = new Date(),
): ManagerInviteStatus {
  if (invite.used_at) return "used";
  if (invite.revoked_at) return "revoked";
  if (invite.superseded_at) return "superseded";

  const expiresAt = Date.parse(invite.expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= now.getTime()) {
    return "expired";
  }

  return "awaiting";
}

/** Validates request shape before any database operation is attempted. */
export function validateManagerRegistrationInput(
  input: ManagerRegistrationInput,
): ManagerRegistrationInput {
  if (!input || typeof input !== "object") {
    throw new Error("Dados do cadastro inválidos.");
  }

  const displayName = input.display_name?.trim();
  if (!displayName) {
    throw new Error("Informe o nome do técnico.");
  }

  if (!Number.isInteger(input.season) || input.season < 2018) {
    throw new Error("Temporada inválida.");
  }

  if (!Array.isArray(input.teams) || input.teams.length === 0) {
    throw new Error("Cadastre pelo menos uma equipe.");
  }

  const seenIds = new Set<string>();
  const teams = input.teams.map((team) => {
    const teamName = team?.team_name?.trim();
    const cartolaTeamId = team?.cartola_team_id?.trim();
    const serie = team?.serie;

    if (!teamName || !cartolaTeamId) {
      throw new Error("Toda equipe precisa de nome e ID Cartola.");
    }
    if (serie !== "A" && serie !== "B" && serie !== "C") {
      throw new Error("Selecione a Série A, B ou C para cada equipe.");
    }

    if (seenIds.has(cartolaTeamId)) {
      throw new Error("O mesmo ID Cartola foi informado mais de uma vez.");
    }

    seenIds.add(cartolaTeamId);

    return {
      team_name: teamName,
      cartola_team_id: cartolaTeamId,
      serie,
    };
  });

  return {
    display_name: displayName,
    season: input.season,
    auth_user_id: input.auth_user_id?.trim() || null,
    teams,
  };
}
