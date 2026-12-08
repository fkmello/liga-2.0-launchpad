import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";

export const PENDING_MANAGER_INVITE_KEY = "jacarandas2027PendingInvite";

const PendingManagerInviteRedeemer = () => {
  const { session, refreshProfile, refreshUserTeams } = useAuth();
  const navigate = useNavigate();
  const processing = useRef(false);
  const lastAttempt = useRef<string | null>(null);

  useEffect(() => {
    const code = localStorage.getItem(PENDING_MANAGER_INVITE_KEY);
    if (!session?.access_token || !code || processing.current) return;
    const attemptKey = session.access_token + ':' + code;
    if (lastAttempt.current === attemptKey) return;
    lastAttempt.current = attemptKey;
    processing.current = true;
    const redeem = async () => {
      try {
        const response = await fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/manager-registration?action=redeem`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
              apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            },
            body: JSON.stringify({ code }),
          },
        );
        const result = await response.json();
        if (!response.ok) {
          toast.error(result.error || "Não foi possível vincular as equipes.");
          return;
        }

        localStorage.removeItem(PENDING_MANAGER_INVITE_KEY);
        await Promise.all([refreshProfile(), refreshUserTeams()]);
        toast.success("Cadastro 2027 concluído. Suas equipes foram vinculadas!");
        navigate("/dashboard", { replace: true });
      } catch {
        toast.error("Falha de conexão ao concluir o cadastro. Tente novamente.");
      } finally {
        processing.current = false;
      }
    };

    void redeem();
  }, [session?.access_token]);

  return null;
};

export default PendingManagerInviteRedeemer;
